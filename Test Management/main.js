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
    [{angle: -Math.PI/3, dist: 200}, {angle: Math.PI/3, dist: 200}, {angle: 0, dist: 150}], 
    [{angle: -Math.PI/6, dist: 250}, {angle: Math.PI/6, dist: 250}, {angle: Math.PI, dist: 150}], 
    [{angle: -Math.PI/2, dist: 180}, {angle: Math.PI/2, dist: 180}, {angle: 0, dist: 200}], 
    [{angle: 0, dist: 220}, {angle: Math.PI, dist: 150}, {angle: Math.PI/4, dist: 150}], 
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

function randomName() {
    return FIRST_NAMES[Math.floor(Math.random()*FIRST_NAMES.length)] + " " + LAST_NAMES[Math.floor(Math.random()*LAST_NAMES.length)];
}

function generateRoster() {
    let roster = [];
    for(let i=0; i<8; i++) {
        let stats = {
            speed: 3.0 + Math.random() * 1.2,      
            aoc: 30 + Math.random() * 15,          
            passAcc: 0.5 + Math.random() * 0.5,    
            passPow: 18 + Math.random() * 10,      
            kickAcc: 0.4 + Math.random() * 0.6,    
            kickPow: 22 + Math.random() * 12,
            confidence: 0.2 + Math.random() * 0.8,
            // Updated Reaction Base
            reaction: Math.floor(8 + Math.random() * 12), 
            defStyle: ['Tight', 'Zonal', 'Interceptor'][Math.floor(Math.random() * 3)]
        };
        roster.push({ name: randomName(), number: i+2, stats: stats });
    }
    return roster;
}

function createTeam(name, color, shapeIdx) {
    return {
        name: name, color: color, shape: FORMATIONS[shapeIdx],
        roster: generateRoster(),
        pts: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0
    };
}

