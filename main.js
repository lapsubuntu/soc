import { Vector } from './vector.js';
import { Ball } from './ball.js';
import { Player } from './player.js';
import { pm } from './particles.js';

// --- 1. DOM ELEMENTS & STATE ---
const screenCreate = document.getElementById('screen-create');
const screenTable = document.getElementById('screen-table');
const screenManage = document.getElementById('screen-manage');
const screenMatch = document.getElementById('screen-match');

const btnCreate = document.getElementById('btn-create');
const btnToManage = document.getElementById('btn-to-manage');
const btnPlayMatch = document.getElementById('btn-play-match');

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const width = canvas.width;
const height = canvas.height;

// --- 2. META-GAME DATA ---
const PREFIXES = ["Real", "Sporting", "Dynamo", "Inter", "FC", "Atletico", "United", "Racing"];
const SUFFIXES = ["City", "Rovers", "Wanderers", "Boys", "Strikers", "Titans", "Athletic", "Town"];
const FIRST_NAMES = ["John", "Alex", "David", "Chris", "Tom", "James", "Luke", "Paul", "Sam", "Leo"];
const LAST_NAMES = ["Smith", "Johnson", "Williams", "Brown", "Jones", "Garcia", "Miller", "Davis", "Moore"];
const COLORS = ['#FF4136', '#0074D9', '#2ECC40', '#FF851B', '#B10DC9', '#FFDC00', '#F012BE', '#FFFFFF', '#000000'];

const FORMATIONS = [
    [{angle: -Math.PI/3, dist: 250}, {angle: Math.PI/3, dist: 250}, {angle: 0, dist: 150}, {angle: -Math.PI/6, dist: 100}, {angle: Math.PI/6, dist: 100}], 
    [{angle: -Math.PI/6, dist: 300}, {angle: Math.PI/6, dist: 300}, {angle: Math.PI, dist: 200}, {angle: -Math.PI/4, dist: 150}, {angle: Math.PI/4, dist: 150}], 
    [{angle: -Math.PI/2, dist: 350}, {angle: Math.PI/2, dist: 350}, {angle: 0, dist: 300}, {angle: -Math.PI/3, dist: 150}, {angle: Math.PI/3, dist: 150}], 
    [{angle: 0, dist: 400}, {angle: Math.PI, dist: 250}, {angle: Math.PI/4, dist: 250}, {angle: -Math.PI/4, dist: 250}, {angle: 0, dist: 150}], 
];

let league = [];
let matchweek = 1;
let userTeamIndex = 0;
let currentOpponentIndex = 1;

let selectedBenchIndex = null;
let selectedPitchIndex = null;

// --- 3. MATCH STATE ---
const ball = new Ball(width / 2, height / 2);
const goalY = height / 2;
const goalHalfWidth = 70;
const leftGoalPos = new Vector(0, goalY);
const rightGoalPos = new Vector(width, goalY);

let teamLeft = [];
let teamRight = [];
let teamLeftOutfield = [];
let teamRightOutfield = [];
let allPlayers = [];
let allOutfieldPlayers = [];

let isMatchActive = false;
let matchFrames = 0;
const MAX_MATCH_FRAMES = 3600; 
let scoreLeft = 0;
let scoreRight = 0;
let owner = null; 
let lastTouch = null; 
let contestCooldown = 0; 
let passLockout = 0; 
let passCooldown = 0; 
let passFrustration = 0; 
let shotGracePeriod = 0; 
let leftDiver = null;
let rightDiver = null;
let uiUpdateTimer = 0;
let screenShake = 0;
let gameLoopId = null;

// --- 4. UTILITY & GENERATOR FUNCTIONS ---

function hexToRgbVals(hex) {
    let r = 0, g = 0, b = 0;
    if (hex.length === 4) {
        r = parseInt(hex[1]+hex[1], 16);
        g = parseInt(hex[2]+hex[2], 16);
        b = parseInt(hex[3]+hex[3], 16);
    } else if (hex.length === 7) {
        r = parseInt(hex.substring(1, 3), 16);
        g = parseInt(hex.substring(3, 5), 16);
        b = parseInt(hex.substring(5, 7), 16);
    }
    return { r: r/255, g: g/255, b: b/255 };
}

