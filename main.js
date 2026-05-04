import { FORMATIONS, initMatch, pauseMatch, resumeMatch, resumeFromHalftime, queueSubstitution } from './engine.js';
import { generateLogoSVG } from './branding.js';
import { generateUniqueTeamName, generateUniqueColor, generateRoster } from './namegen.js';
import { getTeamStarRating, renderStars, getPowerLabel, calculateTeamBudget, calculatePlayerOVR, calculatePlayerValue } from './teampower.js';
import { worldLeagues, initWorld, simulateWorldMatchweek, processSeasonEnd, advanceWorldConditionAndInjuries } from './world.js';
import { initMarket, refreshMarket, transferList, userBudget, executeTransfer, awardMatchMoney, awardSeasonPrize, simulateAITransfer } from './market.js';
import { newsFeed, addNews, generateMatchNews, generateTransferNews, generateSeasonNews, generateMatchMVPNews, generateOtherClubResultNews, generatePOTWNews, generateAITransferNews, generateInjuryNews, generateRecoveryNews } from './news.js';

// --- DOM ELEMENTS & STATE ---
const screenCreate = document.getElementById('screen-create');
const screenDashboard = document.getElementById('screen-dashboard');
const screenTable = document.getElementById('screen-table');
const screenManage = document.getElementById('screen-manage');
const screenMatch = document.getElementById('screen-match');
const screenResults = document.getElementById('screen-results');
const screenWorld = document.getElementById('screen-world');
const screenMarket = document.getElementById('screen-market');
const screenClubStats = document.getElementById('screen-club-stats');
const topNav = document.getElementById('top-nav');

let season = 1;
let matchweek = 1;
let userLeagueIndex = 2; 
let currentOpponentIndex = 1;
let userTeamRef = null;

let selectedBenchIndex = null;
let selectedPitchIndex = null;
let selectedMarketIndex = null;
let selectedSellIndex = null;

let newsInterval = null;
let currentNewsIndex = 0;

let matchState = 'PRE_GAME'; 
let subsRemaining = 3;
let lastMatchRevenue = 0;

let existingNames = [];
let existingColors = [];

// --- TACTICS BOARD STATE ---
let tacticCtx = document.getElementById('tacticCanvas').getContext('2d');
let isDrawingTactic = false;
let currentBrush = 'runs'; // 'runs', 'defRuns', 'passes', 'shots', 'eraser'
let tacticStartPoint = null;
let curveState = 0; // 0: OFF, 1: LEFT, -1: RIGHT

// Drawn lines saved normalized (0 to 1) so it works on any resolution
let drawnTactics = { runs: [], defRuns: [], passes: [], shots: [] };

// Inject extra visual divs for the tactic board CSS once
const boardContainer = document.getElementById('tactic-board');
boardContainer.insertAdjacentHTML('beforeend', '<div class="center-circle"></div><div class="penalty-box-left"></div><div class="penalty-box-right"></div>');

// --- GENERATORS & UTILS ---
function getPhaseInfo(val) {
    if(val < 20) return {text: "Terrible", color: "#FF4136"};
    if(val < 40) return {text: "Bad", color: "#FF851B"};
    if(val < 60) return {text: "Regular", color: "#AAAAAA"};
    if(val < 80) return {text: "Good", color: "#2ECC40"};
    return {text: "On Fire", color: "#FFDC00"};
}

function getLeagueZoneClass(leagueIdx, pos) {
    if (leagueIdx === 0) { 
        if (pos >= 9) return 'zone-releg';
    } else if (leagueIdx === 1) { 
        if (pos <= 4) return 'zone-promo';
        if (pos >= 10) return 'zone-releg';
    } else if (leagueIdx === 2) { 
        if (pos <= 5) return 'zone-promo';
    }
    return 'zone-neu';
}

function generateNewTeam(tier = 3) {
    let aiColor = generateUniqueColor(existingColors);
    existingColors.push(aiColor);
    let aiName = generateUniqueTeamName(existingNames);
    existingNames.push(aiName.toLowerCase());
    let aiShape = Math.floor(Math.random() * FORMATIONS.length);
    
    let rosterTier = tier === 1 ? 1 : (tier === 2 ? 2 : 3);
    let roster = generateRoster(rosterTier);
    while(roster.length < 20) roster.push(generateRoster(rosterTier)[0]);

    let statMod = tier === 1 ? 1.25 : (tier === 2 ? 1.10 : 1.0);
    let phaseBase = tier === 1 ? 70 : (tier === 2 ? 50 : 35);

    for (let p of roster) {
        p.phaseValue = Math.min(100, Math.floor(phaseBase + Math.random() * 35));
        p.stats.speed *= statMod;
        p.stats.passAcc = Math.min(1.0, p.stats.passAcc * statMod);
        p.stats.kickPow *= statMod;
        p.stats.dribble = Math.min(1.0, p.stats.dribble * statMod);
        if (p.stats.aggression) p.stats.aggression = Math.min(1.0, p.stats.aggression * statMod);
        p.stats.reaction = Math.max(5, p.stats.reaction / statMod);
    }
    
    return {
        name: aiName, color: aiColor, shape: FORMATIONS[aiShape],
        logo: generateLogoSVG(aiColor, aiName), 
        roster: roster,
        pts: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0,
        form: [],
        tactics: { runs: [], defRuns: [], passes: [], shots: [] } 
    };
}

// --- LOGO PREVIEW LIVE UPDATE ---
function updateLogoPreview() {
    let name = document.getElementById('club-name').value || "FC";
    let color = document.getElementById('club-color').value;
    let shape = document.getElementById('logo-shape').value;
    let icon = document.getElementById('logo-icon').value;
    let bg = document.getElementById('logo-bg').value;
    
    let svgData = generateLogoSVG(color, name, shape, icon, bg);
    document.getElementById('logo-preview').src = svgData;
}

document.getElementById('club-name').addEventListener('input', updateLogoPreview);
document.getElementById('club-color').addEventListener('input', updateLogoPreview);
document.getElementById('logo-shape').addEventListener('change', updateLogoPreview);
document.getElementById('logo-icon').addEventListener('change', updateLogoPreview);
document.getElementById('logo-bg').addEventListener('change', updateLogoPreview);

updateLogoPreview();


// --- INITIALIZATION ---
document.getElementById('btn-create').addEventListener('click', () => {
    let uName = document.getElementById('club-name').value || "My FC";
    let uColor = document.getElementById('club-color').value;
    let uShape = parseInt(document.getElementById('club-shape').value);
    
    let logoShape = document.getElementById('logo-shape').value;
    let logoIcon = document.getElementById('logo-icon').value;
    let logoBg = document.getElementById('logo-bg').value;

    existingNames.push(uName.toLowerCase());
    existingColors.push(uColor);

    let roster = generateRoster(3);
    while(roster.length < 20) roster.push(generateRoster(3)[0]); 

    userTeamRef = {
        name: uName, color: uColor, shape: FORMATIONS[uShape],
        logo: generateLogoSVG(uColor, uName, logoShape, logoIcon, logoBg), 
        roster: roster,
        pts: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0,
        form: [],
        tactics: { runs: [], defRuns: [], passes: [], shots: [] } 
    };

    initWorld(userTeamRef, generateNewTeam);
    let startingStars = getTeamStarRating(userTeamRef);
    initMarket(calculateTeamBudget(startingStars));
    refreshMarket(worldLeagues, userTeamRef);

    addNews(
        `Welcome to ${userTeamRef.name}!`,
        `The board is thrilled to have you lead the club. Your managerial journey begins in Division 3.`,
        userTeamRef.logo,
        "Club Announcement"
    );

    topNav.classList.remove('hidden');
    renderTopNav();
    switchScreen('screen-dashboard', 'nav-btn-home');
});

