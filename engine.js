import { Vector } from './vector.js';
import { Ball } from './ball.js';
import { Player } from './player.js';
import { pm } from './particles.js';
import { ReplayManager } from './replay.js';
import { calculatePlayerOVR } from './teampower.js';

// --- ENGINE DOM & CANVAS ---
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const width = canvas.width;
const height = canvas.height;

// --- TACTICAL FORMATIONS ---
// Extended to 10 tactical shapes (5 outfield players each)
export const FORMATIONS = [
    // 0: V-Shape (Wingers)
    [{angle: -Math.PI/2.5, dist: 350}, {angle: Math.PI/2.5, dist: 350}, {angle: 0, dist: 200}, {angle: -Math.PI/5, dist: 180}, {angle: Math.PI/5, dist: 180}], 
    // 1: Spearhead (Narrow)
    [{angle: -Math.PI/6, dist: 380}, {angle: Math.PI/6, dist: 380}, {angle: Math.PI, dist: 150}, {angle: -Math.PI/3, dist: 250}, {angle: Math.PI/3, dist: 250}], 
    // 2: Flat Wide
    [{angle: -Math.PI/2.2, dist: 380}, {angle: Math.PI/2.2, dist: 380}, {angle: 0, dist: 300}, {angle: -Math.PI/4, dist: 200}, {angle: Math.PI/4, dist: 200}], 
    // 3: Pivot & Target Man
    [{angle: 0, dist: 420}, {angle: Math.PI, dist: 250}, {angle: Math.PI/3.5, dist: 300}, {angle: -Math.PI/3.5, dist: 300}, {angle: 0, dist: 150}], 
    // 4: 1-2-2 (Box / Square)
    [{angle: -Math.PI/6, dist: 350}, {angle: Math.PI/6, dist: 350}, {angle: -Math.PI/4, dist: 180}, {angle: Math.PI/4, dist: 180}, {angle: Math.PI, dist: 120}],
    // 5: 2-1-2 (W-Shape)
    [{angle: -Math.PI/5, dist: 400}, {angle: Math.PI/5, dist: 400}, {angle: 0, dist: 250}, {angle: -Math.PI/3, dist: 150}, {angle: Math.PI/3, dist: 150}],
    // 6: 2-2-1 (M-Shape)
    [{angle: 0, dist: 400}, {angle: -Math.PI/4, dist: 250}, {angle: Math.PI/4, dist: 250}, {angle: -Math.PI/2.5, dist: 150}, {angle: Math.PI/2.5, dist: 150}],
    // 7: 1-3-1 (Diamond)
    [{angle: 0, dist: 420}, {angle: -Math.PI/2.5, dist: 250}, {angle: Math.PI/2.5, dist: 250}, {angle: 0, dist: 250}, {angle: Math.PI, dist: 150}],
    // 8: 3-1-1 (Pyramid)
    [{angle: 0, dist: 450}, {angle: 0, dist: 280}, {angle: -Math.PI/3, dist: 160}, {angle: 0, dist: 140}, {angle: Math.PI/3, dist: 160}],
    // 9: 3-2 (Flat Back / Park the Bus)
    [{angle: -Math.PI/6, dist: 380}, {angle: Math.PI/6, dist: 380}, {angle: -Math.PI/2.5, dist: 150}, {angle: 0, dist: 150}, {angle: Math.PI/2.5, dist: 150}]
];

// --- MATCH STATE ---
const ball = new Ball(width / 2, height / 2);
const goalY = height / 2;
const goalHalfWidth = 110;
const leftGoalPos = new Vector(0, goalY);
const rightGoalPos = new Vector(width, goalY);
const rm = new ReplayManager();

const CROSSBAR_HEIGHT = 45; 

let teamLeft = [];
let teamRight = [];
let teamLeftOutfield = [];
let teamRightOutfield = [];
let allPlayers = [];
let allOutfieldPlayers = [];
let allParticipatedPlayers = []; // Tracks starters + anyone subbed in during the match

let userTeamRef = null;
let aiTeamRef = null;
let callbacksRef = null;

let isMatchActive = false;
let matchPhase = 'PLAYING'; 
let phaseTimer = 0;

let currentHalf = 1;
let pendingSubs = [];
let subTimer = 0;
let aiSubsRemaining = 3;
let lastPossessionTeam = null;

let goalEndlagTimer = 0;
let pendingKickoffTeam = null;
let camera = { x: width / 2, y: height / 2, zoom: 1.0 };
let replayPauseTimer = 0;

let matchFrames = 0;
const MAX_MATCH_FRAMES = 3600; 
let scoreLeft = 0;
let scoreRight = 0;
let owner = null; 
let lastTouch = null;
let lastPasser = null;     
let lastShooter = null; 
let decisionTimer = 0;       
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

let goalOverlayTimer = 0;

// --- UTILITY & GENERATOR FUNCTIONS ---

function predictedPassTarget(from, target, passSpeed) {
    let predictedPos = target.pos.copy();
    for (let i = 0; i < 3; i++) {
        let travelDist = Vector.dist(from.pos, predictedPos);
        let timeToTarget = travelDist / passSpeed;
        predictedPos = Vector.add(target.pos, target.vel.copy().mult(timeToTarget));
    }
    return predictedPos;
}

function isPassObstructed(from, predictedTarget, opponents, passSpeed, passType = 'ground') {
    let passVec = Vector.sub(predictedTarget, from.pos);
    let passLen = passVec.mag();
    if (passLen === 0) return false;
    
    let passDir = passVec.copy().normalize();
    let timeToTarget = passLen / passSpeed;
    
    let vz = 0;
    if (passType === 'lob') vz = 0.5 * 0.25 * timeToTarget;
    else if (passType === 'cross') vz = (0.5 * 0.25 * timeToTarget) + 2.0;

    for (let opp of opponents) {
        if (opp.stunTimer > 0) continue;
        let predictedOppPos = Vector.add(opp.pos, opp.vel.copy().mult(timeToTarget * 0.75));
        let toOpp = Vector.sub(predictedOppPos, from.pos);
        let proj = toOpp.dot(passDir);
        
        if (proj > 0 && proj < passLen) {
            let distToLine = Math.abs(toOpp.x * passDir.y - toOpp.y * passDir.x);
            
            let tAtOpp = proj / passSpeed;
            let ballZAtOpp = (vz * tAtOpp) - (0.5 * 0.25 * tAtOpp * tAtOpp);

            if (distToLine < opp.radius + 22 && ballZAtOpp <= opp.reach) {
                return true; 
            }
        }
    }
    return false;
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
    ball.iFrames = 0;
    ball.z = 0;
    ball.vz = 0;
    
    owner = null; lastTouch = null; lastPasser = null; lastShooter = null;
    shotGracePeriod = 0; passLockout = 60; goalEndlagTimer = 0; passCooldown = 0;
    
    camera.zoom = 1.0; camera.x = width / 2; camera.y = height / 2;

    for (let p of allPlayers) {
        p.vel.mult(0); p.acc.mult(0); p.isJuking = false; p.isShielding = false;
        p.stunTimer = 0; p.burstTimer = 0; p.isKickingOff = false;
        p.duelAttempts = Math.floor(2 + p.effStats.confidence * 4);
        p.lookDir = teamLeft.includes(p) ? new Vector(1, 0) : new Vector(-1, 0);

        if (p.isGK) {
            p.pos = new Vector(teamLeft.includes(p) ? 40 : width - 40, height / 2);
            p.startPos = p.pos.copy();
        } else {
            let myTeam = teamLeft.includes(p) ? teamLeftOutfield : teamRightOutfield;
            let slot = myTeam.shape[myTeam.indexOf(p)];
            
            let baseAngle = teamLeft.includes(p) ? Math.PI : 0;
            let slotAngle = baseAngle + slot.angle;
            
            let offsetX = Math.cos(slotAngle) * slot.dist * 0.6;
            let offsetY = Math.sin(slotAngle) * slot.dist * 1.3;
            
            let safeX = (width / 2) + offsetX;
            if (teamLeft.includes(p)) safeX = Math.min(width/2 - 50, safeX);
            else safeX = Math.max(width/2 + 50, safeX);
            
            let safeY = Math.max(50, Math.min(height - 50, (height / 2) + offsetY));

            p.pos = new Vector(safeX, safeY);
            p.startPos = p.pos.copy();
        }
    }

    if (kickoffTeam) {
        let kickoffPlayer = kickoffTeam === teamLeft ? teamLeftOutfield[teamLeftOutfield.length - 1] : teamRightOutfield[teamRightOutfield.length - 1];
        let supportPlayer = kickoffTeam === teamLeft ? teamLeftOutfield[teamLeftOutfield.length - 2] : teamRightOutfield[teamRightOutfield.length - 2];
        
        kickoffPlayer.pos = new Vector(width / 2, height / 2);
        supportPlayer.pos = new Vector(width / 2 + (kickoffTeam === teamLeft ? -40 : 40), height / 2);

        owner = kickoffPlayer; owner.isKickingOff = true; 
        passLockout = 45; contestCooldown = 45; 
    }
}