function generateLogoSVG(teamColor, teamName) {
    const shapes = ['triangle', 'square', 'circle', 'ellipse', 'diamond', 'shield'];
    const fills = ['#ffffff', '#222222', '#333333', '#dddddd', '#f4f4f4', '#111111'];
    const symbols = ['✦', '★', '⚽', '♠', '♣', '♦', '♥', '⚡', '⚔', '🛡', '⚓', '♚', '♛', '🦅', '🦁', '🐉', '🐺', '🐻', '🔥', '🗡'];

    let isSymbolOnly = Math.random() < 0.25;
    let useInitials = Math.random() < 0.5;

    let initials = teamName.split(' ').map(w => w[0]).join('').substring(0, 3).toUpperCase();
    let symbol = symbols[Math.floor(Math.random() * symbols.length)];
    
    let shape = shapes[Math.floor(Math.random() * shapes.length)];
    let fill = fills[Math.floor(Math.random() * fills.length)];
    
    let textFill = teamColor;
    let textStroke = '#ffffff';

    let shapeSVG = "";

    if (isSymbolOnly) {
        textStroke = '#111111'; 
    } else {
        let strokeWidth = 8;
        if (shape === 'triangle') shapeSVG = `<polygon points="10,10 90,10 50,90" fill="${fill}" stroke="${teamColor}" stroke-width="${strokeWidth}" stroke-linejoin="round"/>`;
        else if (shape === 'square') shapeSVG = `<rect x="15" y="15" width="70" height="70" fill="${fill}" stroke="${teamColor}" stroke-width="${strokeWidth}" rx="8"/>`;
        else if (shape === 'circle') shapeSVG = `<circle cx="50" cy="50" r="40" fill="${fill}" stroke="${teamColor}" stroke-width="${strokeWidth}"/>`;
        else if (shape === 'ellipse') shapeSVG = `<ellipse cx="50" cy="50" rx="45" ry="35" fill="${fill}" stroke="${teamColor}" stroke-width="${strokeWidth}"/>`;
        else if (shape === 'diamond') shapeSVG = `<polygon points="50,10 90,50 50,90 10,50" fill="${fill}" stroke="${teamColor}" stroke-width="${strokeWidth}" stroke-linejoin="round"/>`;
        else if (shape === 'shield') shapeSVG = `<path d="M 15 15 L 85 15 L 85 45 C 85 75 50 95 50 95 C 50 95 15 75 15 45 Z" fill="${fill}" stroke="${teamColor}" stroke-width="${strokeWidth}" stroke-linejoin="round"/>`;

        textStroke = (fill === '#ffffff' || fill === '#f4f4f4' || fill === '#dddddd') ? '#111111' : '#ffffff';
    }

    let innerContent = useInitials && !isSymbolOnly ? initials : symbol;
    let fontSize = (useInitials && !isSymbolOnly) ? (initials.length === 3 ? "28" : "36") : (isSymbolOnly ? "75" : "45");
    let textY = (useInitials && !isSymbolOnly) ? "54" : "55";
    
    let f = hexToRgbVals(textFill);
    let s = hexToRgbVals(textStroke);

    let filterSVG = `
    <defs>
        <filter id="recolor">
            <feColorMatrix in="SourceAlpha" type="matrix" values="0 0 0 0 ${f.r}  0 0 0 0 ${f.g}  0 0 0 0 ${f.b}  0 0 0 1 0" result="fill"/>
            <feMorphology in="SourceAlpha" operator="dilate" radius="2.5" result="dilated"/>
            <feColorMatrix in="dilated" type="matrix" values="0 0 0 0 ${s.r}  0 0 0 0 ${s.g}  0 0 0 0 ${s.b}  0 0 0 1 0" result="stroke"/>
            <feMerge>
                <feMergeNode in="stroke"/>
                <feMergeNode in="fill"/>
            </feMerge>
        </filter>
    </defs>`;

    let textSVG = `<text x="50" y="${textY}" font-size="${fontSize}" font-family="sans-serif" font-weight="bold" text-anchor="middle" dominant-baseline="middle" filter="url(#recolor)">${innerContent}</text>`;
    let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100">${filterSVG}${shapeSVG}${textSVG}</svg>`;
    
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

function randomName() {
    return FIRST_NAMES[Math.floor(Math.random()*FIRST_NAMES.length)] + " " + LAST_NAMES[Math.floor(Math.random()*LAST_NAMES.length)];
}

function getPhaseInfo(val) {
    if(val < 20) return {text: "Terrible", color: "#FF4136"};
    if(val < 40) return {text: "Bad", color: "#FF851B"};
    if(val < 60) return {text: "Regular", color: "#AAAAAA"};
    if(val < 80) return {text: "Good", color: "#2ECC40"};
    return {text: "On Fire", color: "#FFDC00"};
}

function generateRoster() {
    let roster = [];
    for(let i=0; i<10; i++) {
        let stats = {
            speed: 3.0 + Math.random() * 1.2,      
            aoc: 30 + Math.random() * 15,          
            passAcc: 0.5 + Math.random() * 0.5,    
            passPow: 22 + Math.random() * 10,      
            kickAcc: 0.4 + Math.random() * 0.6,    
            kickPow: 26 + Math.random() * 12,
            dribble: 0.3 + Math.random() * 0.6,    
            confidence: 0.2 + Math.random() * 0.8,
            reaction: Math.floor(8 + Math.random() * 12), 
            aggression: 0.2 + Math.random() * 0.8, 
            defStyle: ['Tight', 'Zonal', 'Interceptor'][Math.floor(Math.random() * 3)]
        };
        roster.push({ 
            name: randomName(), 
            number: i+2, 
            stats: stats,
            phaseValue: Math.floor(40 + Math.random() * 20) 
        });
    }
    return roster;
}

function createTeam(name, color, shapeIdx) {
    return {
        name: name, color: color, shape: FORMATIONS[shapeIdx],
        logo: generateLogoSVG(color, name), 
        roster: generateRoster(),
        pts: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0
    };
}

function assignRoles(outfieldArray) {
    if (!outfieldArray || outfieldArray.length === 0) return;
    let players = [...outfieldArray];
    
    players.sort((a, b) => b.effStats.speed - a.effStats.speed);
    if (players.length > 0) { let w1 = players.shift(); w1.role = 'Winger'; w1.wingerSide = -1; }
    if (players.length > 0) { let w2 = players.shift(); w2.role = 'Winger'; w2.wingerSide = 1; }

    players.sort((a, b) => (b.effStats.kickAcc + b.effStats.kickPow) - (a.effStats.kickAcc + a.effStats.kickPow));
    if (players.length > 0) { let st = players.shift(); st.role = 'Striker'; }
    
    while (players.length > 0) { 
        let sp = players.shift(); sp.role = 'Support'; 
    }
}

function resetField(kickoffTeam = null) {
    ball.pos = new Vector(width / 2, height / 2);
    ball.vel.mult(0);
    ball.isShot = false;
    ball.spin = 0;
    ball.history = [];
    
    owner = null;
    lastTouch = null;
    shotGracePeriod = 0;
    passLockout = 60; 
    
    for (let p of allPlayers) {
        p.pos = p.startPos.copy();
        p.vel.mult(0);
        p.isJuking = false;
        p.isShielding = false;
        p.stunTimer = 0;
        p.lookDir = teamLeft.includes(p) ? new Vector(1, 0) : new Vector(-1, 0);
    }

    if (kickoffTeam) {
        let kickoffPlayer = kickoffTeam === teamLeft ? teamLeftOutfield[teamLeftOutfield.length - 1] : teamRightOutfield[teamRightOutfield.length - 1];
        kickoffPlayer.pos = new Vector(width / 2, height / 2);
        owner = kickoffPlayer;
        passLockout = 45; 
        contestCooldown = 45; 
    }
}

// --- 5. UI NAVIGATION & RENDERING ---

btnCreate.addEventListener('click', () => {
    let uName = document.getElementById('club-name').value || "My FC";
    let uColor = document.getElementById('club-color').value;
    let uShape = parseInt(document.getElementById('club-shape').value);
    
    league.push(createTeam(uName, uColor, uShape));
    
    for(let i=0; i<11; i++) {
        let aiName = PREFIXES[Math.floor(Math.random()*PREFIXES.length)] + " " + SUFFIXES[Math.floor(Math.random()*SUFFIXES.length)];
        let aiColor = COLORS[i % COLORS.length];
        let aiShape = Math.floor(Math.random() * FORMATIONS.length);
        league.push(createTeam(aiName, aiColor, aiShape));
    }
    
    renderTable();
    screenCreate.classList.remove('active');
    screenTable.classList.add('active');
});

function renderTable() {
    document.getElementById('matchweek-display').innerText = matchweek;
    let tbody = document.getElementById('league-body');
    tbody.innerHTML = '';
    
    let sortedLeague = [...league].sort((a,b) => {
        if(b.pts !== a.pts) return b.pts - a.pts;
        return (b.gf - b.ga) - (a.gf - a.ga);
    });

    sortedLeague.forEach((team, index) => {
        let tr = document.createElement('tr');
        if(team === league[userTeamIndex]) tr.className = 'user-team-row';
        tr.innerHTML = `
            <td>${index + 1}</td>
            <td class="table-club-name"><img src="${team.logo}" class="club-logo" width="24" height="24"> ${team.name}</td>
            <td>${team.w + team.d + team.l}</td>
            <td>${team.w}</td><td>${team.d}</td><td>${team.l}</td>
            <td>${team.gf}</td><td>${team.ga}</td><td>${team.gf - team.ga}</td>
            <td>${team.pts}</td>
        `;
        tbody.appendChild(tr);
    });
}

btnToManage.addEventListener('click', () => {
    screenTable.classList.remove('active');
    screenManage.classList.add('active');
    renderManageScreen();
});

function renderManageScreen() {
    let team = league[userTeamIndex];
    let benchDiv = document.getElementById('bench-list');
    benchDiv.innerHTML = '';

    for(let i=6; i<10; i++) { 
        let p = team.roster[i];
        let phase = getPhaseInfo(p.phaseValue);
        let div = document.createElement('div');
        div.className = 'bench-item' + (selectedBenchIndex === i ? ' selected' : '');
        div.innerHTML = `
            <span>#${p.number} ${p.name}</span> 
            <div>
                <span class="rating" style="margin-right:5px; background:${phase.color}; color:#000;">${phase.text}</span>
                <span class="rating">OVR: ${Math.floor(p.stats.speed + p.stats.passAcc*10)}</span>
            </div>`;
        
        div.onmouseover = () => showStats(p);
        div.onclick = () => {
            selectedBenchIndex = i;
            attemptSwap();
            renderManageScreen();
        };
        benchDiv.appendChild(div);
    }

    for(let i=0; i<6; i++) {
        let p = team.roster[i];
        let slot = document.getElementById('slot-' + i);
        if(slot) { 
            slot.innerText = p.number;
            slot.className = 'pitch-slot' + (selectedPitchIndex === i ? ' selected' : '');
            
            slot.onmouseover = () => showStats(p);
            slot.onclick = () => {
                selectedPitchIndex = i;
                attemptSwap();
                renderManageScreen();
            };
        }
    }
}

function showStats(p) {
    let phase = getPhaseInfo(p.phaseValue);
    document.getElementById('player-details').innerHTML = `
        <h3>${p.name} #${p.number}</h3>
        <div class="detail-row" style="color:${phase.color}; font-weight:bold; text-align:center;">Form: ${phase.text}</div>
        
        <div class="detail-row">Speed: ${p.stats.speed.toFixed(1)}</div>
        <div class="stat-bar-container"><div class="stat-bar" style="width: ${(p.stats.speed/4.5)*100}%"></div></div>

        <div class="detail-row" style="margin-top:10px">Dribble: ${(p.stats.dribble*100).toFixed(0)}%</div>
        <div class="stat-bar-container"><div class="stat-bar" style="width: ${p.stats.dribble*100}%"></div></div>
        
        <div class="detail-row" style="margin-top:10px">Pass Acc: ${(p.stats.passAcc*100).toFixed(0)}%</div>
        <div class="stat-bar-container"><div class="stat-bar" style="width: ${p.stats.passAcc*100}%"></div></div>
        
        <div class="detail-row" style="margin-top:10px">Kick Pow: ${p.stats.kickPow.toFixed(0)}</div>
        <div class="stat-bar-container"><div class="stat-bar" style="width: ${(p.stats.kickPow/35)*100}%"></div></div>
        
        <div class="detail-row" style="margin-top:10px">Def Style: ${p.stats.defStyle}</div>
    `;
}

function attemptSwap() {
    if(selectedBenchIndex !== null && selectedPitchIndex !== null) {
        let team = league[userTeamIndex];
        let temp = team.roster[selectedPitchIndex];
        team.roster[selectedPitchIndex] = team.roster[selectedBenchIndex];
        team.roster[selectedBenchIndex] = temp;
        
        selectedBenchIndex = null;
        selectedPitchIndex = null;
    }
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
            <div class="player-stat-row"><span>Passes: ${p.matchStats.passes}</span> <span>Shots: ${p.matchStats.shots}</span></div>
            <div class="player-stat-row"><span>Tackles: ${p.matchStats.tackles}</span> <span>Lost: ${p.matchStats.lostBalls}</span></div>
        </div>
    `;
}

function updateUI() {
    uiUpdateTimer++;
    if (uiUpdateTimer % 30 !== 0) return; 

    if (league.length === 0) return; 

    let tLeft = league[userTeamIndex];
    let leftHTML = `
        <div class="flex-header" style="color:${tLeft.color}">
            <img src="${tLeft.logo}" class="club-logo" width="30" height="30">
            <h2 style="margin:0;">${tLeft.name}</h2>
        </div>`;
    for(let p of teamLeft) leftHTML += generatePlayerStatHTML(p);
    document.getElementById('left-stats').innerHTML = leftHTML;

    let tRight = league[currentOpponentIndex];
    let rightHTML = `
        <div class="flex-header" style="color:${tRight.color}">
            <img src="${tRight.logo}" class="club-logo" width="30" height="30">
            <h2 style="margin:0;">${tRight.name}</h2>
        </div>`;
    for(let p of teamRight) rightHTML += generatePlayerStatHTML(p);
    document.getElementById('right-stats').innerHTML = rightHTML;
}


// --- 6. MATCH ENGINE BOOTSTRAP ---

btnPlayMatch.addEventListener('click', () => {
    screenManage.classList.remove('active');
    screenMatch.classList.add('active');
    initMatch();
});

function initMatch() {
    let uTeam = league[userTeamIndex];
    let aiTeam = league[currentOpponentIndex];

    teamLeft = []; teamRight = [];
    teamLeftOutfield = []; teamRightOutfield = [];
    
    let lgkData = uTeam.roster[0];
    let lgk = new Player(40, height/2, uTeam.color, true, lgkData.number, lgkData.name, lgkData.stats, lgkData.phaseValue);
    teamLeft.push(lgk);
    
    for(let i=1; i<6; i++) { 
        let data = uTeam.roster[i];
        if (data) {
            let p = new Player(width/4, height * (i*0.16), uTeam.color, false, data.number, data.name, data.stats, data.phaseValue);
            teamLeftOutfield.push(p);
            teamLeft.push(p);
        }
    }

    let rgkData = aiTeam.roster[0];
    let rgk = new Player(width-40, height/2, aiTeam.color, true, rgkData.number, rgkData.name, rgkData.stats, rgkData.phaseValue);
    teamRight.push(rgk);
    
    for(let i=1; i<6; i++) {
        let data = aiTeam.roster[i];
        if (data) {
            let p = new Player((width/4)*3, height * (i*0.16), aiTeam.color, false, data.number, data.name, data.stats, data.phaseValue);
            teamRightOutfield.push(p);
            teamRight.push(p);
        }
    }

    allOutfieldPlayers = [...teamLeftOutfield, ...teamRightOutfield];
    allPlayers = [...teamLeft, ...teamRight];

    teamLeftOutfield.shape = uTeam.shape;
    teamRightOutfield.shape = aiTeam.shape;

    assignRoles(teamLeftOutfield);
    assignRoles(teamRightOutfield);

    scoreLeft = 0; 
    scoreRight = 0;
    matchFrames = 0;
    
    resetField(Math.random() > 0.5 ? teamLeft : teamRight); 
    updateUI(); 

    isMatchActive = true;
    requestAnimationFrame(gameLoop);
}

function endMatch() {
    isMatchActive = false; 
    
    for (let p of allPlayers) {
        let ratingDiff = p.matchStats.rating - 6.0;
        p.phaseValue = Math.max(0, Math.min(100, p.phaseValue + ratingDiff * 5));
        
        let team = teamLeft.includes(p) ? league[userTeamIndex] : league[currentOpponentIndex];
        let rosterObj = team.roster.find(r => r.name === p.name);
        if(rosterObj) rosterObj.phaseValue = p.phaseValue;
    }
    
    let uTeam = league[userTeamIndex];
    let aiTeam = league[currentOpponentIndex];
    
    uTeam.gf += scoreLeft; uTeam.ga += scoreRight;
    aiTeam.gf += scoreRight; aiTeam.ga += scoreLeft;

    if(scoreLeft > scoreRight) { uTeam.pts += 3; uTeam.w++; aiTeam.l++; }
    else if(scoreRight > scoreLeft) { aiTeam.pts += 3; aiTeam.w++; uTeam.l++; }
    else { uTeam.pts++; uTeam.d++; aiTeam.pts++; aiTeam.d++; }

    let others = league.filter(t => t !== uTeam && t !== aiTeam);
    for(let i=0; i<others.length; i+=2) {
        if(i+1 >= others.length) break;
        let t1 = others[i]; let t2 = others[i+1];
        
        let s1 = Math.floor(Math.random() * 4);
        let s2 = Math.floor(Math.random() * 4);
        t1.gf += s1; t1.ga += s2;
        t2.gf += s2; t2.ga += s1;
        
        if(s1 > s2) { t1.pts += 3; t1.w++; t2.l++; }
        else if(s2 > s1) { t2.pts += 3; t2.w++; t1.l++; }
        else { t1.pts++; t1.d++; t2.pts++; t2.d++; }
    }

    matchweek++;
    currentOpponentIndex = (currentOpponentIndex + 1) % league.length;
    if(currentOpponentIndex === userTeamIndex) currentOpponentIndex++; 

    screenMatch.classList.remove('active');
    screenTable.classList.add('active');
    renderTable();
}


// --- 7. MATCH ENGINE LOGIC ---

function drawField() {
    ctx.fillStyle = '#2E8B57';
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
    ctx.lineWidth = 3;
    
    ctx.beginPath(); ctx.moveTo(width / 2, 0); ctx.lineTo(width / 2, height); ctx.stroke();
    ctx.beginPath(); ctx.arc(width / 2, height / 2, 80, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(width / 2, height / 2, 4, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.4)'; ctx.fill(); ctx.closePath();

    ctx.strokeRect(0, height / 2 - 150, 150, 300);
    ctx.strokeRect(width - 150, height / 2 - 150, 150, 300);

    ctx.fillStyle = 'rgba(200, 200, 200, 0.5)';
    ctx.fillRect(0, goalY - goalHalfWidth, 20, goalHalfWidth * 2);
    ctx.fillRect(width - 20, goalY - goalHalfWidth, 20, goalHalfWidth * 2);
    
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.font = 'bold 36px Arial';
    ctx.fillText(`${scoreLeft} - ${scoreRight}`, width / 2 - 40, 50);
}

function applySoftPlayerCollisions() {
    for (let i = 0; i < allPlayers.length; i++) {
        for (let j = i + 1; j < allPlayers.length; j++) {
            let p1 = allPlayers[i]; let p2 = allPlayers[j];
            
            if (owner && owner.iFrames > 0 && (p1 === owner || p2 === owner)) continue;

            let dist = Vector.dist(p1.pos, p2.pos);
            let minDist = p1.radius + p2.radius + 12; 

            if (dist < minDist && dist > 0) {
                let repelStrength = (minDist - dist) * 0.08; 
                let repelDir = Vector.sub(p1.pos, p2.pos).normalize().mult(repelStrength);
                p1.applyForce(repelDir);
                p2.applyForce(repelDir.copy().mult(-1));
            }
        }
    }
}

function handleBallPhysicalOverlap(player) {
    let dist = Vector.dist(player.pos, ball.pos);
    let minDist = player.radius + ball.radius;
    
    if (dist < minDist) {
        if (player.isGK && ball.isShot) {
            ball.isShot = false; ball.spin = 0; ball.vel.mult(-0.3);
            player.matchStats.rating = Math.min(10.0, player.matchStats.rating + 0.5); 
            player.triggerUIEvent('rating-up');
            pm.emit(ball.pos.x, ball.pos.y, '#FFFFFF', 5, 3, 10, 20, 'sparks');
        }

        let overlap = minDist - dist;
        if (dist === 0) { player.pos.x += 1; dist = 1; }
        let pushDir = Vector.sub(ball.pos, player.pos).normalize();
        ball.pos.add(pushDir.copy().mult(overlap));
    }
}

function getStickyDiver(teamOutfield, currentDiver) {
    if (!currentDiver || !teamOutfield.includes(currentDiver)) {
        return teamOutfield.reduce((a,b) => Vector.dist(a.pos, ball.pos) < Vector.dist(b.pos, ball.pos) ? a : b);
    }
    let currentDist = Vector.dist(currentDiver.pos, ball.pos);
    let best = currentDiver;
    for (let p of teamOutfield) {
        let d = Vector.dist(p.pos, ball.pos);
        if (d < currentDist - 40) { best = p; currentDist = d; }
    }
    return best;
}

function updateGameLogic() {
    matchFrames++;
    if (matchFrames >= MAX_MATCH_FRAMES) { endMatch(); return; }

    if (contestCooldown > 0) contestCooldown--;
    if (passLockout > 0) passLockout--;
    if (passCooldown > 0) passCooldown--;
    if (shotGracePeriod > 0) shotGracePeriod--;

    let previousOwner = owner;

    if (passLockout === 0) {
        let candidates = [];
        for (let p of allPlayers) {
            if (shotGracePeriod > 0 && !p.isGK) continue;
            if (owner && owner.iFrames > 0 && p !== owner) continue;

            if (Vector.dist(p.pos, ball.pos) <= p.aoc) candidates.push(p);
        }

        if (candidates.length > 0) {
            if (!owner) {
                owner = candidates[Math.floor(Math.random() * candidates.length)];
                contestCooldown = 40;
            } else {
                let opponentsHere = candidates.filter(c => teamLeft.includes(owner) ? teamRight.includes(c) : teamLeft.includes(c));
                if (opponentsHere.length > 0) {
                    if (contestCooldown === 0) {
                        owner = opponentsHere[Math.floor(Math.random() * opponentsHere.length)];
                        contestCooldown = 40;
                        pm.emit(owner.pos.x, owner.pos.y + 10, '#AAAAAA', 2, 2, 8, 15, 'normal');
                    }
                } else if (!candidates.includes(owner)) {
                    owner = candidates[0]; 
                }
            }
        } else {
            if (owner && Vector.dist(owner.pos, ball.pos) > owner.aoc * 1.5) owner = null; 
        }
    }

    // STATS
    if (owner && owner !== previousOwner) {
        if (lastTouch && teamLeft.includes(lastTouch) !== teamLeft.includes(owner)) {
            owner.matchStats.tackles++;
            owner.matchStats.rating = Math.min(10.0, owner.matchStats.rating + 0.3);
            owner.triggerUIEvent('rating-up');
            
            if (!ball.isShot) {
                lastTouch.matchStats.lostBalls++;
                lastTouch.matchStats.rating = Math.max(0.0, lastTouch.matchStats.rating - 0.2);
                lastTouch.triggerUIEvent('rating-down');
            }
        }
        lastTouch = owner;
    }

    if (owner !== previousOwner) {
        passFrustration = 0;
        if (owner) { ball.isShot = false; ball.spin = 0; shotGracePeriod = 0; } 
        else { if (previousOwner) previousOwner.isJuking = false; }
    }

    let closestOpponent = null;
    let closestOppDist = Infinity;
    let executedAction = false;

    // 2. Evaluate Actions
    if (owner && !owner.isGK) {
        let isLeft = teamLeft.includes(owner);
        let myTeamOutfield = isLeft ? teamLeftOutfield : teamRightOutfield;
        let opponentsOutfield = isLeft ? teamRightOutfield : teamLeftOutfield;
        let targetGoal = isLeft ? rightGoalPos : leftGoalPos;
        
        for (let opp of opponentsOutfield) {
            let d = Vector.dist(owner.pos, opp.pos);
            if (d < closestOppDist) { closestOppDist = d; closestOpponent = opp; }
        }

        let directLineToGoal = Vector.sub(targetGoal, owner.pos).normalize();
        let clearRunway = true;
        for (let opp of opponentsOutfield) {
            let toOpp = Vector.sub(opp.pos, owner.pos);
            let proj = toOpp.dot(directLineToGoal);
            if (proj > 0 && proj < 350) { 
                let closestPoint = Vector.add(owner.pos, directLineToGoal.copy().mult(proj));
                if (Vector.dist(opp.pos, closestPoint) < opp.aoc + 30) {
                    clearRunway = false; break;
                }
            }
        }

        let isSelfish = clearRunway && (owner.effStats.confidence * owner.effStats.speed > 2.0);
        let maxShootDist = 300 + (owner.effStats.kickPow * 6) * owner.effStats.confidence; 
        let distToGoal = Vector.dist(owner.pos, targetGoal);
        
        // --- SHOOTING ---
        if (distToGoal < maxShootDist && passCooldown === 0 && owner.isShielding === false) {
            let chosenSpin = (Math.random() * 2 - 1) * 0.5 * owner.effStats.kickAcc; 
            let driftCompensation = new Vector(-directLineToGoal.y, directLineToGoal.x).mult(chosenSpin * distToGoal * 0.15);
            let aimTarget = Vector.sub(targetGoal, driftCompensation);
            aimTarget.y = Math.max(goalY - 200, Math.min(goalY + 200, aimTarget.y)); 
            
            let shootDir = Vector.sub(aimTarget, owner.pos).normalize();
            let laneOpen = true;

            for (let opp of opponentsOutfield) {
                let toOpp = Vector.sub(opp.pos, owner.pos);
                let projection = toOpp.dot(shootDir);
                if (projection > 0 && projection < distToGoal) {
                    let closestPoint = Vector.add(owner.pos, shootDir.copy().mult(projection));
                    if (Vector.dist(opp.pos, closestPoint) < opp.aoc + 15) {
                        laneOpen = false; break;
                    }
                }
            }

            if (laneOpen) {
                let errorAngle = (Math.random() - 0.5) * (1 - owner.effStats.kickAcc) * 0.6; 
                shootDir.rotate(errorAngle);

                ball.spin = chosenSpin;
                ball.isShot = true;

                let shotSpeed = Math.min(owner.effStats.kickPow, (distToGoal * 0.02) + 14);
                ball.vel = shootDir.mult(shotSpeed);
                
                owner.matchStats.shots++;
                owner.matchStats.rating = Math.min(10.0, owner.matchStats.rating + 0.3);
                owner.triggerUIEvent('rating-up');

                pm.emit(owner.pos.x, owner.pos.y, '#FFD700', 8, 4, 15, 30, 'sparks');
                screenShake = 6;

                owner.isJuking = false; owner = null;
                shotGracePeriod = 25; passLockout = 8; passCooldown = 90;
                executedAction = true;
            }
        }

        // --- IMPROVED SMART PASSING LOGIC ---
        if (!executedAction && passCooldown === 0 && (!isSelfish || owner.isShielding)) {
            let availableTeammates = myTeamOutfield.filter(tm => tm !== owner);
            
            // Score teammates: Prefer forward passes over backward ones, while avoiding ridiculously long switches
            availableTeammates.sort((a, b) => {
                let scoreA = Vector.dist(a.pos, targetGoal) + Vector.dist(a.pos, owner.pos) * 0.5;
                let scoreB = Vector.dist(b.pos, targetGoal) + Vector.dist(b.pos, owner.pos) * 0.5;
                return (scoreA - scoreB) + (Math.random() * 100 - 50); // Small random factor so it's not strictly deterministic
            });

            for (let tm of availableTeammates) {
                let passVector = Vector.sub(tm.pos, ball.pos);
                let passDist = passVector.mag();
                let passDir = passVector.copy().normalize();
                let laneOpen = true;

                for (let opp of opponentsOutfield) {
                    let toOpp = Vector.sub(opp.pos, ball.pos);
                    let projection = toOpp.dot(passDir);
                    if (projection > 0 && projection < passDist) {
                        let closestPoint = Vector.add(ball.pos, passDir.copy().mult(projection));
                        // WIDENED SAFE ZONE: Defenders must be > 45 pixels away from the passing line
                        if (Vector.dist(opp.pos, closestPoint) < opp.aoc + 45) {
                            laneOpen = false; break;
                        }
                    }
                }

                if (laneOpen && passDist > 80) { // Reduced min pass dist slightly
                    // REDUCED INACCURACY
                    let errorAngle = (Math.random() - 0.5) * (1 - owner.effStats.passAcc) * 0.2; 
                    passDir.rotate(errorAngle);
                    
                    // INCREASED BASE SPEED to ensure ball doesn't die in transit
                    let requiredSpeed = (passDist * 0.022) + 2.5; 
                    ball.vel = passDir.mult(Math.min(requiredSpeed, owner.effStats.passPow));
                    
                    owner.matchStats.passes++;
                    owner.matchStats.rating = Math.min(10.0, owner.matchStats.rating + 0.1);
                    owner.triggerUIEvent('rating-up');

                    pm.emit(owner.pos.x, owner.pos.y, '#FFFFFF', 4, 2, 8, 20, 'normal');

                    owner.isJuking = false; owner = null;
                    passLockout = 8; passCooldown = 90; 
                    executedAction = true; passFrustration = 0;
                    break;
                }
            }

            if (!executedAction) {
                passFrustration++;
                if (passFrustration > 45 && closestOppDist < 140) { 
                    for (let tm of availableTeammates) {
                        let marker = opponentsOutfield.reduce((a,b) => Vector.dist(tm.pos, a.pos) < Vector.dist(tm.pos, b.pos) ? a : b);
                        let aheadTarget;
                        if (tm.vel.mag() > 1.5) {
                            aheadTarget = Vector.add(tm.pos, tm.vel.copy().normalize().mult(120));
                        } else {
                            let escapeDir = Vector.sub(tm.pos, marker.pos).normalize();
                            if (escapeDir.mag() === 0) escapeDir = new Vector(1, 0); 
                            aheadTarget = Vector.add(tm.pos, escapeDir.mult(140));
                        }

                        aheadTarget.x = Math.max(50, Math.min(width - 50, aheadTarget.x));
                        aheadTarget.y = Math.max(50, Math.min(height - 50, aheadTarget.y));

                        // Safely check if the target is significantly far from the marker
                        if (Vector.dist(tm.pos, aheadTarget) < Vector.dist(marker.pos, aheadTarget) - 30) {
                            let passVector = Vector.sub(aheadTarget, ball.pos);
                            let passDist = passVector.mag();
                            let passDir = passVector.copy().normalize();
                            let laneOpen = true;

                            for (let opp of opponentsOutfield) {
                                let toOpp = Vector.sub(opp.pos, ball.pos);
                                let projection = toOpp.dot(passDir);
                                if (projection > 0 && projection < passDist) {
                                    let closestPoint = Vector.add(ball.pos, passDir.copy().mult(projection));
                                    if (Vector.dist(opp.pos, closestPoint) < opp.aoc + 40) {
                                        laneOpen = false; break;
                                    }
                                }
                            }

                            if (laneOpen && passDist > 80) {
                                let errorAngle = (Math.random() - 0.5) * (1 - owner.effStats.passAcc) * 0.2; 
                                passDir.rotate(errorAngle);

                                let requiredSpeed = (passDist * 0.022) + 2.5; 
                                ball.vel = passDir.mult(Math.min(requiredSpeed, owner.effStats.passPow));
                                
                                owner.matchStats.passes++;
                                owner.matchStats.rating = Math.min(10.0, owner.matchStats.rating + 0.1);
                                owner.triggerUIEvent('rating-up');
                                
                                pm.emit(owner.pos.x, owner.pos.y, '#FFFFFF', 4, 2, 8, 20, 'normal');

                                owner.isJuking = false; owner = null;
                                passLockout = 8; passCooldown = 90; 
                                executedAction = true; passFrustration = 0;
                                break;
                            }
                        }
                    }
                }
            }
        }
    }

    teamLeft[0].applyForce(teamLeft[0].defendGoal(ball, leftGoalPos));
    teamLeft[0].lookTarget = ball.pos;
    teamRight[0].applyForce(teamRight[0].defendGoal(ball, rightGoalPos));
    teamRight[0].lookTarget = ball.pos;

    if (owner && !owner.isGK) {
        let isLeft = teamLeft.includes(owner);
        let myTeamOutfield = isLeft ? teamLeftOutfield : teamRightOutfield;
        let opponentsOutfield = isLeft ? teamRightOutfield : teamLeftOutfield;
        let targetGoal = isLeft ? rightGoalPos : leftGoalPos;
        let attackDir = isLeft ? 1 : -1;

        let isDragging = closestOppDist < 90 || owner.vel.mag() < 1.0;

        if (isDragging) {
            let sweetSpotDist = owner.radius + ball.radius + 2;
            let sweetSpot = owner.pos.copy().add(owner.lookDir.copy().mult(sweetSpotDist));
            let correction = Vector.sub(sweetSpot, ball.pos);
            ball.vel.mult(0.5); ball.vel.add(correction.mult(0.4)); ball.vel.add(owner.vel.copy().mult(0.8)); 
        } else {
            let sweetSpotDist = owner.radius + ball.radius + (owner.aoc / 3);
            let sweetSpot = owner.pos.copy().add(owner.lookDir.copy().mult(sweetSpotDist));
            let correction = Vector.sub(sweetSpot, ball.pos);
            ball.vel.add(correction.mult(0.1)); 
            if (ball.vel.mag() < owner.maxSpeed * 1.2) ball.vel.add(owner.lookDir.copy().mult(0.4));
        }

        let presser = opponentsOutfield.reduce((a,b) => Vector.dist(a.pos, ball.pos) < Vector.dist(b.pos, ball.pos) ? a : b);
        let markers = opponentsOutfield.filter(p => p !== presser);
        let markAssignments = new Map();
        
        let availableAttackers = myTeamOutfield.filter(p => p !== owner);
        
        availableAttackers.sort((a, b) => Vector.dist(a.pos, targetGoal) - Vector.dist(b.pos, targetGoal));
        markers.sort((a, b) => Vector.dist(a.pos, targetGoal) - Vector.dist(b.pos, targetGoal));

        for (let i = 0; i < markers.length; i++) {
            if (i < availableAttackers.length) markAssignments.set(markers[i], availableAttackers[i]);
        }

        for (let p of allOutfieldPlayers) {
            if (p === owner) {
                let steer = p.dribble(ball.pos, opponentsOutfield, width, height, targetGoal);
                p.applyForce(steer);
                
                if (!p.isJuking) {
                    p.lookTarget = p.pos.copy().add(steer.copy().normalize().mult(50));
                } else if (closestOpponent) {
                    let awayFromOpp = Vector.sub(p.pos, closestOpponent.pos).normalize().mult(40);
                    let moveIntent = steer.copy().normalize().mult(20);
                    p.lookTarget = p.pos.copy().add(awayFromOpp).add(moveIntent);
                }
            } else if (myTeamOutfield.includes(p)) {
                let slotIdx = myTeamOutfield.indexOf(p);
                p.formationSlot = myTeamOutfield.shape[slotIdx];
                let dummyOwner = owner.lookDir ? owner : { pos: owner.pos, lookDir: new Vector(attackDir, 0) };
                let steer = p.getOpen(dummyOwner, opponentsOutfield, width, height, targetGoal, attackDir, p.formationSlot);
                p.applyForce(steer);
                p.lookTarget = ball.pos;
            } else {
                let defendedGoal = teamLeft.includes(p) ? leftGoalPos : rightGoalPos;
                if (p === presser) {
                    p.applyForce(p.press(ball, owner, defendedGoal));
                    p.lookTarget = ball.pos;
                } else {
                    let target = markAssignments.get(p);
                    if (target) {
                        let targetDangerDist = Vector.dist(target.pos, defendedGoal);
                        let ballDistToMyGoal = Vector.dist(ball.pos, defendedGoal);
                        
                        if (targetDangerDist > ballDistToMyGoal + 100 || targetDangerDist > width * 0.6) {
                            p.applyForce(p.trackBack(defendedGoal, ball, width, height));
                            p.lookTarget = ball.pos;
                        } else {
                            p.applyForce(p.mark(target, ball, defendedGoal, width, height));
                            p.lookTarget = target.pos;
                        }
                    } else {
                        p.applyForce(p.trackBack(defendedGoal, ball, width, height));
                        p.lookTarget = ball.pos;
                    }
                }
            }
        }
    } else {
        leftDiver = getStickyDiver(teamLeftOutfield, leftDiver);
        rightDiver = getStickyDiver(teamRightOutfield, rightDiver);

        for (let p of allOutfieldPlayers) {
            p.isJuking = false; 
            p.isShielding = false;
            if (p === leftDiver || p === rightDiver) {
                let steer = p.pursue(ball, width, height);
                p.applyForce(steer);
                p.lookTarget = ball.pos;
            } else {
                let opps = teamLeftOutfield.includes(p) ? teamRightOutfield : teamLeftOutfield;
                let targetGoal = teamLeft.includes(p) ? rightGoalPos : leftGoalPos;
                let attackDir = teamLeft.includes(p) ? 1 : -1;
                
                let myTeamOutfield = teamLeft.includes(p) ? teamLeftOutfield : teamRightOutfield;
                let slotIdx = myTeamOutfield.indexOf(p);
                p.formationSlot = myTeamOutfield.shape[slotIdx];

                let dummy = { pos: ball.pos, lookDir: new Vector(attackDir, 0) };
                let steer = p.getOpen(dummy, opps, width, height, targetGoal, attackDir, p.formationSlot);
                p.applyForce(steer);
                p.lookTarget = ball.pos;
            }
        }
        
        if (owner && owner.isGK) {
            ball.vel = new Vector(teamLeft.includes(owner) ? 1 : -1, (Math.random()-0.5) * 0.5).normalize().mult(20);
            owner.isJuking = false; owner = null; passLockout = 20;
        }
    }

    for (let p of allPlayers) {
        if (p.vel.mag() > 2.5 && Math.random() > 0.7) {
            pm.emit(p.pos.x - p.lookDir.x * 12, p.pos.y - p.lookDir.y * 12, 'rgba(0,0,0,0.25)', 0.5, 3, 1, 15, 'dust');
        }
        if (p.stunTimer > 0 && Math.random() > 0.6) {
            pm.emit(p.pos.x, p.pos.y - 15, '#FFD700', 1.5, 2, 1, 20, 'stars');
        }
    }

    // 4. Goal Detection
    if (ball.pos.x < 10 && Math.abs(ball.pos.y - height / 2) < goalHalfWidth) {
        scoreRight++;
        if (lastTouch && teamRight.includes(lastTouch)) {
            lastTouch.matchStats.rating = Math.min(10.0, lastTouch.matchStats.rating + 1.5); 
            lastTouch.triggerUIEvent('goal-event');
        }
        pm.emit(ball.pos.x, ball.pos.y, league[currentOpponentIndex].color, 10, 5, 80, 60, 'firework');
        screenShake = 15;
        resetField(teamLeft); 
        return; 
    } else if (ball.pos.x > width - 10 && Math.abs(ball.pos.y - height / 2) < goalHalfWidth) {
        scoreLeft++;
        if (lastTouch && teamLeft.includes(lastTouch)) {
            lastTouch.matchStats.rating = Math.min(10.0, lastTouch.matchStats.rating + 1.5);
            lastTouch.triggerUIEvent('goal-event');
        }
        pm.emit(ball.pos.x, ball.pos.y, league[userTeamIndex].color, 10, 5, 80, 60, 'firework');
        screenShake = 15;
        resetField(teamRight); 
        return;
    }

    applySoftPlayerCollisions();
    for (let p of allPlayers) {
        handleBallPhysicalOverlap(p);
        p.update(width, height);
    }
    ball.update(width, height);
    updateUI();
}

function drawAoCRings() {
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
    for (let p of allOutfieldPlayers) {
        if (!p.effStats) continue; 
        ctx.beginPath();
        ctx.arc(p.pos.x, p.pos.y, p.effStats.aoc, 0, Math.PI * 2);
        ctx.stroke();
    }
}

function gameLoop() {
    if (!isMatchActive) return; 

    updateGameLogic();
    if (!isMatchActive) return; 

    ctx.save();
    if (screenShake > 0) {
        let dx = (Math.random() - 0.5) * screenShake;
        let dy = (Math.random() - 0.5) * screenShake;
        ctx.translate(dx, dy);
        screenShake *= 0.9;
        if (screenShake < 0.5) screenShake = 0;
    }

    ctx.clearRect(0, 0, width, height);
    drawField();
    drawAoCRings();
    
    ball.draw(ctx);
    for (let p of allPlayers) p.draw(ctx);

    pm.updateAndDraw(ctx);

    let timeRemaining = Math.max(0, Math.ceil((MAX_MATCH_FRAMES - matchFrames) / 60));
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.font = '20px Arial';
    ctx.fillText(timeRemaining + "s", width / 2 - 15, 80);

    ctx.restore();

    if (isMatchActive) {
        gameLoopId = requestAnimationFrame(gameLoop);
    }
}