// --- NAVIGATION CONTROLLER ---
function switchScreen(screenId, btnId) {
    [screenCreate, screenDashboard, screenTable, screenManage, screenMatch, screenResults, screenWorld, screenMarket, screenClubStats].forEach(s => {
        if(s) {
            s.classList.remove('active');
            s.classList.add('hidden');
        }
    });
    
    document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.remove('active'));
    
    document.getElementById(screenId).classList.remove('hidden');
    document.getElementById(screenId).classList.add('active');
    
    if(btnId) document.getElementById(btnId).classList.add('active');

    if(screenId === 'screen-dashboard') renderDashboard();
    if(screenId === 'screen-table') renderTable();
    if(screenId === 'screen-club-stats') renderClubStats();
    if(screenId === 'screen-manage') {
        renderManageScreen();
        renderTacticCanvas();
    }
    if(screenId === 'screen-world') renderWorldScreen();
    if(screenId === 'screen-market') renderMarketScreen();

    if(screenId !== 'screen-dashboard' && newsInterval) {
        clearInterval(newsInterval);
    }
}

document.getElementById('nav-btn-home').addEventListener('click', () => switchScreen('screen-dashboard', 'nav-btn-home'));
document.getElementById('nav-btn-club').addEventListener('click', () => switchScreen('screen-club-stats', 'nav-btn-club'));
document.getElementById('nav-btn-table').addEventListener('click', () => switchScreen('screen-table', 'nav-btn-table'));

document.getElementById('nav-btn-manage').addEventListener('click', () => {
    switchScreen('screen-manage', 'nav-btn-manage');
});

document.getElementById('nav-btn-world').addEventListener('click', () => switchScreen('screen-world', 'nav-btn-world'));
document.getElementById('nav-btn-market').addEventListener('click', () => switchScreen('screen-market', 'nav-btn-market'));

function renderTopNav() {
    document.getElementById('nav-logo').src = userTeamRef.logo;
    document.getElementById('nav-logo').style.display = 'inline-block';
    document.getElementById('nav-team-name').innerText = userTeamRef.name.toUpperCase();
    document.getElementById('nav-budget').innerText = `€ ${userBudget.toFixed(1)}M`;
}

// --- 1. DASHBOARD UI ---
function resetNewsInterval() {
    clearInterval(newsInterval);
    if (newsFeed.length > 1) {
        newsInterval = setInterval(() => {
            currentNewsIndex = (currentNewsIndex + 1) % newsFeed.length;
            updateNewsUI(currentNewsIndex);
        }, 5500);
    }
}

document.getElementById('btn-news-prev').addEventListener('click', () => {
    currentNewsIndex = (currentNewsIndex - 1 + newsFeed.length) % newsFeed.length;
    updateNewsUI(currentNewsIndex);
    resetNewsInterval();
});

document.getElementById('btn-news-next').addEventListener('click', () => {
    currentNewsIndex = (currentNewsIndex + 1) % newsFeed.length;
    updateNewsUI(currentNewsIndex);
    resetNewsInterval();
});

function renderDashboard() {
    let myLeague = worldLeagues[userLeagueIndex].teams;
    let nextOpp = myLeague[currentOpponentIndex];
    document.getElementById('dash-matchweek').innerText = `Matchweek ${matchweek}`;
    document.getElementById('dash-opp-logo').src = nextOpp.logo;
    document.getElementById('dash-opp-name').innerText = nextOpp.name.toUpperCase();
    document.getElementById('dash-opp-stars').innerText = renderStars(getTeamStarRating(nextOpp));

    let sortedLeague = [...myLeague].sort((a,b) => {
        if(b.pts !== a.pts) return b.pts - a.pts;
        return (b.gf - b.ga) - (a.gf - a.ga);
    });
    
    let dashBody = document.getElementById('dash-standings-body');
    dashBody.innerHTML = '';
    
    sortedLeague.slice(0, 5).forEach((team, index) => {
        let tr = document.createElement('tr');
        if(team === userTeamRef) tr.style.backgroundColor = 'rgba(0, 230, 118, 0.15)';
        let zoneClass = getLeagueZoneClass(userLeagueIndex, index + 1);
        tr.innerHTML = `
            <td><div class="pos-badge ${zoneClass}">${index + 1}</div></td>
            <td style="text-align:left; font-weight:bold;">${team.name}</td>
            <td>${team.gf - team.ga}</td>
            <td>${team.pts}</td>
        `;
        dashBody.appendChild(tr);
    });

    let totalOvr = userTeamRef.roster.reduce((sum, p) => sum + calculatePlayerOVR(p.stats), 0);
    let avgOvr = Math.floor(totalOvr / userTeamRef.roster.length);
    document.getElementById('dash-team-ovr').innerText = avgOvr;
    document.getElementById('dash-team-stars').innerText = renderStars(getTeamStarRating(userTeamRef));

    document.getElementById('dash-budget-display').innerText = `€ ${userBudget.toFixed(1)}M`;

    currentNewsIndex = 0;
    updateNewsUI(currentNewsIndex);
    resetNewsInterval();
}

function updateNewsUI(index) {
    if (newsFeed.length === 0) return;
    let item = newsFeed[index];
    
    let bgImg = document.getElementById('news-bg-img');
    bgImg.style.backgroundImage = `url('${item.logoUrl}')`;
    
    document.getElementById('news-tag').innerText = item.tag;
    document.getElementById('news-headline').innerText = item.headline;
    document.getElementById('news-subheadline').innerText = item.subheadline;

    let dotsDiv = document.getElementById('news-indicators');
    dotsDiv.innerHTML = '';
    newsFeed.forEach((_, i) => {
        let dot = document.createElement('div');
        dot.className = 'news-dot' + (i === index ? ' active' : '');
        dotsDiv.appendChild(dot);
    });
}

document.getElementById('tile-standings').addEventListener('click', () => switchScreen('screen-table', 'nav-btn-table'));
document.getElementById('tile-squad').addEventListener('click', () => switchScreen('screen-manage', 'nav-btn-manage'));
document.getElementById('tile-market').addEventListener('click', () => switchScreen('screen-market', 'nav-btn-market'));

document.getElementById('btn-dash-play').addEventListener('click', (e) => {
    e.stopPropagation();
    if (matchState === 'PRE_GAME') subsRemaining = 3; 
    switchScreen('screen-manage');
});

document.getElementById('tile-next-match').addEventListener('click', () => {
    if (matchState === 'PRE_GAME') subsRemaining = 3;
    switchScreen('screen-manage');
});

// --- 2. LEAGUE TABLE UI ---
document.getElementById('tab-standings').addEventListener('click', () => {
    document.getElementById('tab-standings').classList.add('active');
    document.getElementById('tab-stats').classList.remove('active');
    document.getElementById('view-standings').classList.add('active');
    document.getElementById('view-standings').classList.remove('hidden');
    document.getElementById('view-stats').classList.add('hidden');
    document.getElementById('view-stats').classList.remove('active');
});

document.getElementById('tab-stats').addEventListener('click', () => {
    document.getElementById('tab-stats').classList.add('active');
    document.getElementById('tab-standings').classList.remove('active');
    document.getElementById('view-stats').classList.add('active');
    document.getElementById('view-stats').classList.remove('hidden');
    document.getElementById('view-standings').classList.add('hidden');
    document.getElementById('view-standings').classList.remove('active');
    renderLeagueLeaders();
});