function getStickyDiver(teamOutfield, currentDiver) {
    if (!currentDiver || !teamOutfield.includes(currentDiver)) return teamOutfield.reduce((a,b) => Vector.dist(a.pos, ball.pos) < Vector.dist(b.pos, ball.pos) ? a : b);
    let currentDist = Vector.dist(currentDiver.pos, ball.pos);
    let best = currentDiver;
    for (let p of teamOutfield) {
        let d = Vector.dist(p.pos, ball.pos);
        if (d < currentDist - 40) { best = p; currentDist = d; }
    }
    return best;
}

function attemptTackleInjury(player) {
    if (player.injuryTimer > 0) return; 
    
    let risk = 0.005 + ((100 - player.condition) / 100) * 0.045;
    if (Math.random() < risk) {
        player.injuryTimer = Math.floor(Math.random() * 3) + 2; 
        player.updateEffectiveStats(); 
        pm.emit(player.pos.x, player.pos.y, '#ff3d3d', 6, 4, 20, 40, 'sparks');
    }
}

function evaluateAISubs() {
    if (aiSubsRemaining <= 0 || matchPhase !== 'PLAYING' || pendingSubs.length > 0) return;
    
    let needsSub = -1;
    let worstScore = 999;
    
    for (let i = 1; i < 6; i++) {
        let p = teamRightOutfield[i - 1]; 
        if (p.injuryTimer > 0) {
            needsSub = i;
            break;
        }
        if (p.stamina < 30) {
            let score = p.stamina;
            if (score < worstScore) {
                worstScore = score;
                needsSub = i;
            }
        }
    }
    
    if (needsSub !== -1) {
        let bestBench = -1;
        let bestBenchScore = -1;
        for (let j = 6; j < aiTeamRef.roster.length; j++) {
            let bp = aiTeamRef.roster[j];
            if (bp.injuryTimer === 0) {
                let score = calculatePlayerOVR(bp.stats) * (bp.condition/100);
                if (score > bestBenchScore) {
                    bestBenchScore = score;
                    bestBench = j;
                }
            }
        }
        
        if (bestBench !== -1) {
            queueSubstitution(false, needsSub, aiTeamRef.roster[bestBench], bestBench);
            triggerSubWipe();
            aiSubsRemaining--;
        }
    }
}

// --- OVERLAY & VISUAL FUNCTIONS ---

function showGoalOverlay(scorerName, color) {
    let overlay = document.getElementById('goal-overlay');
    let banner = overlay.querySelector('.goal-banner');
    let scorer = document.getElementById('goal-scorer-name');
    banner.style.color = color || '#ffd700';
    banner.style.textShadow = `0 0 40px ${color || '#ffd700'}, 0 4px 0 rgba(0,0,0,0.8)`;
    scorer.textContent = scorerName ? scorerName.toUpperCase() : '';
    overlay.classList.add('active');
    goalOverlayTimer = 150;
}

function updateGoalOverlay() {
    if (goalOverlayTimer > 0) {
        goalOverlayTimer--;
        if (goalOverlayTimer === 0) document.getElementById('goal-overlay').classList.remove('active');
    }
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
                p1.applyForce(repelDir); p2.applyForce(repelDir.copy().mult(-1));
            }
        }
    }
}

function handleBallPhysicalOverlap(player) {
    if (ball.z > player.reach) return;

    let dist = Vector.dist(player.pos, ball.pos);
    let reach = player.isGK ? 20 : 0;
    let minDist = player.radius + ball.radius + reach;
    
    if (dist < minDist) {
        if (player.isGK && ball.isShot) {
            
            rm.invalidateLastShot();
            
            let saveRoll = (player.effStats.reaction * 0.6 + player.effStats.dribble * 0.4) * Math.random();
            let shotPower = ball.vel.mag();
            
            if (saveRoll > shotPower * 0.18) { 
                ball.isShot = false; ball.spin = 0; ball.vel.mult(0); ball.iFrames = 0; ball.vz = 0;
                owner = player; passLockout = 30; contestCooldown = 60;
                pm.emit(ball.pos.x, ball.pos.y, '#2ECC40', 4, 3, 15, 20, 'stars');
            } else {
                ball.isShot = false; ball.spin = (Math.random() - 0.5); ball.iFrames = 0; ball.vz *= 0.5;
                ball.vel.mult(-0.4).rotate((Math.random() - 0.5) * 1.5);
                player.reboundDebuff = 60; 
                pm.emit(ball.pos.x, ball.pos.y, '#FFFFFF', 5, 3, 10, 20, 'sparks');
            }
            player.matchStats.rating = Math.min(10.0, player.matchStats.rating + 0.5); 
            player.triggerUIEvent('rating-up');
        }

        if (shotGracePeriod > 0 && !player.isGK) return;

        let overlap = minDist - dist;
        if (dist === 0) { player.pos.x += 1; dist = 1; }
        let pushDir = Vector.sub(ball.pos, player.pos).normalize();
        ball.pos.add(pushDir.copy().mult(overlap));
    }
}

// --- CORE LOGIC ---