function assignRoles(outfieldArray) {
    if (!outfieldArray || outfieldArray.length === 0) return;
    let players = [...outfieldArray];
    
    players.sort((a, b) => b.stats.speed - a.stats.speed);
    if (players.length > 0) { let w1 = players.shift(); w1.role = 'Winger'; w1.wingerSide = -1; }
    if (players.length > 0) { let w2 = players.shift(); w2.role = 'Winger'; w2.wingerSide = 1; }

    players.sort((a, b) => (b.stats.kickAcc + b.stats.kickPow) - (a.stats.kickAcc + a.stats.kickPow));
    if (players.length > 0) { let st = players.shift(); st.role = 'Striker'; }
    if (players.length > 0) { let sp = players.shift(); sp.role = 'Support'; }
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
            <td>${team.name}</td>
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

    for(let i=5; i<8; i++) { 
        let p = team.roster[i];
        let div = document.createElement('div');
        div.className = 'bench-item' + (selectedBenchIndex === i ? ' selected' : '');
        div.innerHTML = `<span>#${p.number} ${p.name}</span> <span class="rating">OVR: ${Math.floor(p.stats.speed + p.stats.passAcc*10)}</span>`;
        
        div.onmouseover = () => showStats(p);
        div.onclick = () => {
            selectedBenchIndex = i;
            attemptSwap();
            renderManageScreen();
        };
        benchDiv.appendChild(div);
    }

    for(let i=0; i<5; i++) {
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
    document.getElementById('player-details').innerHTML = `
        <h3>${p.name} #${p.number}</h3>
        <div class="detail-row">Speed: ${p.stats.speed.toFixed(1)}</div>
        <div class="stat-bar-container"><div class="stat-bar" style="width: ${(p.stats.speed/4.5)*100}%"></div></div>
        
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
    return `
        <div class="player-stat-card" style="border-left: 5px solid ${p.color}">
            <div class="player-stat-header">
                <span>#${p.number} - ${p.name.split(' ')[1] || p.name}</span>
                <span class="rating" style="background-color: ${colorClass}; color: ${r >= 8 || r <= 4 ? '#fff' : '#000'}">${r.toFixed(1)}</span>
            </div>
            <div class="player-stat-row"><span>Role: ${p.role}</span></div>
            <div class="player-stat-row"><span>Passes: ${p.matchStats.passes}</span> <span>Shots: ${p.matchStats.shots}</span></div>
            <div class="player-stat-row"><span>Tackles: ${p.matchStats.tackles}</span> <span>Lost: ${p.matchStats.lostBalls}</span></div>
        </div>
    `;
}

function updateUI() {
    uiUpdateTimer++;
    if (uiUpdateTimer % 30 !== 0) return; 

    if (league.length === 0) return; 

    let leftHTML = `<h2 style="color:${league[userTeamIndex].color}">${league[userTeamIndex].name}</h2>`;
    for(let p of teamLeft) leftHTML += generatePlayerStatHTML(p);
    document.getElementById('left-stats').innerHTML = leftHTML;

    let rightHTML = `<h2 style="color:${league[currentOpponentIndex].color}">${league[currentOpponentIndex].name}</h2>`;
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
    let lgk = new Player(40, height/2, uTeam.color, true, lgkData.number, lgkData.name, lgkData.stats);
    teamLeft.push(lgk);
    
    for(let i=1; i<5; i++) { 
        let data = uTeam.roster[i];
        if (data) {
            let p = new Player(width/4, height * (i*0.2), uTeam.color, false, data.number, data.name, data.stats);
            teamLeftOutfield.push(p);
            teamLeft.push(p);
        }
    }

    let rgkData = aiTeam.roster[0];
    let rgk = new Player(width-40, height/2, aiTeam.color, true, rgkData.number, rgkData.name, rgkData.stats);
    teamRight.push(rgk);
    
    for(let i=1; i<5; i++) {
        let data = aiTeam.roster[i];
        if (data) {
            let p = new Player((width/4)*3, height * (i*0.2), aiTeam.color, false, data.number, data.name, data.stats);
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

    // 1. Resolve Possession
    if (passLockout === 0) {
        let candidates = [];
        for (let p of allPlayers) {
            if (shotGracePeriod > 0 && !p.isGK) continue;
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
            if (!ball.isShot) {
                lastTouch.matchStats.lostBalls++;
                lastTouch.matchStats.rating = Math.max(0.0, lastTouch.matchStats.rating - 0.2);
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

        let isSelfish = clearRunway && (owner.stats.confidence * owner.stats.speed > 2.0);
        let maxShootDist = 300 + (owner.stats.kickPow * 6) * owner.stats.confidence; 
        let distToGoal = Vector.dist(owner.pos, targetGoal);
        
        // --- SHOOTING ---
        if (distToGoal < maxShootDist && passCooldown === 0) {
            let chosenSpin = (Math.random() * 2 - 1) * 0.5 * owner.stats.kickAcc; 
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
                let errorAngle = (Math.random() - 0.5) * (1 - owner.stats.kickAcc) * 0.6; 
                shootDir.rotate(errorAngle);

                ball.spin = chosenSpin;
                ball.isShot = true;

                let shotSpeed = Math.min(owner.stats.kickPow, (distToGoal * 0.05) + 14);
                ball.vel = shootDir.mult(shotSpeed);
                
                owner.matchStats.shots++;
                owner.matchStats.rating = Math.min(10.0, owner.matchStats.rating + 0.3);

                pm.emit(owner.pos.x, owner.pos.y, '#FFD700', 8, 4, 15, 30, 'sparks');
                screenShake = 6;

                owner.isJuking = false; owner = null;
                shotGracePeriod = 25; passLockout = 25; passCooldown = 90;
                executedAction = true;
            }
        }

        // --- PASSING LOGIC ---
        if (!executedAction && passCooldown === 0 && !isSelfish) {
            let availableTeammates = myTeamOutfield.filter(tm => tm !== owner);
            availableTeammates.sort(() => Math.random() - 0.5); 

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
                        if (Vector.dist(opp.pos, closestPoint) < opp.aoc + 20) {
                            laneOpen = false; break;
                        }
                    }
                }

                if (laneOpen && passDist > 100 && closestOppDist < 120) {
                    let errorAngle = (Math.random() - 0.5) * (1 - owner.stats.passAcc) * 0.4; 
                    passDir.rotate(errorAngle);
                    
                    let requiredSpeed = (passDist * 0.045) + 1;
                    ball.vel = passDir.mult(Math.min(requiredSpeed, owner.stats.passPow));
                    
                    owner.matchStats.passes++;
                    owner.matchStats.rating = Math.min(10.0, owner.matchStats.rating + 0.1);
                    pm.emit(owner.pos.x, owner.pos.y, '#FFFFFF', 4, 2, 8, 20, 'normal');

                    owner.isJuking = false; owner = null;
                    passLockout = 20; passCooldown = 90; 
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

                        if (Vector.dist(tm.pos, aheadTarget) < Vector.dist(marker.pos, aheadTarget) - 15) {
                            let passVector = Vector.sub(aheadTarget, ball.pos);
                            let passDist = passVector.mag();
                            let passDir = passVector.copy().normalize();
                            let laneOpen = true;

                            for (let opp of opponentsOutfield) {
                                let toOpp = Vector.sub(opp.pos, ball.pos);
                                let projection = toOpp.dot(passDir);
                                if (projection > 0 && projection < passDist) {
                                    let closestPoint = Vector.add(ball.pos, passDir.copy().mult(projection));
                                    if (Vector.dist(opp.pos, closestPoint) < opp.aoc + 15) {
                                        laneOpen = false; break;
                                    }
                                }
                            }

                            if (laneOpen && passDist > 80) {
                                let errorAngle = (Math.random() - 0.5) * (1 - owner.stats.passAcc) * 0.4; 
                                passDir.rotate(errorAngle);

                                let requiredSpeed = (passDist * 0.045) + 1.5; 
                                ball.vel = passDir.mult(Math.min(requiredSpeed, owner.stats.passPow));
                                
                                owner.matchStats.passes++;
                                owner.matchStats.rating = Math.min(10.0, owner.matchStats.rating + 0.1);
                                pm.emit(owner.pos.x, owner.pos.y, '#FFFFFF', 4, 2, 8, 20, 'normal');

                                owner.isJuking = false; owner = null;
                                passLockout = 20; passCooldown = 90; 
                                executedAction = true; passFrustration = 0;
                                break;
                            }
                        }
                    }
                }
            }
        }
    }

    // 3. TACTICAL PHASE DISTRIBUTION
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
            ball.vel.mult(0.5); ball.vel.add(correction.mult(0.3)); ball.vel.add(owner.vel.copy().mult(0.6)); 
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
            if (i < availableAttackers.length) {
                markAssignments.set(markers[i], availableAttackers[i]);
            }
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
                let steer = p.getOpen(owner, opponentsOutfield, width, height, targetGoal, attackDir);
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
            if (p === leftDiver || p === rightDiver) {
                let steer = p.pursue(ball, width, height);
                p.applyForce(steer);
                p.lookTarget = ball.pos;
            } else {
                let opps = teamLeftOutfield.includes(p) ? teamRightOutfield : teamLeftOutfield;
                let targetGoal = teamLeft.includes(p) ? rightGoalPos : leftGoalPos;
                let attackDir = teamLeft.includes(p) ? 1 : -1;
                let dummy = ball; 
                let steer = p.getOpen(dummy, opps, width, height, targetGoal, attackDir);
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
        }
        pm.emit(ball.pos.x, ball.pos.y, league[currentOpponentIndex].color, 10, 5, 80, 60, 'firework');
        screenShake = 15;
        resetField(teamLeft); 
        return; 
    } else if (ball.pos.x > width - 10 && Math.abs(ball.pos.y - height / 2) < goalHalfWidth) {
        scoreLeft++;
        if (lastTouch && teamLeft.includes(lastTouch)) {
            lastTouch.matchStats.rating = Math.min(10.0, lastTouch.matchStats.rating + 1.5);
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
        ctx.beginPath();
        ctx.arc(p.pos.x, p.pos.y, p.aoc, 0, Math.PI * 2);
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