function renderLeagueLeaders() {
    let allPlayers = [];
    let myLeagueTeams = worldLeagues[userLeagueIndex].teams;
    
    myLeagueTeams.forEach(team => {
        team.roster.forEach(p => {
            allPlayers.push({ player: p, team: team });
        });
    });

    let htmlScorers = '';
    let topScorers = [...allPlayers].sort((a,b) => b.player.seasonStats.goals - a.player.seasonStats.goals).slice(0, 10);
    topScorers.forEach((item, i) => {
        if (item.player.seasonStats.goals === 0) return;
        htmlScorers += `
            <div class="stat-row">
                <div class="stat-player-info"><b>${i+1}.</b> <img src="${item.team.logo}" width="16" height="16"> ${item.player.name}</div>
                <div class="stat-value">${item.player.seasonStats.goals}</div>
            </div>`;
    });
    document.getElementById('list-scorers').innerHTML = htmlScorers || '<div style="padding:15px; color:#777; text-align:center;">No data available.</div>';

    let htmlAssists = '';
    let topAssists = [...allPlayers].sort((a,b) => b.player.seasonStats.assists - a.player.seasonStats.assists).slice(0, 10);
    topAssists.forEach((item, i) => {
        if (item.player.seasonStats.assists === 0) return;
        htmlAssists += `
            <div class="stat-row">
                <div class="stat-player-info"><b>${i+1}.</b> <img src="${item.team.logo}" width="16" height="16"> ${item.player.name}</div>
                <div class="stat-value">${item.player.seasonStats.assists}</div>
            </div>`;
    });
    document.getElementById('list-assists').innerHTML = htmlAssists || '<div style="padding:15px; color:#777; text-align:center;">No data available.</div>';

    let htmlTackles = '';
    let topTackles = [...allPlayers].sort((a,b) => b.player.seasonStats.tackles - a.player.seasonStats.tackles).slice(0, 10);
    topTackles.forEach((item, i) => {
        if (item.player.seasonStats.tackles === 0) return;
        htmlTackles += `
            <div class="stat-row">
                <div class="stat-player-info"><b>${i+1}.</b> <img src="${item.team.logo}" width="16" height="16"> ${item.player.name}</div>
                <div class="stat-value">${item.player.seasonStats.tackles}</div>
            </div>`;
    });
    document.getElementById('list-defenders').innerHTML = htmlTackles || '<div style="padding:15px; color:#777; text-align:center;">No data available.</div>';
}

function renderTable() {
    document.getElementById('matchweek-display').innerText = `${matchweek}/11`;
    document.getElementById('league-title-display').innerText = worldLeagues[userLeagueIndex].name;
    
    let tbody = document.getElementById('league-body');
    tbody.innerHTML = '';
    
    let myLeague = worldLeagues[userLeagueIndex].teams;
    let sortedLeague = [...myLeague].sort((a,b) => {
        if(b.pts !== a.pts) return b.pts - a.pts;
        return (b.gf - b.ga) - (a.gf - a.ga);
    });

    sortedLeague.forEach((team, index) => {
        let tr = document.createElement('tr');
        if(team === userTeamRef) tr.className = 'user-team-row';
        let stars = getTeamStarRating(team);
        let zoneClass = getLeagueZoneClass(userLeagueIndex, index + 1);
        tr.innerHTML = `
            <td><div class="pos-badge ${zoneClass}">${index + 1}</div></td>
            <td class="table-club-name"><img src="${team.logo}" class="club-logo" width="24" height="24"> ${team.name}</td>
            <td style="color:#FFD700; font-size:13px;">${renderStars(stars)}</td>
            <td>${team.w + team.d + team.l}</td>
            <td>${team.w}</td><td>${team.d}</td><td>${team.l}</td>
            <td>${team.gf}</td><td>${team.ga}</td><td>${team.gf - team.ga}</td>
            <td>${team.pts}</td>
        `;
        tbody.appendChild(tr);
    });

    let nextOpp = myLeague[currentOpponentIndex];
    let nextStars = getTeamStarRating(nextOpp);
    let pl = getPowerLabel(nextStars);
    document.getElementById('next-opponent-banner').innerHTML = `
        <div style="font-size:11px; text-transform:uppercase; letter-spacing:2px; color:#777; margin-bottom:6px;">Next Opponent</div>
        <div style="display:flex; align-items:center; justify-content:center; gap:10px; background:#1a1a1a; border:1px solid #444; border-radius:8px; padding:10px 18px; margin-bottom: 20px;">
            <img src="${nextOpp.logo}" width="32" height="32">
            <span style="font-size:17px; font-weight:bold; color:#fff;">${nextOpp.name}</span>
            <span style="font-size:13px; color:#FFD700;">${renderStars(nextStars)}</span>
            <span style="font-size:12px; font-weight:bold; padding:2px 8px; border-radius:4px; background:${pl.color}22; color:${pl.color}; border:1px solid ${pl.color}44;">${pl.text}</span>
        </div>`;

    if (document.getElementById('tab-stats').classList.contains('active')) {
        renderLeagueLeaders();
    }
}

document.getElementById('btn-play-match-table').addEventListener('click', () => {
    if (matchState === 'PRE_GAME') subsRemaining = 3; 
    switchScreen('screen-manage');
});

// --- 2B. CLUB STATS UI ---
function renderClubStats() {
    document.getElementById('club-stats-name').innerText = userTeamRef.name;
    document.getElementById('club-stats-budget').innerText = `€ ${userBudget.toFixed(1)}M`;

    // Form
    let formHtml = '';
    if (userTeamRef.form.length === 0) {
        formHtml = '<span style="color:#777;">No matches played yet.</span>';
    } else {
        userTeamRef.form.forEach(res => {
            let cls = res === 'W' ? 'form-w' : (res === 'D' ? 'form-d' : 'form-l');
            formHtml += `<div class="form-badge ${cls}">${res}</div>`;
        });
    }
    document.getElementById('club-stats-form').innerHTML = formHtml;

    // Injuries
    let injHtml = '';
    let injuries = userTeamRef.roster.filter(p => p.injuryTimer > 0);
    if (injuries.length === 0) {
        injHtml = '<span style="color:#00e676;">No current injuries.</span>';
    } else {
        injuries.forEach(p => {
            injHtml += `<div style="display:flex; justify-content:space-between; background:rgba(255,61,61,0.1); padding:4px 8px; border-radius:4px; border:1px solid rgba(255,61,61,0.3);">
                <span>${p.name}</span> <span style="color:#ff3d3d; font-weight:bold;">${p.injuryTimer} Wks</span>
            </div>`;
        });
    }
    document.getElementById('club-stats-injuries').innerHTML = injHtml;

    // Top Scorers
    let htmlScorers = '';
    let topScorers = [...userTeamRef.roster].sort((a,b) => b.seasonStats.goals - a.seasonStats.goals).slice(0, 5);
    topScorers.forEach((p, i) => {
        if (p.seasonStats.goals === 0) return;
        htmlScorers += `
            <div class="stat-row">
                <div class="stat-player-info"><b>${i+1}.</b> ${p.name}</div>
                <div class="stat-value">${p.seasonStats.goals}</div>
            </div>`;
    });
    document.getElementById('club-top-scorers').innerHTML = htmlScorers || '<div style="padding:15px; color:#777; text-align:center;">No goals scored yet.</div>';

    // Top Assists
    let htmlAssists = '';
    let topAssists = [...userTeamRef.roster].sort((a,b) => b.seasonStats.assists - a.seasonStats.assists).slice(0, 5);
    topAssists.forEach((p, i) => {
        if (p.seasonStats.assists === 0) return;
        htmlAssists += `
            <div class="stat-row">
                <div class="stat-player-info"><b>${i+1}.</b> ${p.name}</div>
                <div class="stat-value">${p.seasonStats.assists}</div>
            </div>`;
    });
    document.getElementById('club-top-assists').innerHTML = htmlAssists || '<div style="padding:15px; color:#777; text-align:center;">No assists recorded yet.</div>';
}

// --- 3. SQUAD MANAGEMENT & TACTICS UI ---