function updateGameLogic() {
    if (matchPhase === 'PLAYING') {
        matchFrames++;
        if (matchFrames % 150 === 0) evaluateAISubs();
    }

    if (contestCooldown > 0) contestCooldown--;
    if (passLockout > 0) passLockout--;
    if (passCooldown > 0) passCooldown--;
    if (shotGracePeriod > 0) shotGracePeriod--;

    let previousOwner = owner;

    if (passLockout === 0 && ball.z < 25) {
        let candidates = [];
        for (let p of allPlayers) {
            if (shotGracePeriod > 0 && !p.isGK) continue; 
            if (p.stunTimer > 0) continue; 
            if (owner && owner.iFrames > 0 && p !== owner) continue;
            if (ball.z > p.reach) continue;

            if (Vector.dist(p.pos, ball.pos) <= p.aoc) candidates.push(p);
        }

        if (candidates.length > 0) {
            if (!owner) {
                owner = candidates[Math.floor(Math.random() * candidates.length)];
                owner.duelAttempts = Math.floor(2 + owner.effStats.confidence * 4); 
                contestCooldown = 20;
            } else {
                let opponentsHere = candidates.filter(c => teamLeft.includes(owner) ? teamRight.includes(c) : teamLeft.includes(c));
                if (opponentsHere.length > 0) {
                    if (contestCooldown === 0) {
                        let challenger = opponentsHere[0];
                        owner.duelAttempts--; challenger.duelAttempts--;

                        let atkRoll = owner.effStats.dribble * (0.5 + Math.random());
                        let defRoll = challenger.effStats.aggression * (0.5 + Math.random());
                        let duelResolved = false;

                        if (owner.duelAttempts <= 0 || defRoll > atkRoll * 1.5) {
                            owner.stunTimer = 60; owner.isJuking = false;
                            challenger.iFrames = 30; challenger.duelAttempts = Math.floor(2 + challenger.effStats.confidence * 4);
                            
                            attemptTackleInjury(owner); attemptTackleInjury(challenger);

                            owner = challenger; duelResolved = true;
                            pm.emit(owner.pos.x, owner.pos.y, '#FF4136', 3, 2, 10, 20, 'sparks');
                        } else if (challenger.duelAttempts <= 0 || atkRoll > defRoll * 1.5) {
                            challenger.stunTimer = 60; 
                            owner.iFrames = 30; owner.duelAttempts = Math.floor(2 + owner.effStats.confidence * 4);
                            
                            attemptTackleInjury(owner); attemptTackleInjury(challenger);

                            duelResolved = true;
                            pm.emit(owner.pos.x, owner.pos.y, '#2ECC40', 3, 2, 10, 20, 'sparks');
                        }

                        if (duelResolved) contestCooldown = 30; 
                        else { contestCooldown = 8; pm.emit(ball.pos.x, ball.pos.y, '#AAAAAA', 1.5, 2, 3, 10, 'normal'); }
                    }
                } else if (!candidates.includes(owner)) {
                    owner = candidates[0]; owner.duelAttempts = Math.floor(2 + owner.effStats.confidence * 4);
                }
            }
        } else {
            if (owner && Vector.dist(owner.pos, ball.pos) > owner.aoc * 1.5) owner = null; 
        }
    }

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
        if (owner) {
            ball.isShot = false; ball.spin = 0; shotGracePeriod = 0; ball.iFrames = 0; ball.vz = 0; ball.z = 0;
            decisionTimer = Math.floor(5 + (1 - owner.effStats.reaction/15) * 10); 
            lastPasser = (previousOwner && teamLeft.includes(previousOwner) === teamLeft.includes(owner)) ? previousOwner : null;
        } else {
            if (previousOwner) previousOwner.isJuking = false;
        }
    }
    if (decisionTimer > 0) decisionTimer--;

    let closestOpponent = null;
    let closestOppDist = Infinity;
    let executedAction = false;

    // --- OFFENSIVE EVALUATION ---
    if (owner && !owner.isGK) {
        let isLeft = teamLeft.includes(owner);
        let myTeamOutfield = isLeft ? teamLeftOutfield : teamRightOutfield;
        let opponentsOutfield = isLeft ? teamRightOutfield : teamLeftOutfield;
        let targetGoal = isLeft ? rightGoalPos : leftGoalPos;
        let attackDir = isLeft ? 1 : -1;
        
        for (let opp of opponentsOutfield) {
            if (opp.stunTimer > 0) continue; 
            let d = Vector.dist(owner.pos, opp.pos);
            if (d < closestOppDist) { closestOppDist = d; closestOpponent = opp; }
        }

        let distToGoal = Vector.dist(owner.pos, targetGoal);
        
        let deepestDefenderDist = opponentsOutfield.reduce((min, opp) => Math.min(min, Vector.dist(opp.pos, targetGoal)), Infinity);
        let isBreakaway = (distToGoal < deepestDefenderDist + 35) && (distToGoal < width * 0.45);

        owner.isSettling = (closestOppDist > 200 && passFrustration < 15 && owner.burstTimer <= 0 && !isBreakaway);

        let maxShootDist = Math.min(220 + (owner.effStats.kickPow * 6) * owner.effStats.confidence, 500); 

        // TACTICAL SHOT OVERRIDE: Check if player is near a drawn "Shoot Here" line
        let forcedShot = false;
        let forcedShotTargetY = goalY;
        if (myTeamOutfield.tactics && myTeamOutfield.tactics.shots) {
            for (let sLine of myTeamOutfield.tactics.shots) {
                let startX = attackDir === 1 ? sLine.start.x * width : (1 - sLine.start.x) * width;
                let startY = sLine.start.y * height;
                if (Vector.dist(owner.pos, new Vector(startX, startY)) < 180) {
                    forcedShot = true;
                    forcedShotTargetY = sLine.end.y * height;
                    break;
                }
            }
        }
        
        if ((distToGoal < maxShootDist * 0.8 || forcedShot) && !owner.isKickingOff && passCooldown === 0) decisionTimer = 0; 

        if (decisionTimer <= 0) {
            
            // SHOOTING
            let isAttackingHalf = (isLeft && owner.pos.x > width * 0.42) || (!isLeft && owner.pos.x < width * 0.58);
            if ((isAttackingHalf && distToGoal < maxShootDist || forcedShot) && !owner.isKickingOff && passCooldown === 0) {
                let oppGK = (isLeft ? teamRight : teamLeft)[0];
                let topLimit = goalY - goalHalfWidth + 15;
                let bottomLimit = goalY + goalHalfWidth - 15;
                let bestAimY = null, bestScore = -Infinity;

                if (forcedShot) {
                    // Force the aim Y to be within the goal bounds based on user's arrow tip
                    bestAimY = Math.max(goalY - goalHalfWidth + 6, Math.min(goalY + goalHalfWidth - 6, forcedShotTargetY));
                } else {
                    for (let testY = topLimit; testY <= bottomLimit; testY += 10) {
                        let testTarget = new Vector(targetGoal.x, testY);
                        let testDir = Vector.sub(testTarget, owner.pos).normalize();
                        let blocked = false;
                        
                        if (distToGoal > 180) { 
                            for (let opp of opponentsOutfield) {
                                if (opp.stunTimer > 0) continue;
                                let toOpp = Vector.sub(opp.pos, owner.pos);
                                let proj = toOpp.dot(testDir);
                                if (proj > 0 && proj < distToGoal) {
                                    let cp = Vector.add(owner.pos, testDir.copy().mult(proj));
                                    if (Vector.dist(opp.pos, cp) < opp.radius + 10) { blocked = true; break; }
                                }
                            }
                        }

                        if (!blocked) {
                            let score = oppGK ? Vector.dist(testTarget, oppGK.pos) : 0;
                            if (score > bestScore) { bestScore = score; bestAimY = testY; }
                        }
                    }
                }

                if (bestAimY !== null) {
                    let errorMargin = (1 - owner.effStats.kickAcc) * 45;
                    let finalAimY = Math.max(goalY - goalHalfWidth + 6, Math.min(goalY + goalHalfWidth - 6, bestAimY + (Math.random() - 0.5) * errorMargin));

                    let shootDir = Vector.sub(new Vector(targetGoal.x, finalAimY), owner.pos).normalize();
                    owner.triggerKick();
                    
                    ball.spin = (Math.random() * 2 - 1) * 0.3 * owner.effStats.kickAcc;
                    ball.isShot = true;
                    
                    let errZ = (1 - owner.effStats.kickAcc) * 6;
                    ball.vz = Math.max(0, (Math.random() * errZ));
                    if (distToGoal > 300) ball.vz += 2; 
                    
                    ball.vel = shootDir.mult(Math.min(owner.effStats.kickPow * 1.3, distToGoal * 0.025 + 15)); 
                    
                    rm.registerShot(owner.pos, shootDir, owner.effStats.kickAcc, ball.vel.mag(), distToGoal);

                    lastShooter = owner; owner.matchStats.shots++;
                    owner.matchStats.rating = Math.min(10.0, owner.matchStats.rating + 0.3);
                    owner.triggerUIEvent('rating-up');
                    pm.emit(owner.pos.x, owner.pos.y, '#FFD700', 8, 4, 15, 30, 'sparks');
                    screenShake = 6; owner.isJuking = false; owner = null;
                    shotGracePeriod = 20; passLockout = 8; passCooldown = 45;
                    executedAction = true;
                }
            }

            // KICKOFF PASS
            if (owner && owner.isKickingOff && passCooldown === 0 && !executedAction) {
                let availableTeammates = myTeamOutfield.filter(tm => tm !== owner);
                let passSpeed = Math.min(owner.effStats.passPow, 21); 
                let bestTm = null, bestScore = -Infinity;
                
                for (let tm of availableTeammates) {
                    let distFromOwner = Vector.dist(owner.pos, tm.pos);
                    if (distFromOwner < 60 || distFromOwner > 750) continue;
                    let score = 900 / (1 + distFromOwner) + 500;
                    if ((attackDir === 1 && tm.pos.x > owner.pos.x + 20) || (attackDir === -1 && tm.pos.x < owner.pos.x - 20)) continue;
                    if (score > bestScore) { bestScore = score; bestTm = tm; }
                }

                if (bestTm) {
                    let predictedPos = predictedPassTarget(owner, bestTm, passSpeed);
                    let passDir = Vector.sub(predictedPos, owner.pos).normalize();
                    owner.triggerKick();
                    ball.vel = passDir.mult(Math.min(Vector.dist(owner.pos, predictedPos) * 0.022 + 4, passSpeed)); 
                    lastPasser = owner; owner.matchStats.passes++;
                    pm.emit(owner.pos.x, owner.pos.y, '#FFFFFF', 4, 2, 8, 20, 'normal');
                    owner.isKickingOff = false; owner = null; passLockout = 8; passCooldown = 30;
                    executedAction = true;
                }
            }

            // ADVANCED PLAYMAKING
            if (owner && !executedAction) {
                let panicMode = (closestOppDist < 80) && (owner.duelAttempts <= 1); 
                let canPass = passCooldown === 0 || (closestOppDist < 65 && passCooldown < 15);
                
                if (isBreakaway) {
                    canPass = false; panicMode = false; passFrustration = 0;
                }

                let inCrossingZone = false;
                if (isLeft && owner.pos.x > width * 0.65) inCrossingZone = true;
                if (!isLeft && owner.pos.x < width * 0.35) inCrossingZone = true;
                if (owner.pos.y > 200 && owner.pos.y < height - 200) inCrossingZone = false;

                if (canPass) {
                    let availableTeammates = myTeamOutfield.filter(tm => tm !== owner);
                    let passSpeed = Math.min(owner.effStats.passPow, 21); 
                    
                    let bestTm = null, bestScore = -Infinity, bestPassType = 'ground';
                    
                    for (let tm of availableTeammates) {
                        let distFromOwner = Vector.dist(owner.pos, tm.pos);
                        if (distFromOwner < 60 || distFromOwner > 750) continue;

                        let predictedPos = predictedPassTarget(owner, tm, passSpeed);
                        
                        let isGroundBlocked = isPassObstructed(owner, predictedPos, opponentsOutfield, passSpeed, 'ground');
                        let isLobBlocked = isPassObstructed(owner, predictedPos, opponentsOutfield, passSpeed, 'lob');
                        let isCrossBlocked = isPassObstructed(owner, predictedPos, opponentsOutfield, passSpeed, 'cross');

                        let score = 900 / (1 + distFromOwner);
                        let type = 'ground';

                        if (isGroundBlocked) {
                            let hasSkillForLob = owner.stamina > 40 && Math.random() < owner.effStats.confidence;
                            if (!isLobBlocked && hasSkillForLob && distFromOwner > 200) {
                                type = 'lob'; score *= 0.8; 
                            } else continue; 
                        }

                        let candDistToGoal = Vector.dist(tm.pos, targetGoal);
                        let ownerDistToGoal = Vector.dist(owner.pos, targetGoal);
                        
                        let forwardBonus = ownerDistToGoal - candDistToGoal;
                        if (forwardBonus > 0) {
                            score += (forwardBonus * 2.5); 
                            if (tm.burstTimer > 0) score *= 1.8; 
                        }

                        if (inCrossingZone) {
                            let inBox = candDistToGoal < 300 && Math.abs(tm.pos.y - height/2) < 250;
                            if (inBox && !isCrossBlocked) {
                                score += 3000; type = 'cross';
                            }
                        }

                        if (tm.role === 'Striker') score *= 1.5;

                        let nearestDefDist = opponentsOutfield.reduce((b, opp) => Math.min(b, Vector.dist(tm.pos, opp.pos)), Infinity);
                        if (nearestDefDist < 60) score -= 800; 
                        else if (nearestDefDist > 150) score *= 1.4; 
                        else if (nearestDefDist > 250) score *= 1.8; 

                        if (tm === lastPasser) score -= 600; 
                        if (tm.stamina < 30) score -= 250; 

                        // TACTIC BRUSH GUIDANCE: Check if pass matches drawn "Pass Lines"
                        if (myTeamOutfield.tactics && myTeamOutfield.tactics.passes) {
                            for (let pline of myTeamOutfield.tactics.passes) {
                                let startX = attackDir === 1 ? pline.start.x * width : (1 - pline.start.x) * width;
                                let startY = pline.start.y * height;
                                let endX = attackDir === 1 ? pline.end.x * width : (1 - pline.end.x) * width;
                                let endY = pline.end.y * height;

                                if (Vector.dist(owner.pos, new Vector(startX, startY)) < 220) {
                                    if (Vector.dist(predictedPos, new Vector(endX, endY)) < 280) {
                                        score += 1500; // Strong passing guidance
                                    }
                                }
                            }
                        }

                        if (score > bestScore) {
                            bestScore = score; bestTm = tm; bestPassType = type;
                        }
                    }

                    if (bestTm && bestScore > 50) {
                        let predictedPos = predictedPassTarget(owner, bestTm, passSpeed);
                        let passDist = Vector.dist(owner.pos, predictedPos);
                        let passDir = Vector.sub(predictedPos, owner.pos).normalize();
                        
                        owner.triggerKick();
                        
                        if (bestPassType === 'lob' || bestPassType === 'cross') {
                            let flightFrames = passDist / passSpeed;
                            if (bestPassType === 'cross') {
                                ball.vz = (0.5 * 0.25 * flightFrames) + 2.0; 
                                ball.iFrames = Math.floor(flightFrames * 0.90);
                                pm.emit(owner.pos.x, owner.pos.y, '#FF851B', 8, 4, 20, 30, 'sparks');
                            } else {
                                ball.vz = 0.5 * 0.25 * flightFrames; 
                                ball.iFrames = Math.floor(flightFrames * 0.65);
                                pm.emit(owner.pos.x, owner.pos.y, '#FFDC00', 6, 3, 15, 25, 'sparks');
                            }
                        } else {
                            if (passDist > 180 && Math.random() < owner.effStats.passAcc) {
                                ball.spin = (Math.random() > 0.5 ? 1 : -1) * owner.effStats.passAcc * 0.6;
                            } else {
                                passDir.rotate((Math.random() - 0.5) * (1 - owner.effStats.passAcc) * 0.25);
                            }
                            pm.emit(owner.pos.x, owner.pos.y, '#FFFFFF', 4, 2, 8, 20, 'normal');
                        }

                        ball.vel = passDir.mult(Math.min(passDist * 0.022 + 4, passSpeed)); 
                        
                        lastPasser = owner; owner.matchStats.passes++;
                        owner.matchStats.rating = Math.min(10.0, owner.matchStats.rating + 0.1);
                        owner.triggerUIEvent('rating-up');
                        owner.isJuking = false; owner = null; passLockout = 8; passCooldown = 30;
                        executedAction = true; passFrustration = 0;
                    } else {
                        passFrustration++;
                        if (passFrustration > 40 && closestOppDist < 100 || panicMode) {
                            let bestPanic = null, bestPanicScore = -Infinity;
                            for (let tm of myTeamOutfield.filter(t => t !== owner)) {
                                let marker = opponentsOutfield.reduce((a, b) => Vector.dist(tm.pos, a.pos) < Vector.dist(tm.pos, b.pos) ? a : b);
                                let runDir = tm.vel.mag() > 1.5 ? tm.vel.copy().normalize() : Vector.sub(tm.pos, marker.pos).normalize();
                                if (runDir.mag() < 0.01) runDir = new Vector(attackDir, 0);
                                let ahead = Vector.add(tm.pos, runDir.mult(120));
                                ahead.x = Math.max(50, Math.min(width - 50, ahead.x)); ahead.y = Math.max(50, Math.min(height - 50, ahead.y));
                                let space = Vector.dist(marker.pos, ahead);
                                if (space > bestPanicScore) { bestPanicScore = space; bestPanic = { tm, ahead }; }
                            }
                            if (bestPanic && bestPanicScore > 50) {
                                let pDir = Vector.sub(bestPanic.ahead, owner.pos).normalize();
                                pDir.rotate((Math.random() - 0.5) * (1 - owner.effStats.passAcc) * 0.22);
                                owner.triggerKick();
                                ball.vel = pDir.mult(Math.min(Vector.dist(owner.pos, bestPanic.ahead) * 0.022 + 4, owner.effStats.passPow)); 
                                lastPasser = owner; owner.matchStats.passes++;
                                pm.emit(owner.pos.x, owner.pos.y, '#FFFFFF', 4, 2, 8, 20, 'normal');
                                owner.isJuking = false; owner = null; passLockout = 8; passCooldown = 30;
                                executedAction = true; passFrustration = 0;
                            }
                        } else {
                            executedAction = false; passCooldown = 5; 
                        }
                    }
                }
            }
        } 
    }

    // --- DEFENSIVE / OFF-BALL AI ---
    teamLeft[0].applyForce(teamLeft[0].defendGoal(ball, leftGoalPos, goalHalfWidth, owner)); teamLeft[0].lookTarget = ball.pos;
    teamRight[0].applyForce(teamRight[0].defendGoal(ball, rightGoalPos, goalHalfWidth, owner)); teamRight[0].lookTarget = ball.pos;

    if (owner && !owner.isGK) {
        let isLeft = teamLeft.includes(owner);
        let myTeamOutfield = isLeft ? teamLeftOutfield : teamRightOutfield;
        let opponentsOutfield = isLeft ? teamRightOutfield : teamLeftOutfield;
        let targetGoal = isLeft ? rightGoalPos : leftGoalPos;
        let defendedGoal = isLeft ? leftGoalPos : rightGoalPos;
        let attackDir = isLeft ? 1 : -1;

        let deepestDefenderDist = opponentsOutfield.reduce((min, opp) => Math.min(min, Vector.dist(opp.pos, targetGoal)), Infinity);
        let isBreakaway = (Vector.dist(owner.pos, targetGoal) < deepestDefenderDist + 35) && (Vector.dist(owner.pos, targetGoal) < width * 0.45);

        let pressureFactor = closestOppDist < 90 ? Math.max(0, (90 - closestOppDist) / 90) : 0;
        let sweetSpotDist = (owner.radius + ball.radius + 4) + (1 - pressureFactor) * ((owner.aoc / 8) - 4);

        let carryDir = owner.lookDir.copy();
        if (closestOppDist < 90 && closestOpponent) {
            let toOpp = Vector.sub(closestOpponent.pos, owner.pos).normalize();
            let cross = carryDir.x * toOpp.y - carryDir.y * toOpp.x;
            carryDir.rotate(cross > 0 ? -0.5 : 0.5); 
        }

        let sweetSpot = owner.pos.copy().add(carryDir.mult(sweetSpotDist));
        ball.vel.mult(0.88);
        ball.vel.add(Vector.sub(sweetSpot, ball.pos).mult(0.06 + pressureFactor * 0.08).limit(2.0));
        ball.vel.add(owner.vel.copy().mult(0.35));

        let presser = opponentsOutfield.reduce((a,b) => Vector.dist(a.pos, ball.pos) < Vector.dist(b.pos, ball.pos) ? a : b);
        let markers = opponentsOutfield.filter(p => p !== presser);
        let markAssignments = new Map();
        
        let availableAttackers = myTeamOutfield.filter(p => p !== owner).sort((a, b) => Vector.dist(a.pos, targetGoal) - Vector.dist(b.pos, targetGoal));
        markers.sort((a, b) => Vector.dist(a.pos, targetGoal) - Vector.dist(b.pos, targetGoal));

        let coverDefender = null;
        if (markers.length > 0 && Vector.dist(owner.pos, defendedGoal) < width * 0.6) {
            coverDefender = markers.reduce((a,b) => Vector.dist(a.pos, ball.pos) < Vector.dist(b.pos, ball.pos) ? a : b);
            markers = markers.filter(p => p !== coverDefender);
        }

        for (let i = 0; i < markers.length; i++) {
            if (i < availableAttackers.length && Vector.dist(availableAttackers[i].pos, defendedGoal) < width * 0.65) {
                markAssignments.set(markers[i], availableAttackers[i]);
            }
        }

        for (let p of allOutfieldPlayers) {
            if (p === owner) {
                let dribbleTarget = targetGoal.copy();
                if (Vector.dist(owner.pos, targetGoal) < 350 && !owner.isKickingOff && !isBreakaway) {
                    dribbleTarget.y = height / 2 + ((owner.pos.y < height / 2) ? -100 : 100);
                }
                
                let steer = p.dribble(ball.pos, myTeamOutfield, opponentsOutfield, width, height, dribbleTarget, isBreakaway);
                p.applyForce(steer);
                
                let moveIntent = steer.copy().normalize().mult(0.7).add(new Vector(attackDir, 0).mult(0.3));
                if (!p.isJuking) p.lookTarget = p.pos.copy().add(moveIntent.mult(50));
                else if (closestOpponent) p.lookTarget = p.pos.copy().add(Vector.sub(p.pos, closestOpponent.pos).normalize().mult(40)).add(moveIntent.mult(20));
            
            } else if (myTeamOutfield.includes(p)) {
                p.formationSlot = myTeamOutfield.shape[myTeamOutfield.indexOf(p)];
                p.applyForce(p.getOpen(ball, owner, myTeamOutfield, opponentsOutfield, width, height, targetGoal, attackDir, p.formationSlot));
                p.lookTarget = ball.pos;
            } else {
                let pDefendedGoal = teamLeft.includes(p) ? leftGoalPos : rightGoalPos;
                let myDefTeamOutfield = teamLeft.includes(p) ? teamLeftOutfield : teamRightOutfield;
                if (p === presser) { p.applyForce(p.press(ball, owner, pDefendedGoal)); p.lookTarget = ball.pos; }
                else if (p === coverDefender) { p.applyForce(p.cover(presser, ball, pDefendedGoal, width, height)); p.lookTarget = ball.pos; }
                else {
                    let target = markAssignments.get(p);
                    if (target) { p.applyForce(p.mark(target, ball, owner, pDefendedGoal, width, height, myDefTeamOutfield)); p.lookTarget = target.pos; }
                    else {
                        let myTeam = teamLeft.includes(p) ? teamLeftOutfield : teamRightOutfield;
                        p.formationSlot = myTeam.shape[myTeam.indexOf(p)];
                        
                        if (Vector.dist(p.pos, ball.pos) < 140) {
                            p.applyForce(p.press(ball, owner, pDefendedGoal));
                        } else {
                            p.applyForce(p.trackBack(pDefendedGoal, ball, owner, width, height, p.formationSlot, myDefTeamOutfield));
                        }
                        p.lookTarget = ball.pos;
                    }
                }
            }
        }
    } else {
        leftDiver = getStickyDiver(teamLeftOutfield, leftDiver);
        rightDiver = getStickyDiver(teamRightOutfield, rightDiver);

        for (let p of allOutfieldPlayers) {
            p.isJuking = false; p.isShielding = false; p.isSettling = false;
            
            if (owner && owner.isGK && !(teamLeft.includes(p) ? teamLeft.includes(owner) : teamRight.includes(owner)) && Vector.dist(p.pos, owner.pos) < 110) {
                p.applyForce(p.seek(p.pos, 0)); p.lookTarget = owner.pos; continue; 
            }

            if (p === leftDiver || p === rightDiver || (Vector.dist(p.pos, ball.pos) < 130 && ball.z < p.reach)) {
                p.applyForce(p.pursue(ball, width, height)); p.lookTarget = ball.pos;
            } else {
                let myTeamOutfield = teamLeft.includes(p) ? teamLeftOutfield : teamRightOutfield;
                p.formationSlot = myTeamOutfield.shape[myTeamOutfield.indexOf(p)];
                
                let pDefendedGoal = teamLeft.includes(p) ? leftGoalPos : rightGoalPos;
                let isDefendingPhase = Vector.dist(ball.pos, pDefendedGoal) < width * 0.5;

                if (isDefendingPhase && p.role !== 'Striker') {
                    p.applyForce(p.trackBack(pDefendedGoal, ball, null, width, height, p.formationSlot, myTeamOutfield));
                } else {
                    let dummyOwner = { pos: ball.pos, lookDir: new Vector(teamLeft.includes(p) ? 1 : -1, 0) };
                    p.applyForce(p.getOpen(ball, dummyOwner, myTeamOutfield, teamLeftOutfield.includes(p) ? teamRightOutfield : teamLeftOutfield, width, height, teamLeft.includes(p) ? rightGoalPos : leftGoalPos, teamLeft.includes(p) ? 1 : -1, p.formationSlot));
                }
                p.lookTarget = ball.pos;
            }
        }
        
        if (owner && owner.isGK) {
            let myOutfield = teamLeft.includes(owner) ? teamLeftOutfield : teamRightOutfield;
            let target = myOutfield.reduce((best, p) => Vector.dist(owner.pos, p.pos) < Vector.dist(owner.pos, best.pos) ? p : best, myOutfield[0]);
            owner.triggerKick();
            
            if (target) {
                let passDist = Vector.dist(target.pos, owner.pos);
                let passSpeed = Math.min(passDist * 0.03 + 4, 15);
                ball.vel = Vector.sub(target.pos, owner.pos).normalize().mult(passSpeed);
                ball.vz = 0.5 * 0.25 * (passDist / passSpeed); 
                ball.iFrames = Math.floor((passDist / passSpeed) * 0.7);
                pm.emit(owner.pos.x, owner.pos.y, '#FFDC00', 5, 3, 10, 20, 'sparks');
            }
            else {
                ball.vel = new Vector(teamLeft.includes(owner) ? 1 : -1, (Math.random() - 0.5) * 0.4).normalize().mult(12);
                ball.vz = 3;
            }
            owner.isJuking = false; owner = null; passLockout = 25;
        }
    }

    for (let p of allPlayers) {
        if (p.vel.mag() > 2.5 && Math.random() > 0.7) pm.emit(p.pos.x - p.lookDir.x * 12, p.pos.y - p.lookDir.y * 12, 'rgba(0,0,0,0.25)', 0.5, 3, 1, 15, 'dust');
        if (p.stunTimer > 0 && Math.random() > 0.6) pm.emit(p.pos.x, p.pos.y - 15, '#FFD700', 1.5, 2, 1, 20, 'stars');
    }

    // --- GAME CLOCK & HALVES ---
    if (matchPhase === 'PLAYING') {
        if (pendingSubs.length > 0) {
            subTimer++;
            if (subTimer >= 1800) { triggerSubWipe(); return; }
        } else {
            subTimer = 0;
        }

        if (currentHalf === 1 && matchFrames >= MAX_MATCH_FRAMES / 2) {
            matchPhase = 'HALFTIME';
            isMatchActive = false; 
            if (callbacksRef && callbacksRef.onHalftime) callbacksRef.onHalftime();
            return;
        }
        
        if (currentHalf === 2 && matchFrames >= MAX_MATCH_FRAMES) {
            endMatchInternal();
            return;
        }
    }

    // --- GOAL DETECTION WITH 3D HEIGHT & ASSIST TRACKING ---
    if (matchPhase === 'PLAYING') {
        if (ball.pos.x < 10 && Math.abs(ball.pos.y - height / 2) < goalHalfWidth) {
            if (ball.z > CROSSBAR_HEIGHT) {
                pm.emit(ball.pos.x, ball.pos.y, '#FFFFFF', 10, 4, 20, 40, 'dust');
                showGoalOverlay("MISSED HIGH!", "#aaaaaa");
                matchPhase = 'GOAL_ENDLAG'; phaseTimer = 45; pendingKickoffTeam = teamRight;
                owner = null; passLockout = 100;
            } else {
                scoreRight++; 
                let scorer = lastShooter ? lastShooter : lastTouch;
                if (scorer && teamRight.includes(scorer)) { 
                    scorer.matchStats.goals++; 
                    if (lastPasser && teamRight.includes(lastPasser) && lastPasser !== scorer) {
                        lastPasser.matchStats.assists++; 
                    }
                    scorer.matchStats.rating = Math.min(10.0, scorer.matchStats.rating + 1.5); 
                    scorer.triggerUIEvent('goal-event'); 
                }
                pm.emit(ball.pos.x, ball.pos.y, aiTeamRef.color, 10, 5, 80, 60, 'firework'); screenShake = 15;
                rm.markGoalFrame(); matchPhase = 'GOAL_ENDLAG'; phaseTimer = 45; pendingKickoffTeam = teamLeft;
                showGoalOverlay(scorer ? scorer.name : null, aiTeamRef.color); owner = null; passLockout = 100;
            }
        } else if (ball.pos.x > width - 10 && Math.abs(ball.pos.y - height / 2) < goalHalfWidth) {
            if (ball.z > CROSSBAR_HEIGHT) {
                pm.emit(ball.pos.x, ball.pos.y, '#FFFFFF', 10, 4, 20, 40, 'dust');
                showGoalOverlay("MISSED HIGH!", "#aaaaaa");
                matchPhase = 'GOAL_ENDLAG'; phaseTimer = 45; pendingKickoffTeam = teamLeft;
                owner = null; passLockout = 100;
            } else {
                scoreLeft++; 
                let scorer = lastShooter ? lastShooter : lastTouch;
                if (scorer && teamLeft.includes(scorer)) { 
                    scorer.matchStats.goals++; 
                    if (lastPasser && teamLeft.includes(lastPasser) && lastPasser !== scorer) {
                        lastPasser.matchStats.assists++; 
                    }
                    scorer.matchStats.rating = Math.min(10.0, scorer.matchStats.rating + 1.5); 
                    scorer.triggerUIEvent('goal-event'); 
                }
                pm.emit(ball.pos.x, ball.pos.y, userTeamRef.color, 10, 5, 80, 60, 'firework'); screenShake = 15;
                rm.markGoalFrame(); matchPhase = 'GOAL_ENDLAG'; phaseTimer = 45; pendingKickoffTeam = teamRight;
                showGoalOverlay(scorer ? scorer.name : null, userTeamRef.color); owner = null; passLockout = 100;
            }
        }
    }

    applySoftPlayerCollisions();
    
    let isKickoffHold = owner && owner.isKickingOff;

    for (let p of allPlayers) { 
        handleBallPhysicalOverlap(p); 

        if (isKickoffHold && p !== owner) {
            p.acc.mult(0);
            p.vel.mult(0.6);
        }

        p.update(width, height); 
    }
    ball.update(width, height);
    
    uiUpdateTimer++;
    if (uiUpdateTimer % 30 === 0 && callbacksRef && callbacksRef.onUpdateUI) callbacksRef.onUpdateUI(teamLeft, teamRight);
}