document.getElementById('tab-squad-view').addEventListener('click', () => {
    document.getElementById('tab-squad-view').classList.add('active');
    document.getElementById('tab-tactic-view').classList.remove('active');
    document.getElementById('manage-squad-content').classList.remove('hidden');
    document.getElementById('manage-tactic-content').classList.add('hidden');
});
document.getElementById('tab-tactic-view').addEventListener('click', () => {
    document.getElementById('tab-tactic-view').classList.add('active');
    document.getElementById('tab-squad-view').classList.remove('active');
    document.getElementById('manage-tactic-content').classList.remove('hidden');
    document.getElementById('manage-squad-content').classList.add('hidden');
});

function getPlayerTacticCoords(index, shape) {
    if (index === 0) return { x: 800 * 0.05, y: 450 * 0.5 }; 
    let formObj = shape[index - 1];
    let engineXOffset = Math.cos(formObj.angle) * formObj.dist * 0.6;
    let engineYOffset = Math.sin(formObj.angle) * formObj.dist * 1.3;
    
    let px = 50 + (engineXOffset / 800) * 50; 
    let py = 50 + (engineYOffset / 450) * 50;

    let finalX = (Math.max(10, Math.min(90, px)) / 100) * 800;
    let finalY = (Math.max(10, Math.min(90, py)) / 100) * 450;
    
    return { x: finalX, y: finalY };
}

function renderManageScreen() {
    let team = userTeamRef;
    let benchDiv = document.getElementById('bench-list');
    benchDiv.innerHTML = '';

    document.getElementById('subs-remaining').innerText = `Subs: ${subsRemaining}/3`;
    document.getElementById('subs-remaining').style.color = subsRemaining > 0 ? 'var(--accent)' : '#ff3d3d';

    let currentlySelectedPlayer = null;
    if (selectedBenchIndex !== null) currentlySelectedPlayer = team.roster[selectedBenchIndex];
    if (selectedPitchIndex !== null) currentlySelectedPlayer = team.roster[selectedPitchIndex];

    for(let i=6; i<team.roster.length; i++) { 
        let p = team.roster[i];
        let phase = getPhaseInfo(p.phaseValue);
        let ovr = calculatePlayerOVR(p.stats);
        
        let injBadge = p.injuryTimer > 0 ? `<span class="status-badge status-injured">INJ</span>` : ``;

        let div = document.createElement('div');
        div.className = 'bench-item' + (selectedBenchIndex === i ? ' selected' : '');
        div.innerHTML = `
            <span>${injBadge}#${p.number} ${p.name}</span> 
            <div>
                <span class="rating" style="margin-right:5px; background:${phase.color}; color:#000;">${phase.text}</span>
                <span class="rating">OVR: ${ovr}</span>
            </div>`;
        
        div.onmouseover = () => showStats(p, currentlySelectedPlayer);
        div.onclick = () => {
            selectedBenchIndex = i; attemptSwap(); renderManageScreen(); renderTacticCanvas();
        };
        benchDiv.appendChild(div);
    }

    for(let i=0; i<6; i++) {
        let p = team.roster[i];
        let slot = document.getElementById('slot-' + i);
        if(slot) { 
            let coords = getPlayerTacticCoords(i, team.shape);
            slot.style.left = `${(coords.x / 800) * 100}%`;
            slot.style.top = `${(coords.y / 450) * 100}%`;

            slot.innerText = p.number;
            slot.className = 'pitch-slot' + (selectedPitchIndex === i ? ' selected' : '') + (p.injuryTimer > 0 ? ' injured' : '');
            slot.onmouseover = () => showStats(p, currentlySelectedPlayer);
            slot.onclick = () => {
                selectedPitchIndex = i; attemptSwap(); renderManageScreen(); renderTacticCanvas();
            };
        }
    }

    let btnAction = document.getElementById('btn-manage-action');
    if (matchState === 'PRE_GAME') {
        btnAction.innerText = '▶ Start Match';
    } else if (matchState === 'HALFTIME') {
        btnAction.innerText = '▶ Start 2nd Half';
    } else {
        btnAction.innerText = '▶ Resume Match';
    }
}

function showStats(p, compareP = null) {
    let phase = getPhaseInfo(p.phaseValue);
    let ovr = calculatePlayerOVR(p.stats);
    let val = calculatePlayerValue(ovr);

    let getDiffHTML = (val1, val2, formatFn) => {
        if (!compareP || compareP === p) return '';
        let diff = val1 - val2;
        if (Math.abs(diff) < 0.01) return '';
        let cClass = diff > 0 ? 'diff-pos' : 'diff-neg';
        let str = diff > 0 ? '+' + formatFn(diff) : formatFn(diff);
        return `<span class="${cClass}">(${str})</span>`;
    };

    let ovrDiffStr = '';
    if (compareP && compareP !== p) {
        let cOvr = calculatePlayerOVR(compareP.stats);
        let d = ovr - cOvr;
        if (d !== 0) {
            let cClass = d > 0 ? 'diff-pos' : 'diff-neg';
            let str = d > 0 ? `+${d}` : d;
            ovrDiffStr = `<span class="${cClass}" style="font-size:16px;">(${str})</span>`;
        }
    }
    
    let condColor = p.condition > 60 ? '#00e676' : (p.condition > 30 ? '#FF851B' : '#ff3d3d');
    let injuryAlert = p.injuryTimer > 0 ? `<div style="color:#ff3d3d; font-weight:bold; margin-bottom:10px;">⚠️ INJURED (${p.injuryTimer} Weeks) - Stats Halved</div>` : ``;

    document.getElementById('player-details').innerHTML = `
        <div style="font-size:24px; font-weight:bold; color:var(--accent); margin-bottom:5px;">${ovr} OVR ${ovrDiffStr}</div>
        <h3>${p.name} #${p.number}</h3>
        <div style="color:var(--text-secondary); margin-bottom:15px; font-size:14px;">Est. Value: €${val}M</div>
        ${injuryAlert}
        <div class="detail-row">Condition: ${p.condition.toFixed(0)}% ${getDiffHTML(p.condition, compareP ? compareP.condition : 0, v=>v.toFixed(0))}</div>
        <div class="stat-bar-container"><div class="stat-bar" style="width: ${p.condition}%; background:${condColor};"></div></div>
        
        <div class="detail-row" style="color:${phase.color}; font-weight:bold; text-align:center; margin-top:10px;">Form: ${phase.text}</div>
        <div class="detail-row" style="margin-top:10px">Speed: ${p.stats.speed.toFixed(1)} ${getDiffHTML(p.stats.speed, compareP ? compareP.stats.speed : 0, v=>v.toFixed(1))}</div>
        <div class="stat-bar-container"><div class="stat-bar" style="width: ${(p.stats.speed/5.5)*100}%"></div></div>
        <div class="detail-row" style="margin-top:10px">Dribble: ${(p.stats.dribble*100).toFixed(0)}% ${getDiffHTML(p.stats.dribble, compareP ? compareP.stats.dribble : 0, v=>(v*100).toFixed(0))}</div>
        <div class="stat-bar-container"><div class="stat-bar" style="width: ${p.stats.dribble*100}%"></div></div>
        <div class="detail-row" style="margin-top:10px">Pass Acc: ${(p.stats.passAcc*100).toFixed(0)}% ${getDiffHTML(p.stats.passAcc, compareP ? compareP.stats.passAcc : 0, v=>(v*100).toFixed(0))}</div>
        <div class="stat-bar-container"><div class="stat-bar" style="width: ${p.stats.passAcc*100}%"></div></div>
        <div class="detail-row" style="margin-top:10px">Kick Pow: ${p.stats.kickPow.toFixed(0)} ${getDiffHTML(p.stats.kickPow, compareP ? compareP.stats.kickPow : 0, v=>v.toFixed(0))}</div>
        <div class="stat-bar-container"><div class="stat-bar" style="width: ${(p.stats.kickPow/40)*100}%"></div></div>
        <div class="detail-row" style="margin-top:10px">Def Style: ${p.stats.defStyle}</div>
    `;
}