// --- DRAWING ---

function drawField() {
    const stripeW = width / 10;
    for (let i = 0; i < 10; i++) { ctx.fillStyle = (i % 2 === 0) ? '#2a7a4a' : '#267044'; ctx.fillRect(i * stripeW, 0, stripeW, height); }

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)'; ctx.lineWidth = 3;
    ctx.strokeRect(30, 30, width - 60, height - 60);
    ctx.beginPath(); ctx.moveTo(width / 2, 30); ctx.lineTo(width / 2, height - 30); ctx.stroke();
    ctx.beginPath(); ctx.arc(width / 2, height / 2, 90, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(width / 2, height / 2, 5, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255, 255, 255, 0.55)'; ctx.fill();

    ctx.strokeRect(30, height / 2 - 165, 175, 330); ctx.strokeRect(30, height / 2 - 90, 75, 180);
    ctx.beginPath(); ctx.arc(30 + 130, height / 2, 5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(30 + 130, height / 2, 90, -Math.PI * 0.44, Math.PI * 0.44); ctx.stroke();

    ctx.strokeRect(width - 30 - 175, height / 2 - 165, 175, 330); ctx.strokeRect(width - 30 - 75, height / 2 - 90, 75, 180);
    ctx.beginPath(); ctx.arc(width - 30 - 130, height / 2, 5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(width - 30 - 130, height / 2, 90, Math.PI - Math.PI * 0.44, Math.PI + Math.PI * 0.44); ctx.stroke();

    const cR = 28;
    ctx.beginPath(); ctx.arc(30, 30, cR, 0, Math.PI / 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(width - 30, 30, cR, Math.PI / 2, Math.PI); ctx.stroke();
    ctx.beginPath(); ctx.arc(30, height - 30, cR, -Math.PI / 2, 0); ctx.stroke();
    ctx.beginPath(); ctx.arc(width - 30, height - 30, cR, Math.PI, Math.PI * 1.5); ctx.stroke();

    const netDepth = 28; const gTop = goalY - goalHalfWidth; const gBot = goalY + goalHalfWidth;

    ctx.save(); ctx.beginPath(); ctx.rect(0, gTop, netDepth, goalHalfWidth * 2); ctx.clip();
    ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 1;
    for (let x = 0; x <= netDepth; x += 12) { ctx.beginPath(); ctx.moveTo(x, gTop); ctx.lineTo(x, gBot); ctx.stroke(); }
    for (let y = gTop; y <= gBot; y += 12) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(netDepth, y); ctx.stroke(); }
    ctx.restore();

    ctx.save(); ctx.beginPath(); ctx.rect(width - netDepth, gTop, netDepth, goalHalfWidth * 2); ctx.clip();
    ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 1;
    for (let x = width - netDepth; x <= width; x += 12) { ctx.beginPath(); ctx.moveTo(x, gTop); ctx.lineTo(x, gBot); ctx.stroke(); }
    for (let y = gTop; y <= gBot; y += 12) { ctx.beginPath(); ctx.moveTo(width - netDepth, y); ctx.lineTo(width, y); ctx.stroke(); }
    ctx.restore();

    ctx.lineWidth = 5; ctx.strokeStyle = '#ffffff';
    ctx.beginPath(); ctx.moveTo(0, gTop); ctx.lineTo(netDepth, gTop); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, gBot); ctx.lineTo(netDepth, gBot); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(width, gTop); ctx.lineTo(width - netDepth, gTop); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(width, gBot); ctx.lineTo(width - netDepth, gBot); ctx.stroke();
}

function drawHUD() {
    const hudH = 58, hudW = 400, hudX = width / 2 - hudW / 2, hudY = 12;
    ctx.fillStyle = 'rgba(10, 10, 14, 0.82)'; ctx.beginPath(); ctx.roundRect(hudX, hudY, hudW, hudH, 12); ctx.fill();

    const grad = ctx.createLinearGradient(hudX, 0, hudX + hudW, 0);
    grad.addColorStop(0, userTeamRef ? userTeamRef.color : '#0074D9');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.08)');
    grad.addColorStop(1, aiTeamRef ? aiTeamRef.color : '#FF4136');
    ctx.fillStyle = grad; ctx.beginPath(); ctx.roundRect(hudX, hudY, hudW, 2, [2, 2, 0, 0]); ctx.fill();

    ctx.font = 'bold 28px "Barlow Condensed", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#ffffff';
    ctx.fillText(`${scoreLeft}  –  ${scoreRight}`, width / 2, hudY + hudH / 2 + 2);

    const prog = matchFrames / MAX_MATCH_FRAMES;
    const timeRemaining = Math.max(0, Math.ceil((MAX_MATCH_FRAMES - matchFrames) / 60));
    const barW = hudW - 32, barH = 4, barX = hudX + 16, barY = hudY + hudH - 10;

    ctx.fillStyle = 'rgba(255,255,255,0.1)'; ctx.beginPath(); ctx.roundRect(barX, barY, barW, barH, 2); ctx.fill();
    ctx.fillStyle = timeRemaining <= 15 ? '#ff3d3d' : '#00e676'; ctx.beginPath(); ctx.roundRect(barX, barY, barW * prog, barH, 2); ctx.fill();

    ctx.font = '13px "Barlow Condensed", sans-serif'; ctx.fillStyle = timeRemaining <= 15 ? '#ff6060' : 'rgba(255,255,255,0.5)';
    ctx.textAlign = 'right'; ctx.fillText(timeRemaining + "s", hudX + hudW - 16, hudY + 22);

    ctx.font = 'bold 11px "Barlow Condensed", sans-serif'; ctx.letterSpacing = '2px'; ctx.textAlign = 'left';
    if (userTeamRef) { ctx.fillStyle = userTeamRef.color; ctx.fillText(userTeamRef.name.toUpperCase().substring(0, 10), hudX + 14, hudY + 22); }
    ctx.textAlign = 'right';
    if (aiTeamRef) { ctx.fillStyle = aiTeamRef.color; ctx.fillText(aiTeamRef.name.toUpperCase().substring(0, 10), hudX + hudW - 14, hudY + 22); }
    
    ctx.textAlign = 'center'; ctx.fillStyle = '#fff';
    ctx.fillText(`${currentHalf}H`, width / 2, hudY + 45);
    ctx.textAlign = 'left'; ctx.letterSpacing = '0px';
}

function drawAoCRings() {
    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
    for (let p of allOutfieldPlayers) {
        if (!p.effStats) continue; 
        ctx.beginPath(); ctx.arc(p.pos.x, p.pos.y, p.effStats.aoc, 0, Math.PI * 2); ctx.stroke();
    }
}

function drawReplayFrame(ctx, frame) {
    ball.pos.x = frame.ball.x; ball.pos.y = frame.ball.y; ball.isShot = frame.ball.isShot; ball.history = frame.ball.history;
    ball.z = frame.ball.z || 0; 
    ball.iFrames = 0; 
    ball.draw(ctx);
    for (let i = 0; i < allPlayers.length; i++) {
        let p = allPlayers[i], s = frame.players[i];
        p.pos.x = s.x; p.pos.y = s.y; p.lookDir.x = s.lookX; p.lookDir.y = s.lookY;
        p.stunTimer = s.stunTimer; p.iFrames = s.iFrames; p.kickSwingTimer = s.kickSwingTimer;
        p.kickLeg = s.kickLeg; p.footPhase = s.footPhase; p.stamina = s.stamina; 
        p.drawFeet(ctx); p.draw(ctx);
    }
}

function drawShotAnalysis(ctx, shot) {
    ctx.save();
    let spread = (1 - shot.accuracy) * 0.45;
    let leftEdge = shot.dir.copy().rotate(-spread).mult(shot.dist);
    let rightEdge = shot.dir.copy().rotate(spread).mult(shot.dist);
    
    ctx.beginPath(); ctx.moveTo(shot.pos.x, shot.pos.y);
    ctx.lineTo(shot.pos.x + leftEdge.x, shot.pos.y + leftEdge.y);
    ctx.lineTo(shot.pos.x + rightEdge.x, shot.pos.y + rightEdge.y); ctx.closePath();
    
    let grad = ctx.createLinearGradient(shot.pos.x, shot.pos.y, shot.pos.x + shot.dir.x * shot.dist, shot.pos.y + shot.dir.y * shot.dist);
    grad.addColorStop(0, 'rgba(255, 215, 0, 0.4)'); grad.addColorStop(1, 'rgba(255, 30, 30, 0.0)');
    ctx.fillStyle = grad; ctx.fill();

    let endX = shot.pos.x + shot.dir.x * shot.dist, endY = shot.pos.y + shot.dir.y * shot.dist;
    ctx.beginPath(); ctx.moveTo(shot.pos.x, shot.pos.y); ctx.lineTo(endX, endY);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)'; ctx.lineWidth = 2.5; ctx.setLineDash([8, 6]); ctx.stroke(); ctx.setLineDash([]);
    
    ctx.translate(shot.pos.x, shot.pos.y - 45);
    ctx.fillStyle = 'rgba(10, 10, 14, 0.8)'; ctx.strokeStyle = 'rgba(255, 215, 0, 0.6)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect(-65, -30, 130, 48, 6); ctx.fill(); ctx.stroke();
    
    ctx.fillStyle = '#fff'; ctx.font = 'bold 13px "Barlow Condensed", sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(`SPEED: ${shot.speedKmH} KM/H`, 0, -12);
    ctx.fillStyle = '#ffd700';
    let xg = Math.max(0.01, (shot.accuracy * 0.5 + (1 - shot.dist/500)*0.5)).toFixed(2);
    ctx.fillText(`xG: ${xg}`, 0, 6);
    ctx.restore();
}