function attemptSwap() {
    if(selectedBenchIndex !== null && selectedPitchIndex !== null) {
        let team = userTeamRef;
        let benchPlayer = team.roster[selectedBenchIndex];
        let pitchPlayer = team.roster[selectedPitchIndex];
        
        if (benchPlayer.injuryTimer > 0) {
            alert(`${benchPlayer.name} is currently injured and cannot play.`);
            selectedBenchIndex = null; selectedPitchIndex = null;
            renderManageScreen();
            return;
        }

        if (matchState === 'PRE_GAME') {
            team.roster[selectedPitchIndex] = benchPlayer;
            team.roster[selectedBenchIndex] = pitchPlayer;
        } else {
            if (subsRemaining > 0) {
                queueSubstitution(true, selectedPitchIndex, benchPlayer);
                team.roster[selectedPitchIndex] = benchPlayer;
                team.roster[selectedBenchIndex] = pitchPlayer;
                subsRemaining--;
            } else alert("No substitutions remaining!");
        }
        selectedBenchIndex = null; selectedPitchIndex = null;
    }
}

// --- TACTICS CANVAS DRAWING LOGIC ---
const tacticCanvas = document.getElementById('tacticCanvas');

document.getElementById('btn-toggle-curve').addEventListener('click', (e) => {
    curveState = (curveState + 1) % 3;
    if(curveState === 0) e.target.innerText = '↪️ Curve: OFF';
    if(curveState === 1) e.target.innerText = '↪️ Curve: LEFT';
    if(curveState === 2) { curveState = -1; e.target.innerText = '↪️ Curve: RIGHT'; }
});

function getBrushColor(type) {
    if (type === 'runs') return '#0074D9'; 
    if (type === 'defRuns') return '#FF4136'; 
    if (type === 'passes') return '#FFDC00'; 
    if (type === 'shots') return '#FF851B';
    return '#FFFFFF';
}

document.querySelectorAll('.tactic-brush').forEach(btn => {
    // Only standard brushes attach this logic (not toggle curve)
    if (btn.id === 'btn-toggle-curve') return;

    btn.addEventListener('click', (e) => {
        if (e.target.id === 'btn-clear-tactics') {
            drawnTactics = { runs: [], defRuns: [], passes: [], shots: [] };
            if (userTeamRef) userTeamRef.tactics = drawnTactics;
            renderTacticCanvas();
            return;
        }
        document.querySelectorAll('.tactic-brush:not(#btn-toggle-curve)').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentBrush = btn.dataset.brush;
    });
});

tacticCanvas.addEventListener('mousedown', (e) => {
    let rect = tacticCanvas.getBoundingClientRect();
    let x = (e.clientX - rect.left) / rect.width;
    let y = (e.clientY - rect.top) / rect.height;

    if (currentBrush === 'eraser') {
        for (let category in drawnTactics) {
            for (let i = drawnTactics[category].length - 1; i >= 0; i--) {
                let l = drawnTactics[category][i];
                let minX = Math.min(l.start.x, l.end.x) - 0.05;
                let maxX = Math.max(l.start.x, l.end.x) + 0.05;
                let minY = Math.min(l.start.y, l.end.y) - 0.05;
                let maxY = Math.max(l.start.y, l.end.y) + 0.05;
                
                if (x > minX && x < maxX && y > minY && y < maxY) {
                    drawnTactics[category].splice(i, 1);
                    if (userTeamRef) userTeamRef.tactics = drawnTactics;
                    renderTacticCanvas();
                    return; 
                }
            }
        }
        return;
    }

    isDrawingTactic = true;
    tacticStartPoint = { x, y };
});

tacticCanvas.addEventListener('mousemove', (e) => {
    if (!isDrawingTactic || currentBrush === 'eraser') return;
    
    let rect = tacticCanvas.getBoundingClientRect();
    let x = (e.clientX - rect.left) / rect.width;
    let y = (e.clientY - rect.top) / rect.height;

    let tempLine = { start: tacticStartPoint, end: { x, y } };

    if (curveState !== 0) {
        let dx = x - tacticStartPoint.x; 
        let dy = y - tacticStartPoint.y;
        let mx = tacticStartPoint.x + dx/2; 
        let my = tacticStartPoint.y + dy/2;
        let px = -dy * curveState; 
        let py = dx * curveState;
        tempLine.cp = { x: mx + px * 0.3, y: my + py * 0.3 };
    }

    renderTacticCanvas(tempLine);
});

tacticCanvas.addEventListener('mouseup', (e) => {
    if (!isDrawingTactic || currentBrush === 'eraser') return;
    isDrawingTactic = false;
    
    let rect = tacticCanvas.getBoundingClientRect();
    let x = (e.clientX - rect.left) / rect.width;
    let y = (e.clientY - rect.top) / rect.height;

    let distSq = (x - tacticStartPoint.x)**2 + (y - tacticStartPoint.y)**2;
    if (distSq > 0.005) {
        let lineObj = { start: tacticStartPoint, end: { x, y } };

        if (curveState !== 0) {
            let dx = x - tacticStartPoint.x; 
            let dy = y - tacticStartPoint.y;
            let mx = tacticStartPoint.x + dx/2; 
            let my = tacticStartPoint.y + dy/2;
            let px = -dy * curveState; 
            let py = dx * curveState;
            lineObj.cp = { x: mx + px * 0.3, y: my + py * 0.3 };
        }

        drawnTactics[currentBrush].push(lineObj);
        if (userTeamRef) userTeamRef.tactics = drawnTactics;
    }
    
    renderTacticCanvas();
});

tacticCanvas.addEventListener('mouseleave', () => {
    if (isDrawingTactic) {
        isDrawingTactic = false;
        renderTacticCanvas();
    }
});

function drawArrow(ctx, lineObj, color) {
    let fromx = lineObj.start.x * 800;
    let fromy = lineObj.start.y * 450;
    let tox = lineObj.end.x * 800;
    let toy = lineObj.end.y * 450;
    
    let headlen = 15; 
    let angle;
    
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    
    ctx.beginPath();
    ctx.moveTo(fromx, fromy);

    if (lineObj.cp) {
        let cpx = lineObj.cp.x * 800;
        let cpy = lineObj.cp.y * 450;
        ctx.quadraticCurveTo(cpx, cpy, tox, toy);
        // Tangent angle at the end of quadratic curve
        angle = Math.atan2(toy - cpy, tox - cpx);
    } else {
        ctx.lineTo(tox, toy);
        angle = Math.atan2(toy - fromy, tox - fromx);
    }
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(tox, toy);
    ctx.lineTo(tox - headlen * Math.cos(angle - Math.PI / 6), toy - headlen * Math.sin(angle - Math.PI / 6));
    ctx.moveTo(tox, toy);
    ctx.lineTo(tox - headlen * Math.cos(angle + Math.PI / 6), toy - headlen * Math.sin(angle + Math.PI / 6));
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(fromx, fromy, 5, 0, Math.PI * 2);
    ctx.fill();
}