// --- EXPORTED ENGINE CONTROLS ---

export function pauseMatch() {
    isMatchActive = false;
}

export function resumeMatch() {
    if (!isMatchActive) {
        isMatchActive = true;
        requestAnimationFrame(gameLoop);
    }
}

export function resumeFromHalftime() {
    currentHalf = 2;
    matchPhase = 'PLAYING';
    applyPendingSubs();
    resetField(teamRight); 
    resumeMatch();
}

export function queueSubstitution(isUserTeam, pitchIndex, newPlayerData, aiBenchIndex = -1) {
    pendingSubs.push({ isUserTeam, pitchIndex, newPlayerData, aiBenchIndex });
}

function triggerSubWipe() {
    lastPossessionTeam = (owner && teamLeft.includes(owner)) ? teamLeft : ((lastTouch && teamLeft.includes(lastTouch)) ? teamLeft : teamRight);
    matchPhase = 'SUB_WIPE_IN';
    phaseTimer = 27; 
    let wipe = document.getElementById('sub-wipe');
    wipe.classList.remove('animating'); void wipe.offsetWidth; wipe.classList.add('animating');
}

function applyPendingSubs() {
    for (let sub of pendingSubs) {
        let isLeft = sub.isUserTeam;
        let teamArr = isLeft ? teamLeft : teamRight;
        let outfArr = isLeft ? teamLeftOutfield : teamRightOutfield;
        let color = isLeft ? userTeamRef.color : aiTeamRef.color;

        let oldPlayer;
        let isGK = sub.pitchIndex === 0;

        if (isGK) {
            oldPlayer = teamArr[0];
        } else {
            oldPlayer = outfArr[sub.pitchIndex - 1];
        }

        let pData = sub.newPlayerData;
        let newPlayer = new Player(oldPlayer.pos.x, oldPlayer.pos.y, color, isGK, pData.number, pData.name, pData.stats, pData.phaseValue);
        
        newPlayer.role = oldPlayer.role;
        newPlayer.wingerSide = oldPlayer.wingerSide;
        newPlayer.formationSlot = oldPlayer.formationSlot;

        newPlayer.condition = pData.condition;
        newPlayer.injuryTimer = pData.injuryTimer;
        newPlayer.updateEffectiveStats();

        if (owner === oldPlayer) owner = newPlayer;
        if (lastTouch === oldPlayer) lastTouch = newPlayer;
        if (lastPasser === oldPlayer) lastPasser = newPlayer;
        if (lastShooter === oldPlayer) lastShooter = newPlayer;
        if (leftDiver === oldPlayer) leftDiver = null;
        if (rightDiver === oldPlayer) rightDiver = null;

        let tIdx = teamArr.indexOf(oldPlayer);
        if (tIdx > -1) teamArr[tIdx] = newPlayer;

        if (!isGK) {
            let oIdx = outfArr.indexOf(oldPlayer);
            if (oIdx > -1) outfArr[oIdx] = newPlayer;
        }

        let aIdx = allPlayers.indexOf(oldPlayer);
        if (aIdx > -1) allPlayers[aIdx] = newPlayer;

        if (!isGK) {
            let aoIdx = allOutfieldPlayers.indexOf(oldPlayer);
            if (aoIdx > -1) allOutfieldPlayers[aoIdx] = newPlayer;
        }
        
        allParticipatedPlayers.push(newPlayer);

        if (!isLeft && sub.aiBenchIndex !== -1) {
            let temp = aiTeamRef.roster[sub.pitchIndex];
            aiTeamRef.roster[sub.pitchIndex] = aiTeamRef.roster[sub.aiBenchIndex];
            aiTeamRef.roster[sub.aiBenchIndex] = temp;
        }
    }
    pendingSubs = [];
    subTimer = 0;
}