function renderTacticCanvas(tempLine = null) {
    tacticCtx.clearRect(0, 0, 800, 450);
    
    if (userTeamRef && userTeamRef.tactics) {
        drawnTactics = userTeamRef.tactics;
    }

    for (let category in drawnTactics) {
        let color = getBrushColor(category);
        for (let line of drawnTactics[category]) {
            drawArrow(tacticCtx, line, color);
        }
    }

    if (tempLine) {
        drawArrow(tacticCtx, tempLine, getBrushColor(currentBrush));
    }
    
    if (userTeamRef) {
        for (let i = 0; i < 6; i++) {
            let p = userTeamRef.roster[i];
            let coords = getPlayerTacticCoords(i, userTeamRef.shape);
            
            tacticCtx.beginPath();
            tacticCtx.arc(coords.x, coords.y, 14, 0, Math.PI * 2);
            tacticCtx.fillStyle = userTeamRef.color;
            tacticCtx.fill();
            tacticCtx.lineWidth = 2;
            tacticCtx.strokeStyle = '#fff';
            tacticCtx.stroke();
            
            tacticCtx.fillStyle = '#fff';
            tacticCtx.font = 'bold 14px "Barlow Condensed", sans-serif';
            tacticCtx.textAlign = 'center';
            tacticCtx.textBaseline = 'middle';
            tacticCtx.fillText(p.number, coords.x, coords.y + 1);
            
            tacticCtx.font = '600 12px "Barlow Condensed", sans-serif';
            tacticCtx.fillStyle = '#fff';
            tacticCtx.shadowColor = '#000';
            tacticCtx.shadowBlur = 4;
            tacticCtx.fillText(p.name.split(' ').pop().substring(0, 10), coords.x, coords.y + 24);
            tacticCtx.shadowBlur = 0; 
        }
    }
}


// --- 4. WORLD LEAGUES UI ---
let activeWorldLeagueId = null;

function renderWorldScreen() {
    let select = document.getElementById('world-league-select');
    if(select.children.length === 0) {
        let domGroup = document.createElement('optgroup'); domGroup.label = "Domestic Pyramid";
        let forGroup = document.createElement('optgroup'); forGroup.label = "Foreign Leagues";
        worldLeagues.forEach(l => {
            let opt = document.createElement('option');
            opt.value = l.id; opt.innerText = l.name;
            if (l.region === 'Domestic') domGroup.appendChild(opt);
            else forGroup.appendChild(opt);
        });
        select.appendChild(domGroup); select.appendChild(forGroup);
        activeWorldLeagueId = worldLeagues[userLeagueIndex].id;
        select.value = activeWorldLeagueId;
        select.addEventListener('change', (e) => {
            activeWorldLeagueId = e.target.value; renderWorldScreen();
        });
    }

    let league = worldLeagues.find(l => l.id === activeWorldLeagueId);
    let activeIdx = worldLeagues.indexOf(league);
    let tbody = document.getElementById('world-league-body');
    tbody.innerHTML = '';
    
    let sorted = [...league.teams].sort((a,b) => {
        if(b.pts !== a.pts) return b.pts - a.pts; return (b.gf - b.ga) - (a.gf - a.ga);
    });

    sorted.forEach((team, index) => {
        let stars = getTeamStarRating(team);
        let tr = document.createElement('tr');
        if(team === userTeamRef) tr.className = 'user-team-row';
        let zoneClass = getLeagueZoneClass(activeIdx, index + 1);
        tr.innerHTML = `
            <td><div class="pos-badge ${zoneClass}">${index + 1}</div></td>
            <td style="text-align:left; display:flex; align-items:center; gap:8px;"><img src="${team.logo}" width="20" height="20"> ${team.name} <span style="color:#FFD700; font-size:10px; margin-left:5px;">${renderStars(stars)}</span></td>
            <td>${team.w + team.d + team.l}</td>
            <td>${team.w}</td><td>${team.d}</td><td>${team.l}</td>
            <td>${team.gf - team.ga}</td><td>${team.pts}</td>
        `;
        tbody.appendChild(tr);
    });

    let resDiv = document.getElementById('world-league-results');
    if (league.results.length === 0) resDiv.innerHTML = '<div style="color:#777; font-style:italic;">No matches played yet.</div>';
    else {
        resDiv.innerHTML = league.results.map(r => `
            <div style="display:flex; justify-content:space-between; background:var(--bg-card); padding:8px 12px; border-radius:6px; margin-bottom:8px; font-size:13px; border:1px solid var(--border);">
                <div style="flex:1; display:flex; align-items:center; gap:5px;"><img src="${r.t1.logo}" width="14" height="14"> <span>${r.t1.name}</span></div>
                <div style="font-weight:bold; background:#000; padding:2px 8px; border-radius:4px; letter-spacing:1px;">${r.s1} - ${r.s2}</div>
                <div style="flex:1; display:flex; align-items:center; justify-content:flex-end; gap:5px;"><span>${r.t2.name}</span> <img src="${r.t2.logo}" width="14" height="14"></div>
            </div>`).join('');
    }
}

// --- 5. TRANSFER MARKET UI ---
function renderMarketScreen() {
    let listingsDiv = document.getElementById('market-listings');
    listingsDiv.innerHTML = '';
    
    if (transferList.length === 0) listingsDiv.innerHTML = '<div style="color:#777; grid-column: 1 / -1;">No players available. Play a match to refresh the market.</div>';

    transferList.forEach((item, index) => {
        let card = document.createElement('div');
        card.className = 'market-card' + (selectedMarketIndex === index ? ' selected' : '');
        card.innerHTML = `
            <div class="market-card-header">
                <span class="market-card-name">${item.player.name}</span>
                <span class="market-card-ovr">${item.ovr} OVR</span>
            </div>
            <div class="market-card-club">
                <img src="${item.sourceTeam.logo}" width="16" height="16"> ${item.sourceTeam.name} (${item.leagueName})
            </div>
            <div class="market-card-price">€ ${item.price.toFixed(1)}M</div>
        `;
        card.onclick = () => { selectedMarketIndex = index; selectedSellIndex = null; renderMarketScreen(); };
        listingsDiv.appendChild(card);
    });

    let actionPanel = document.getElementById('market-action-panel');
    if (selectedMarketIndex !== null && transferList[selectedMarketIndex]) {
        actionPanel.style.opacity = '1';
        actionPanel.style.pointerEvents = 'auto';
        let item = transferList[selectedMarketIndex];
        let pStats = item.player.stats;
        
        document.getElementById('market-target-details').innerHTML = `
            <div style="font-size:18px; font-weight:bold; margin-bottom:5px;">${item.player.name}</div>
            <div style="color:var(--accent); font-weight:bold; margin-bottom:10px;">${item.ovr} OVR</div>
            <div style="font-size:12px; color:#aaa; display:grid; grid-template-columns:1fr 1fr; gap:5px;">
                <span>SPD: ${pStats.speed.toFixed(1)}</span>
                <span>KCK: ${pStats.kickPow.toFixed(0)}</span>
                <span>PAS: ${(pStats.passAcc*100).toFixed(0)}%</span>
                <span>DRB: ${(pStats.dribble*100).toFixed(0)}%</span>
            </div>
        `;

        let rosterList = document.getElementById('market-roster-list');
        rosterList.innerHTML = '';
        let team = userTeamRef; 
        
        for(let i=1; i<team.roster.length; i++) { 
            let p = team.roster[i];
            let pOvr = calculatePlayerOVR(p.stats);
            let pVal = (parseFloat(calculatePlayerValue(pOvr)) * 0.75).toFixed(1);
            
            let div = document.createElement('div');
            div.className = 'bench-item' + (selectedSellIndex === i ? ' selected' : '');
            div.innerHTML = `<span>${p.name} <span style="color:#777; font-size:11px;">(${pOvr} OVR)</span></span> <span style="color:var(--accent);">+€${pVal}M</span>`;
            div.onclick = () => { selectedSellIndex = i; renderMarketScreen(); };
            rosterList.appendChild(div);
        }

        if (selectedSellIndex !== null) {
            let p = team.roster[selectedSellIndex];
            let pOvr = calculatePlayerOVR(p.stats);
            let pVal = parseFloat(calculatePlayerValue(pOvr)) * 0.75;
            let net = item.price - pVal;
            
            document.getElementById('market-cost').innerText = `€ ${item.price.toFixed(1)}M`;
            document.getElementById('market-revenue').innerText = `+ € ${pVal.toFixed(1)}M`;
            document.getElementById('market-net').innerText = `€ ${Math.abs(net).toFixed(1)}M`;
            
            let btn = document.getElementById('btn-confirm-transfer');
            if (userBudget >= net) {
                btn.disabled = false;
                document.getElementById('market-net').style.color = net <= 0 ? '#00e676' : '#fff';
                if(net < 0) document.getElementById('market-net').innerText = `+ € ${Math.abs(net).toFixed(1)}M`;
            } else {
                btn.disabled = true;
                document.getElementById('market-net').style.color = '#ff3d3d';
            }
            
            btn.onclick = () => {
                let outPlayer = team.roster[selectedSellIndex];
                if (executeTransfer(team, selectedSellIndex, item)) {
                    generateTransferNews(userTeamRef, item.player, outPlayer);
                    selectedMarketIndex = null; selectedSellIndex = null;
                    renderTopNav(); renderMarketScreen(); 
                }
            }
        } else {
            document.getElementById('market-cost').innerText = `-`;
            document.getElementById('market-revenue').innerText = `-`;
            document.getElementById('market-net').innerText = `€ 0.0M`;
            document.getElementById('market-net').style.color = 'white';
            document.getElementById('btn-confirm-transfer').disabled = true;
        }
    } else {
        actionPanel.style.opacity = '0';
        actionPanel.style.pointerEvents = 'none';
    }
}