export function initMatch(uTeam, aiTeam, callbacks) {
    userTeamRef = uTeam;
    aiTeamRef = aiTeam;
    callbacksRef = callbacks;

    teamLeft = []; teamRight = []; teamLeftOutfield = []; teamRightOutfield = [];
    
    let lgkData = uTeam.roster[0];
    let lgk = new Player(40, height/2, uTeam.color, true, lgkData.number, lgkData.name, lgkData.stats, lgkData.phaseValue);
    lgk.condition = lgkData.condition; lgk.injuryTimer = lgkData.injuryTimer; lgk.updateEffectiveStats();
    teamLeft.push(lgk);
    
    for(let i=1; i<6; i++) { 
        let data = uTeam.roster[i];
        if (data) {
            let p = new Player(width/4, height * (i*0.16), uTeam.color, false, data.number, data.name, data.stats, data.phaseValue);
            p.condition = data.condition; p.injuryTimer = data.injuryTimer; p.updateEffectiveStats();
            teamLeftOutfield.push(p); teamLeft.push(p);
        }
    }

    let rgkData = aiTeam.roster[0];
    let rgk = new Player(width-40, height/2, aiTeam.color, true, rgkData.number, rgkData.name, rgkData.stats, rgkData.phaseValue);
    rgk.condition = rgkData.condition; rgk.injuryTimer = rgkData.injuryTimer; rgk.updateEffectiveStats();
    teamRight.push(rgk);
    
    for(let i=1; i<6; i++) {
        let data = aiTeam.roster[i];
        if (data) {
            let p = new Player((width/4)*3, height * (i*0.16), aiTeam.color, false, data.number, data.name, data.stats, data.phaseValue);
            p.condition = data.condition; p.injuryTimer = data.injuryTimer; p.updateEffectiveStats();
            teamRightOutfield.push(p); teamRight.push(p);
        }
    }

    allOutfieldPlayers = [...teamLeftOutfield, ...teamRightOutfield];
    allPlayers = [...teamLeft, ...teamRight];
    allParticipatedPlayers = [...allPlayers];

    for (let p of allPlayers) {
        let rObj = userTeamRef.roster.find(r => r.name === p.name) || aiTeamRef.roster.find(r => r.name === p.name);
        if (rObj) rObj.playedThisWeek = true;
    }

    // Attach Tactics objects
    teamLeftOutfield.shape = uTeam.shape; 
    teamLeftOutfield.tactics = uTeam.tactics || { runs: [], defRuns: [], passes: [], shots: [] };
    
    teamRightOutfield.shape = aiTeam.shape;
    teamRightOutfield.tactics = aiTeam.tactics || { runs: [], defRuns: [], passes: [], shots: [] };

    assignRoles(teamLeftOutfield); assignRoles(teamRightOutfield);

    scoreLeft = 0; scoreRight = 0; matchFrames = 0; matchPhase = 'PLAYING';
    
    rm.clear();
    rm.shotFrameIdx = -1;
    rm.activeShotData = null;
    
    currentHalf = 1;
    pendingSubs = [];
    subTimer = 0;
    aiSubsRemaining = 3;

    resetField(Math.random() > 0.5 ? teamLeft : teamRight); 
    if(callbacksRef.onUpdateUI) callbacksRef.onUpdateUI(teamLeft, teamRight); 

    isMatchActive = true;
    requestAnimationFrame(gameLoop);
}

function endMatchInternal() {
    isMatchActive = false;
    document.getElementById('goal-overlay').classList.remove('active');
    document.getElementById('replay-overlay').classList.remove('active');
    document.getElementById('replay-wipe').classList.remove('animating');
    goalOverlayTimer = 0;

    if (callbacksRef && callbacksRef.onMatchEnd) callbacksRef.onMatchEnd(scoreLeft, scoreRight, allParticipatedPlayers);
}

// --- ENGINE LOOP ---
function gameLoop() {
    if (!isMatchActive) return; 

    if (matchPhase === 'PLAYING' || matchPhase === 'GOAL_ENDLAG') {
        updateGameLogic();
        if (matchPhase === 'PLAYING' || matchPhase === 'GOAL_ENDLAG') rm.recordFrame(ball, allPlayers);
        
        if (matchPhase === 'GOAL_ENDLAG') {
            phaseTimer--;
            if (phaseTimer <= 0) { matchPhase = 'GOAL_PAUSE'; phaseTimer = 60; }
        }
    } else if (matchPhase === 'GOAL_PAUSE') {
        phaseTimer--;
        if (phaseTimer <= 0) {
            matchPhase = 'REPLAY_WIPE_IN'; phaseTimer = 27; 
            let wipe = document.getElementById('replay-wipe');
            wipe.classList.remove('animating'); void wipe.offsetWidth; wipe.classList.add('animating');
        }
    } else if (matchPhase === 'REPLAY_WIPE_IN') {
        phaseTimer--;
        if (phaseTimer <= 0) {
            matchPhase = 'REPLAY'; rm.startReplay(); replayPauseTimer = 60; 
            document.getElementById('replay-overlay').classList.add('active'); pm.particles = []; 
            if(rm.frames[0]) { camera.x = rm.frames[0].ball.x; camera.y = rm.frames[0].ball.y; camera.zoom = 1.7; }
        }
    } else if (matchPhase === 'SUB_WIPE_IN') {
        phaseTimer--;
        if (phaseTimer <= 0) {
            matchPhase = 'SUB_PAUSE';
            phaseTimer = 15; 
            applyPendingSubs();
            resetField(lastPossessionTeam); 
        }
    } else if (matchPhase === 'SUB_PAUSE') {
        phaseTimer--;
        if (phaseTimer <= 0) {
            matchPhase = 'SUB_WIPE_OUT';
            phaseTimer = 27;
            let wipe = document.getElementById('sub-wipe');
            wipe.classList.remove('animating'); void wipe.offsetWidth; wipe.classList.add('animating');
        }
    } else if (matchPhase === 'SUB_WIPE_OUT') {
        phaseTimer--;
        if (phaseTimer <= 0) matchPhase = 'PLAYING';
    }
    
    if (!isMatchActive) return; 

    ctx.save();
    let isReplayMode = (matchPhase === 'REPLAY' || matchPhase === 'REPLAY_WIPE_OUT');
    
    if (screenShake > 0 && !isReplayMode) {
        ctx.translate((Math.random() - 0.5) * screenShake, (Math.random() - 0.5) * screenShake);
        screenShake *= 0.9; if (screenShake < 0.5) screenShake = 0;
    }

    ctx.clearRect(0, 0, width, height);

    if (isReplayMode) {
        let speed = 1.0, drawShotCone = false;

        if (matchPhase === 'REPLAY') {
            if (rm.shotFrameIdx !== -1) {
                if (rm.currentFrameIdx >= rm.shotFrameIdx - 5 && rm.currentFrameIdx <= rm.shotFrameIdx + 20) speed = 0.15; 
                else if (rm.currentFrameIdx > rm.shotFrameIdx + 20 && rm.currentFrameIdx < rm.goalFrameIdx - 10) speed = 0.5; 
                if (rm.currentFrameIdx >= rm.shotFrameIdx && rm.currentFrameIdx < rm.goalFrameIdx) drawShotCone = true;
            }

            if (rm.goalFrameIdx !== -1) {
                if (rm.currentFrameIdx >= rm.goalFrameIdx - 5 && rm.currentFrameIdx <= rm.goalFrameIdx + 15) speed = 0.08; 
                if (rm.currentFrameIdx >= rm.goalFrameIdx + 35) {
                    speed = 0; 
                    if (replayPauseTimer > 0) replayPauseTimer--;
                    else {
                        matchPhase = 'REPLAY_WIPE_OUT'; phaseTimer = 54; 
                        let wipe = document.getElementById('replay-wipe');
                        wipe.classList.remove('animating'); void wipe.offsetWidth; wipe.classList.add('animating');
                    }
                }
            } else if (rm.frames.length - rm.currentFrameIdx <= 30) {
                matchPhase = 'REPLAY_WIPE_OUT'; phaseTimer = 54; 
                let wipe = document.getElementById('replay-wipe');
                wipe.classList.remove('animating'); void wipe.offsetWidth; wipe.classList.add('animating');
            }

            camera.zoom += (1.7 - camera.zoom) * 0.06;
        } else { speed = 0; }

        let frame = rm.getPlaybackFrame(speed);
        if (frame) rm.lastValidFrame = frame; else frame = rm.lastValidFrame;

        if (frame) {
            let sW = width / camera.zoom, sH = height / camera.zoom;
            camera.x += (Math.max(sW/2, Math.min(width - sW/2, frame.ball.x)) - camera.x) * 0.12;
            camera.y += (Math.max(sH/2, Math.min(height - sH/2, frame.ball.y)) - camera.y) * 0.12;

            ctx.save(); ctx.translate(width / 2, height / 2); ctx.scale(camera.zoom, camera.zoom); ctx.translate(-camera.x, -camera.y);
            drawField(); drawAoCRings();
            if (drawShotCone && rm.activeShotData) drawShotAnalysis(ctx, rm.activeShotData);
            drawReplayFrame(ctx, frame);
            ctx.restore();
            ctx.fillStyle = 'rgba(0, 0, 0, 0.15)'; ctx.fillRect(0, 0, width, height);
        }

        if (matchPhase === 'REPLAY_WIPE_OUT') {
            phaseTimer--;
            if (phaseTimer <= 27) { 
                matchPhase = 'PLAYING'; document.getElementById('replay-overlay').classList.remove('active');
                rm.clear(); 
                if (pendingSubs.length > 0) applyPendingSubs();
                resetField(pendingKickoffTeam);
            }
        }
        
    } else {
        camera.zoom = 1.0; camera.x = width / 2; camera.y = height / 2;
        drawField(); drawAoCRings(); ball.draw(ctx);
        for (let p of allPlayers) p.drawFeet(ctx); for (let p of allPlayers) p.draw(ctx);
        pm.updateAndDraw(ctx);
    }

    drawHUD(); updateGoalOverlay(); ctx.restore();
    if (isMatchActive) gameLoopId = requestAnimationFrame(gameLoop);
}