// --- 6. MATCH ENGINE INTEGRATION ---
document.getElementById('btn-manage-action').addEventListener('click', () => {
    topNav.classList.add('hidden');
    
    if (matchState === 'PRE_GAME') {
        for (let i = 0; i < 6; i++) {
            if (userTeamRef.roster[i].injuryTimer > 0) {
                alert(`Cannot start match: ${userTeamRef.roster[i].name} is injured. Please substitute them out.`);
                topNav.classList.remove('hidden');
                return;
            }
        }

        switchScreen('screen-match');
        showMatchIntro(() => {
            let myLeague = worldLeagues[userLeagueIndex].teams;
            let aiTeam = myLeague[currentOpponentIndex];
            initMatch(userTeamRef, aiTeam, {
                onUpdateUI: updateMatchStatsHUD,
                onHalftime: handleHalftime,
                onMatchEnd: processMatchEnd
            });
        });
        matchState = 'MID_GAME';
    } 
    else if (matchState === 'HALFTIME') {
        switchScreen('screen-match');
        resumeFromHalftime();
        matchState = 'MID_GAME';
    } 
    else if (matchState === 'MID_GAME') {
        switchScreen('screen-match');
        resumeMatch();
    }
});

document.getElementById('btn-pause-match').addEventListener('click', () => {
    pauseMatch();
    switchScreen('screen-manage');
});

function handleHalftime() {
    matchState = 'HALFTIME';
    switchScreen('screen-manage');
}

function showMatchIntro(callback) {
    let myLeague = worldLeagues[userLeagueIndex].teams;
    let aiTeam = myLeague[currentOpponentIndex];
    let intro = document.getElementById('match-intro');
    
    document.getElementById('intro-home-name').textContent = userTeamRef.name.toUpperCase();
    document.getElementById('intro-away-name').textContent = aiTeam.name.toUpperCase();
    document.getElementById('intro-home-logo').src = userTeamRef.logo;
    document.getElementById('intro-away-logo').src = aiTeam.logo;
    
    intro.style.display = 'flex';
    intro.classList.remove('fade-out');
    
    setTimeout(() => {
        intro.classList.add('fade-out');
        setTimeout(() => {
            intro.style.display = 'none'; intro.classList.remove('fade-out'); callback();
        }, 700);
    }, 1600);
}

function generatePlayerStatHTML(p) {
    let r = Math.min(10, Math.max(0, p.matchStats.rating));
    let colorClass = r >= 8 ? '#2ECC40' : (r <= 4 ? '#FF4136' : '#FFD700');
    let animClass = p.uiEvent ? ` ${p.uiEvent}` : '';
    
    return `
        <div class="player-stat-card${animClass}" style="border-left: 5px solid ${p.color}">
            <div class="player-stat-header">
                <span>#${p.number} - ${p.name.split(' ')[1] || p.name}</span>
                <span class="rating" style="background-color: ${colorClass}; color: ${r >= 8 || r <= 4 ? '#fff' : '#000'}">${r.toFixed(1)}</span>
            </div>
            <div class="player-stat-row"><span>Role: ${p.role}</span> <span style="color:${getPhaseInfo(p.phaseValue).color}">${getPhaseInfo(p.phaseValue).text}</span></div>
            <div class="player-stat-row"><span>Goals: ${p.matchStats.goals}</span> <span>Assists: ${p.matchStats.assists}</span></div>
            <div class="player-stat-row"><span>Tackles: ${p.matchStats.tackles}</span> <span>Passes: ${p.matchStats.passes}</span></div>
        </div>
    `;
}

function updateMatchStatsHUD(teamLeftPlayers, teamRightPlayers) {
    let tLeftInfo = userTeamRef;
    let leftHTML = `
        <div class="flex-header" style="color:${tLeftInfo.color}">
            <img src="${tLeftInfo.logo}" class="club-logo" width="30" height="30">
            <h2 style="margin:0;">${tLeftInfo.name}</h2>
        </div>`;
    for(let p of teamLeftPlayers) leftHTML += generatePlayerStatHTML(p);
    document.getElementById('left-stats').innerHTML = leftHTML;

    let tRightInfo = worldLeagues[userLeagueIndex].teams[currentOpponentIndex];
    let rightHTML = `
        <div class="flex-header" style="color:${tRightInfo.color}">
            <img src="${tRightInfo.logo}" class="club-logo" width="30" height="30">
            <h2 style="margin:0;">${tRightInfo.name}</h2>
        </div>`;
    for(let p of teamRightPlayers) rightHTML += generatePlayerStatHTML(p);
    document.getElementById('right-stats').innerHTML = rightHTML;
}

function processMatchEnd(scoreLeft, scoreRight, matchPlayers) {
    matchState = 'PRE_GAME';
    subsRemaining = 3;

    let myLeague = worldLeagues[userLeagueIndex].teams;
    let aiTeam = myLeague[currentOpponentIndex];

    let mvp = matchPlayers.reduce((best, p) => p.matchStats.rating > best.matchStats.rating ? p : best, matchPlayers[0]);
    let isUserMVP = userTeamRef.roster.some(r => r.name === mvp.name);
    let mvpTeam = isUserMVP ? userTeamRef : aiTeam;

    let userInjuriesThisMatch = [];

    for (let p of matchPlayers) {
        let ratingDiff = p.matchStats.rating - 6.0;
        p.phaseValue = Math.max(0, Math.min(100, p.phaseValue + ratingDiff * 5));
        let rosterObj = userTeamRef.roster.find(r => r.name === p.name) || aiTeam.roster.find(r => r.name === p.name);
        
        if (rosterObj) {
            rosterObj.phaseValue = p.phaseValue;
            rosterObj.seasonStats.goals += p.matchStats.goals;
            rosterObj.seasonStats.assists += p.matchStats.assists;
            rosterObj.seasonStats.tackles += p.matchStats.tackles;

            if (p.injuryTimer > 0 && rosterObj.injuryTimer === 0) {
                rosterObj.injuryTimer = p.injuryTimer;
                if (userTeamRef.roster.includes(rosterObj)) {
                    userInjuriesThisMatch.push(rosterObj);
                }
            }
        }
    }

    userTeamRef.gf += scoreLeft; userTeamRef.ga += scoreRight;
    aiTeam.gf += scoreRight; aiTeam.ga += scoreLeft;

    let matchOutcome = 'D';
    if (scoreLeft > scoreRight)      { userTeamRef.pts += 3; userTeamRef.w++; aiTeam.l++; matchOutcome = 'W'; }
    else if (scoreRight > scoreLeft) { aiTeam.pts += 3; aiTeam.w++; userTeamRef.l++; matchOutcome = 'L'; }
    else                             { userTeamRef.pts++; userTeamRef.d++; aiTeam.pts++; aiTeam.d++; }

    // Update 5-game form array
    userTeamRef.form.push(matchOutcome);
    if (userTeamRef.form.length > 5) userTeamRef.form.shift();

    lastMatchRevenue = awardMatchMoney(matchOutcome);
    worldLeagues[userLeagueIndex].results = [{ t1: userTeamRef, s1: scoreLeft, t2: aiTeam, s2: scoreRight }];
    
    simulateWorldMatchweek(userTeamRef, aiTeam, userLeagueIndex);
    let recoveredUserPlayers = advanceWorldConditionAndInjuries(userTeamRef);
    
    refreshMarket(worldLeagues, userTeamRef);
    selectedMarketIndex = null;
    
    let aiTransfer = simulateAITransfer(worldLeagues, userTeamRef);
    if (aiTransfer) generateAITransferNews(aiTransfer.player, aiTransfer.from, aiTransfer.to);

    recoveredUserPlayers.forEach(p => generateRecoveryNews(p, userTeamRef));
    userInjuriesThisMatch.forEach(p => generateInjuryNews(p, userTeamRef, p.injuryTimer));

    let localLeagueResults = worldLeagues[userLeagueIndex].results.slice(1);
    if (localLeagueResults.length > 0) {
        let biggestWin = localLeagueResults.reduce((max, r) => Math.abs(r.s1 - r.s2) > Math.abs(max.s1 - max.s2) ? r : max, localLeagueResults[0]);
        generateOtherClubResultNews(biggestWin);
        
        let potwTeam = biggestWin.s1 >= biggestWin.s2 ? biggestWin.t1 : biggestWin.t2;
        let potwPlayer = potwTeam.roster[Math.floor(Math.random() * 5) + 1]; 
        generatePOTWNews(potwPlayer, potwTeam);
    }

    generateMatchMVPNews(mvp, mvpTeam, isUserMVP);
    generateMatchNews(userTeamRef, aiTeam, scoreLeft, scoreRight);

    showResultsScreen(userTeamRef, scoreLeft, aiTeam, scoreRight, localLeagueResults);
}

function resultRowHTML(t1, s1, t2, s2, isUser) {
    let outcome = s1 > s2 ? 'W' : s1 < s2 ? 'L' : 'D';
    let outcomeClass = outcome === 'W' ? 'outcome-w' : outcome === 'L' ? 'outcome-l' : 'outcome-d';
    return `
        <div class="result-row ${isUser ? 'user-result' : ''}">
            <div class="result-team">
                <img src="${t1.logo}" width="22" height="22">
                <span>${t1.name}</span>
                ${isUser ? `<span class="result-outcome ${outcomeClass}">${outcome}</span>` : ''}
            </div>
            <div class="result-score">${s1} – ${s2}</div>
            <div class="result-team right">
                <span>${t2.name}</span>
                <img src="${t2.logo}" width="22" height="22">
            </div>
        </div>`;
}

function showResultsScreen(uTeam, uScore, aiTeam, aiScore, localLeagueResults) {
    document.getElementById('results-user-match').innerHTML = resultRowHTML(uTeam, uScore, aiTeam, aiScore, true);
    document.getElementById('results-other-matches').innerHTML = localLeagueResults.map(r => resultRowHTML(r.t1, r.s1, r.t2, r.s2, false)).join('');

    let tempRev = document.getElementById('temp-match-revenue');
    if (tempRev) tempRev.remove();

    let revDiv = document.createElement('div');
    revDiv.id = 'temp-match-revenue';
    revDiv.style.cssText = 'text-align:center; color:var(--accent); font-weight:bold; font-size:18px; margin-bottom:15px;';
    revDiv.innerText = `Matchday Revenue: + €${lastMatchRevenue.toFixed(1)}M`;
    document.getElementById('results-user-match').appendChild(revDiv);

    switchScreen('screen-results');
}

// --- SEASON PROGRESSION & END OF SEASON LOGIC ---
document.getElementById('btn-results-continue').addEventListener('click', () => {
    let tempRev = document.getElementById('temp-match-revenue');
    if(tempRev) tempRev.remove();

    if (matchweek >= 11) {
        handleSeasonEnd();
    } else {
        matchweek++;
        currentOpponentIndex++;
        renderTopNav();
        topNav.classList.remove('hidden');
        switchScreen('screen-dashboard', 'nav-btn-home');
    }
});

function handleSeasonEnd() {
    let myLeague = worldLeagues[userLeagueIndex];
    let sortedLeague = [...myLeague.teams].sort((a,b) => {
        if(b.pts !== a.pts) return b.pts - a.pts;
        return (b.gf - b.ga) - (a.gf - a.ga);
    });
    
    let finalRank = sortedLeague.indexOf(userTeamRef) + 1;
    let prize = awardSeasonPrize(myLeague.tier, finalRank);

    let isPromoted = false;
    let isRelegated = false;

    if (userLeagueIndex === 0 && finalRank > 8) isRelegated = true;
    if (userLeagueIndex === 1) {
        if (finalRank <= 4) isPromoted = true;
        if (finalRank > 9) isRelegated = true;
    }
    if (userLeagueIndex === 2 && finalRank <= 5) isPromoted = true;

    let positionStr = finalRank + (finalRank===1?'st':finalRank===2?'nd':finalRank===3?'rd':'th');
    generateSeasonNews(userTeamRef, positionStr, myLeague.name, isPromoted, isRelegated);

    let modal = document.createElement('div');
    modal.style.cssText = 'position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.95); z-index:9999; display:flex; align-items:center; justify-content:center; flex-direction:column;';
    modal.innerHTML = `
        <h1 style="font-size:64px; color:var(--accent); margin-bottom:10px;">SEASON ${season} COMPLETED</h1>
        <h2 style="font-size:32px; color:#fff; margin-bottom:40px;">${myLeague.name} · Finished ${positionStr}</h2>
        <div style="background:var(--bg-panel); border:1px solid var(--border); padding:30px; border-radius:12px; text-align:center;">
            <div style="font-size:18px; color:#aaa; margin-bottom:10px;">Board Prize Money & TV Rights</div>
            <div style="font-size:48px; font-weight:bold; color:var(--accent); margin-bottom:30px;">+ €${prize.toFixed(1)}M</div>
            <button id="btn-advance-season" class="btn">Advance to Season ${season+1}</button>
        </div>
    `;
    document.body.appendChild(modal);

    document.getElementById('btn-advance-season').addEventListener('click', () => {
        modal.remove();
        
        processSeasonEnd();

        userLeagueIndex = worldLeagues.findIndex(l => l.teams.includes(userTeamRef));
        
        let uIdx = worldLeagues[userLeagueIndex].teams.indexOf(userTeamRef);
        worldLeagues[userLeagueIndex].teams.splice(uIdx, 1);
        worldLeagues[userLeagueIndex].teams.unshift(userTeamRef);

        season++;
        matchweek = 1;
        currentOpponentIndex = 1;
        userTeamRef.form = [];

        renderTopNav();
        topNav.classList.remove('hidden');
        switchScreen('screen-dashboard', 'nav-btn-home');
    });
}