import { Vector } from './vector.js';

export class Player {
    constructor(x, y, color, isGK = false, number = 0, name = "Player", stats = null, phaseValue = null) {
        this.pos = new Vector(x, y);
        this.startPos = new Vector(x, y); 
        this.vel = new Vector(0, 0);
        this.acc = new Vector(0, 0);
        
        this.lookDir = new Vector(1, 0); 
        this.lookTarget = null;
        
        this.radius = 15;
        this.color = color;
        this.isGK = isGK;
        this.number = number; 
        this.name = name;

        this.reach = isGK ? 55 : 24; 

        // Apply health state variables
        this.condition = 100;
        this.injuryTimer = 0;
        this.playedThisWeek = false; 

        this.stats = stats || {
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
            defStyle: ['Tight', 'Zonal', 'Interceptor'][Math.floor(Math.random() * 3)],
            stamina: 0.3 + Math.random() * 0.7 
        };
        
        this.phaseValue = phaseValue !== null ? phaseValue : Math.floor(40 + Math.random() * 20); 
        this.effStats = {}; 
        this.updateEffectiveStats(); 

        let rawStamina = this.stats.stamina !== undefined ? this.stats.stamina : (0.5 + Math.random() * 0.5);
        this.stamina = 100;
        this.staminaRegen = 0.045 + (rawStamina * 0.03);  
        this.staminaDrain = 0.28 - (rawStamina * 0.08);   

        this.matchStats = { passes: 0, shots: 0, tackles: 0, lostBalls: 0, rating: 6.0, goals: 0, assists: 0 };
        
        this.role = isGK ? 'Goalkeeper' : 'Support'; 
        this.wingerSide = 1;   
        
        this.jukeTimer = 60 + Math.floor(Math.random() * 40); 
        this.jukeSide = 1; 
        this.isJuking = false;
        this.jukeCommitted = false; 
        
        this.isShielding = false;
        this.isSettling = false; 
        this.isKickingOff = false;
        this.burstTimer = 0; 
        this.iFrames = 0; 
        this.duelAttempts = Math.floor(2 + this.effStats.confidence * 4); 
        this.stunTimer = 0; 
        
        this.markErrorOffset = new Vector(0, 0);
        this.markErrorTimer = 0;
        this.blockedTimer = 0;
        this.runTimer = 0;
        this.runTarget = null;

        this.gkErrorOffset = 0;
        this.gkErrorTimer = 0;
        this.gkFatigue = 0;       
        this.gkFatigueDecay = 0;  
        this.reboundDebuff = 0; 

        this.uiEvent = '';
        this.uiEventTimer = 0;

        this.footPhase = 0; 
        this.kickSwingTimer = 0;
        this.kickLeg = 1;
    }

    updateEffectiveStats() {
        let phaseMod = 0.8 + (this.phaseValue / 100) * 0.4; 
        let paceScale = 0.90; 
        
        let injuryMod = this.injuryTimer > 0 ? 0.5 : 1.0;
        
        let rawSpeed = this.stats.speed;
        let normalizedSpeed = 3.8 + ((rawSpeed - 2.2) / 2.6) * 1.4; 
        
        this.effStats = {
            speed: Math.min(5.2, normalizedSpeed * phaseMod * paceScale) * injuryMod,
            aoc: this.stats.aoc * phaseMod * injuryMod,
            passAcc: Math.min(1.0, this.stats.passAcc * phaseMod) * injuryMod,
            passPow: this.stats.passPow * phaseMod * paceScale * injuryMod,
            kickAcc: Math.min(1.0, this.stats.kickAcc * phaseMod) * injuryMod,
            kickPow: this.stats.kickPow * phaseMod * paceScale * injuryMod,
            dribble: Math.min(1.0, this.stats.dribble * phaseMod) * injuryMod, 
            confidence: Math.min(1.0, this.stats.confidence * phaseMod) * injuryMod,
            reaction: Math.max(5, this.stats.reaction / phaseMod) * (this.injuryTimer > 0 ? 2 : 1),
            aggression: Math.min(1.0, this.stats.aggression * phaseMod) * injuryMod,
            defStyle: this.stats.defStyle
        };
        
        this.baseMaxSpeed = this.isGK ? 4.0 : this.effStats.speed;
        this.maxSpeed = this.baseMaxSpeed; 
        this.aoc = this.isGK ? 45 : this.effStats.aoc;
        this.maxForce = 0.18; 
    }

    triggerUIEvent(type) {
        this.uiEvent = type;
        this.uiEventTimer = 60; 
    }

    get liveStats() {
        let sm = this.getStaminaMod();
        return {
            kickAcc:    this.effStats.kickAcc    * sm,
            kickPow:    this.effStats.kickPow    * sm,
            passAcc:    this.effStats.passAcc    * sm,
            passPow:    this.effStats.passPow    * sm,
            dribble:    this.effStats.dribble    * sm,
            confidence: this.effStats.confidence * sm,
            aggression: this.effStats.aggression,
            reaction:   this.effStats.reaction  / sm, 
            speed:      this.effStats.speed,
            aoc:        this.effStats.aoc,
            defStyle:   this.effStats.defStyle
        };
    }

    getStaminaMod() {
        if (this.stamina >= 65) return 1.0;
        if (this.stamina <= 0)  return 0.60;
        return 0.60 + (this.stamina / 65) * 0.40;
    }

    triggerKick() {
        this.kickSwingTimer = 12; 
        this.kickLeg = Math.random() > 0.5 ? 1 : -1;
    }

    applyForce(force) { this.acc.add(force); }

    avoidBorders(canvasWidth, canvasHeight) {
        let margin = 100; 
        let wallForce = new Vector(0, 0);
        let maxWallForce = this.maxSpeed * 2.5;

        if (this.pos.x < margin) wallForce.x = maxWallForce * (1 - this.pos.x / margin);
        else if (this.pos.x > canvasWidth - margin) wallForce.x = -maxWallForce * (1 - (canvasWidth - this.pos.x) / margin);

        if (this.pos.y < margin) wallForce.y = maxWallForce * (1 - this.pos.y / margin);
        else if (this.pos.y > canvasHeight - margin) wallForce.y = -maxWallForce * (1 - (canvasHeight - this.pos.y) / margin);

        return wallForce;
    }

    seek(target, speedMult = 1.0) {
        let desired = Vector.sub(target, this.pos);
        desired.normalize().mult(this.maxSpeed * speedMult);
        let steer = Vector.sub(desired, this.vel);
        steer.limit(this.maxForce);
        return steer;
    }

    arrive(target, slowRadius = 50, speedMult = 1.0) {
        let desired = Vector.sub(target, this.pos);
        let dist = desired.mag();
        desired.normalize();
        
        if (dist < slowRadius) desired.mult((this.maxSpeed * speedMult) * (dist / slowRadius));
        else desired.mult(this.maxSpeed * speedMult);
        
        let steer = Vector.sub(desired, this.vel);
        steer.limit(this.maxForce);
        return steer;
    }

    // NEW: Calculate pull from User Drawn Tactic Lines
    getTacticForce(tacticsLines, attackDir, canvasWidth, canvasHeight) {
        let tacticForce = new Vector(0,0);
        if (!tacticsLines) return tacticForce;
        
        for (let line of tacticsLines) {
            // Map the 0-1 normalized coordinates drawn on the UI to the engine pitch
            let startX = attackDir === 1 ? line.start.x * canvasWidth : (1 - line.start.x) * canvasWidth;
            let startY = line.start.y * canvasHeight;
            let endX = attackDir === 1 ? line.end.x * canvasWidth : (1 - line.end.x) * canvasWidth;
            let endY = line.end.y * canvasHeight;

            let distToStart = Vector.dist(this.pos, new Vector(startX, startY));
            
            // If the player is relatively near the start of the drawn arrow
            if (distToStart < 180) {
                let runTarget = new Vector(endX, endY);
                // The closer to the origin of the line, the stronger the pull
                let influence = 1 - (distToStart / 180);
                let dir = Vector.sub(runTarget, this.pos).normalize().mult(this.maxSpeed * 1.5 * influence);
                tacticForce.add(dir);
            }
        }
        return tacticForce;
    }

    pursue(ball, canvasWidth, canvasHeight) {
        if (this.stunTimer > 0) return this.seek(ball.pos, 0.2); 

        let toBall = Vector.sub(ball.pos, this.pos);
        let dist = toBall.mag();
        let t = dist / this.maxSpeed; 
        
        let f = 0.97;
        let frictionMultiplier = (1 - Math.pow(f, t)) / (1 - f);
        
        let futurePos = Vector.add(ball.pos, ball.vel.copy().mult(frictionMultiplier));
        
        futurePos.x = Math.max(this.radius, Math.min(canvasWidth - this.radius, futurePos.x));
        futurePos.y = Math.max(this.radius, Math.min(canvasHeight - this.radius, futurePos.y));

        return this.seek(futurePos, 1.0); 
    }

    defendGoal(ball, myGoalPos, goalHalfWidth, ownerPlayer) {
        if (this.gkFatigueDecay > 0) {
            this.gkFatigueDecay--;
        } else {
            this.gkFatigue = Math.max(0, this.gkFatigue - 0.4); 
        }

        let interceptTarget = new Vector(myGoalPos.x + (myGoalPos.x > 600 ? -30 : 30), myGoalPos.y);

        if (ownerPlayer && !ownerPlayer.isGK) {
            let distToOwner = Vector.dist(this.pos, ownerPlayer.pos);
            if (distToOwner < 120 && ownerPlayer.isJuking && ownerPlayer.iFrames > 0) {
                let jukeChance = ownerPlayer.effStats.dribble * 0.7 + (this.gkFatigue / 100) * 0.3;
                if (this.stunTimer === 0 && Math.random() < jukeChance) {
                    this.stunTimer = Math.floor(20 + this.gkFatigue * 0.4);
                    this.gkFatigue = Math.min(100, this.gkFatigue + 15);
                }
            }
        }

        if (this.reboundDebuff > 0) {
            this.reboundDebuff--;
            this.maxForce = 0.04;
            return this.arrive(interceptTarget, 30, 0.3);
        }

        if (this.stunTimer > 0) {
            this.maxForce = 0.04;
            return this.arrive(interceptTarget, 30, 0.3); 
        } else {
            this.maxForce = 0.18;
        }

        if (ball.isShot && ball.vel.mag() > 2) {
            let maxTravelX = ball.vel.x / 0.03;
            let distToGoalX = myGoalPos.x - ball.pos.x;

            if (Math.abs(maxTravelX) >= Math.abs(distToGoalX)) {
                let t = Math.abs(distToGoalX) / Math.abs(ball.vel.x);
                let f = 0.97;
                let yMultiplier = (1 - Math.pow(f, t)) / (1 - f);

                let predictedY = ball.pos.y + (ball.vel.y * yMultiplier);

                this.gkErrorTimer++;
                if (this.gkErrorTimer > 20) {
                    this.gkErrorTimer = 0;
                    let baseSeverity = 20 + (1 - (this.effStats.speed / 5.5)) * 60;
                    let fatigueSeverity = (this.gkFatigue / 100) * 140;
                    this.gkErrorOffset = (Math.random() - 0.5) * (baseSeverity + fatigueSeverity);
                }

                this.gkFatigue = Math.min(100, this.gkFatigue + 12);
                this.gkFatigueDecay = 180; 

                predictedY += this.gkErrorOffset;
                predictedY = Math.max(myGoalPos.y - goalHalfWidth, Math.min(myGoalPos.y + goalHalfWidth, predictedY));
                interceptTarget.y = predictedY;

                let distToIntercept = Vector.dist(this.pos, interceptTarget);
                if (distToIntercept > 30 && distToIntercept < 110) {
                    this.maxForce = 0.6; 
                    this.triggerUIEvent('rating-up'); 
                    return this.arrive(interceptTarget, 40, 1.8);
                }

                let gkSpeedMult = Math.max(0.4, 1.0 - (this.gkFatigue / 100) * 0.5);
                return this.arrive(interceptTarget, 40, gkSpeedMult);
            }
        } else {
            let toBall = Vector.sub(ball.pos, myGoalPos);
            let standDist = Math.max(15, Math.min(55, toBall.mag() * 0.12));
            interceptTarget = Vector.add(myGoalPos, toBall.normalize().mult(standDist));

            if (Vector.dist(myGoalPos, ball.pos) < 180 && ball.vel.mag() < 3.0 && ball.z < this.reach) {
                return this.seek(ball.pos, 1.0);
            }
        }

        return this.arrive(interceptTarget, 40, 1.0);
    }

    press(ball, owner, myGoalPos) {
        if (!owner) return this.seek(ball.pos, 1.0);

        let speedMult = 1.0; 
        if (this.stunTimer > 0) {
            this.maxForce = 0.04; 
            speedMult = 0.2; 
        } else {
            this.maxForce = 0.18;
        }

        let ballDistToGoal = Vector.dist(ball.pos, myGoalPos);
        let containDist = 30 + (1 - this.effStats.aggression) * 80;

        if (ballDistToGoal < 500) containDist = 20; 
        if (ballDistToGoal < 300) {
            containDist = -10; 
            speedMult = 1.25;  
        }

        let toGoal = Vector.sub(myGoalPos, owner.pos).normalize();
        let blockPos = Vector.add(owner.pos, toGoal.mult(containDist));
        
        return this.arrive(blockPos, 60, speedMult);
    }

    cover(presser, ball, myGoalPos, canvasWidth, canvasHeight) {
        let ballDistToGoal = Vector.dist(ball.pos, myGoalPos);
        let coverDistance = ballDistToGoal < 400 ? 50 : 110;

        let toGoal = Vector.sub(myGoalPos, ball.pos).normalize();
        let coverPos = Vector.add(presser.pos, toGoal.mult(coverDistance)); 
        
        let speedMult = this.stunTimer > 0 ? 0.2 : (ballDistToGoal < 400 ? 1.1 : 0.85);
        this.maxForce = this.stunTimer > 0 ? 0.04 : 0.18;

        let steer = this.arrive(coverPos, 50, speedMult);
        steer.add(this.avoidBorders(canvasWidth, canvasHeight));
        return steer.limit(this.maxForce);
    }

    // MODIFIED: Accepts myTeamOutfield to parse Defending Line Guidance
    mark(target, ball, owner, myGoalPos, canvasWidth, canvasHeight, myTeamOutfield) {
        let targetPos = target.pos;
        let distToTarget = Vector.dist(this.pos, targetPos);
        let distToGoal = Vector.dist(targetPos, myGoalPos);
        let ballDistToGoal = Vector.dist(ball.pos, myGoalPos);

        let speedMult = distToTarget > 150 ? 1.0 : 0.85; 

        if (this.stunTimer > 0) {
            this.maxForce = 0.04; speedMult = 0.2; 
        } else {
            this.maxForce = 0.18;
        }
        
        if (owner && owner.isSettling && this.burstTimer <= 0) {
            speedMult = 0.6;
        }

        if (ballDistToGoal < 400 && Vector.dist(this.pos, ball.pos) < 150) {
            return this.press(ball, owner, myGoalPos);
        }

        let idealPos;

        if (ballDistToGoal < 400 || Vector.dist(targetPos, myGoalPos) < 350) {
            let toGoal = Vector.sub(myGoalPos, targetPos).normalize();
            idealPos = Vector.add(targetPos, toGoal.mult(15)); 
            speedMult = 1.15; 
        } 
        else if (distToGoal > 650) {
            let sagX = myGoalPos.x + (myGoalPos.x === 0 ? 1 : -1) * 350;
            idealPos = new Vector(sagX, targetPos.y);
            speedMult = 0.75; 
        } else {
            let urgency = Math.max(0, Math.min(1, (600 - distToGoal) / 400)); 
            let containDist = 30 + (1 - this.effStats.aggression) * 50;
            containDist *= (1 - (urgency * 0.7)); 

            let toGoal = Vector.sub(myGoalPos, targetPos).normalize();
            idealPos = Vector.add(targetPos, toGoal.mult(containDist));
        }

        this.markErrorTimer++;
        if (this.markErrorTimer > 40) { 
            this.markErrorTimer = 0;
            let errorAngle = Math.random() * Math.PI * 2;
            let errorRadius = Math.random() * 30; 
            this.markErrorOffset = new Vector(Math.cos(errorAngle), Math.sin(errorAngle)).mult(errorRadius);
        }

        idealPos.add(this.markErrorOffset);
        let steer = this.arrive(idealPos, 40, speedMult);
        
        // TACTICAL DEFENSIVE GUIDANCE
        let attackDir = myGoalPos.x === 0 ? 1 : -1;
        if (myTeamOutfield && myTeamOutfield.tactics && myTeamOutfield.tactics.defRuns) {
            steer.add(this.getTacticForce(myTeamOutfield.tactics.defRuns, attackDir, canvasWidth, canvasHeight));
        }

        steer.add(this.avoidBorders(canvasWidth, canvasHeight));
        return steer.limit(this.maxForce);
    }

    // MODIFIED: Accepts myTeamOutfield to parse Defending Line Guidance
    trackBack(myGoalPos, ball, owner, canvasWidth, canvasHeight, formationSlot, myTeamOutfield) {
        if (this.stunTimer > 0) return this.seek(this.pos, 0); 

        let dirFromGoal = myGoalPos.x === 0 ? 1 : -1; 
        let ballDistFromGoal = Math.abs(ball.pos.x - myGoalPos.x);
        
        let lineDepth = Math.max(100, ballDistFromGoal * 0.5); 
        
        let defX = myGoalPos.x;
        if (this.role === 'Support') defX += dirFromGoal * lineDepth; 
        else if (this.role === 'Winger') defX += dirFromGoal * (lineDepth + 150); 
        else if (this.role === 'Striker') defX += dirFromGoal * (lineDepth + 350); 

        let baseAngle = dirFromGoal === 1 ? 0 : Math.PI;
        let slotAngle = formationSlot ? baseAngle + formationSlot.angle : 0;
        
        let defY = canvasHeight / 2;
        let ballYOffset = (ball.pos.y - canvasHeight / 2) * 0.5;

        if (formationSlot) {
            defY += Math.sin(slotAngle) * formationSlot.dist * 1.5;
        }
        
        defY += ballYOffset;
        defY = Math.max(90, Math.min(canvasHeight - 90, defY));

        let idealPos = new Vector(defX, defY);

        if (this.effStats.defStyle === 'Interceptor') {
            idealPos.x += dirFromGoal * 40;
        }

        let speedMult = (owner && owner.isSettling) ? 0.6 : 0.85;
        
        if (Math.abs(this.pos.x - myGoalPos.x) > ballDistFromGoal) speedMult = 1.15;

        let steer = this.arrive(idealPos, 60, speedMult);
        
        // TACTICAL DEFENSIVE GUIDANCE
        if (myTeamOutfield && myTeamOutfield.tactics && myTeamOutfield.tactics.defRuns) {
            steer.add(this.getTacticForce(myTeamOutfield.tactics.defRuns, dirFromGoal, canvasWidth, canvasHeight));
        }

        steer.add(this.avoidBorders(canvasWidth, canvasHeight));
        return steer.limit(this.maxForce);
    }

    getOpen(ball, owner, teammates, opponents, canvasWidth, canvasHeight, oppGoalPos, attackDir, formationSlot) {
        this.isJuking = false; 
        if (this.stunTimer > 0) return this.seek(this.pos, 0);

        let steer = new Vector(0, 0);
        let ownerPos = owner.pos; 

        let distToOppGoal = Vector.dist(ownerPos, oppGoalPos);
        let attackPhase = Math.max(0, Math.min(1, (900 - distToOppGoal) / 500)); 

        let baseAngle = attackDir === 1 ? 0 : Math.PI;
        let slotAngle = baseAngle + formationSlot.angle;
        let wideDist = formationSlot.dist * 1.5;
        let formationPos = new Vector(
            ownerPos.x + Math.cos(slotAngle) * formationSlot.dist,
            ownerPos.y + Math.sin(slotAngle) * wideDist
        );

        let tacticalPos = new Vector(0, 0);
        let inCrossingZone = false;
        
        if (attackDir === 1 && ownerPos.x > canvasWidth * 0.70) inCrossingZone = true;
        if (attackDir === -1 && ownerPos.x < canvasWidth * 0.30) inCrossingZone = true;
        if (ownerPos.y > 250 && ownerPos.y < canvasHeight - 250) inCrossingZone = false;

        let makingDeepRun = false;

        if (this.role === 'Striker') {
            tacticalPos.x = oppGoalPos.x - attackDir * 70; 
            tacticalPos.y = canvasHeight / 2 + (ball.pos.y < canvasHeight / 2 ? 60 : -60); 
            
            if (inCrossingZone) {
                tacticalPos.x = oppGoalPos.x - attackDir * 50; 
                tacticalPos.y = canvasHeight / 2;
                makingDeepRun = true;
            } else if (attackPhase > 0.8) {
                makingDeepRun = true;
            }
        } else if (this.role === 'Winger') {
            tacticalPos.x = oppGoalPos.x - attackDir * 180; 
            tacticalPos.y = this.wingerSide > 0 ? canvasHeight - 90 : 90; 
            
            let isOppositeFlank = (this.wingerSide > 0 && ball.pos.y < canvasHeight / 2 - 100) || 
                                  (this.wingerSide < 0 && ball.pos.y > canvasHeight / 2 + 100);
            
            if (inCrossingZone && isOppositeFlank) {
                tacticalPos.x = oppGoalPos.x - attackDir * 50; 
                tacticalPos.y = canvasHeight / 2 + (this.wingerSide > 0 ? 90 : -90);
                makingDeepRun = true;
            } else if (attackPhase > 0.7 && isOppositeFlank) {
                tacticalPos.x = oppGoalPos.x - attackDir * 100;
                tacticalPos.y = canvasHeight / 2 + (this.wingerSide > 0 ? 120 : -120);
            }
        } else if (this.role === 'Support') {
            tacticalPos.x = oppGoalPos.x - attackDir * 280; 
            tacticalPos.y = ownerPos.y; 
            
            if (inCrossingZone) {
                tacticalPos.x = oppGoalPos.x - attackDir * 220; 
                tacticalPos.y = canvasHeight / 2;
            }
        }

        if (makingDeepRun && this.stamina > 40 && this.burstTimer <= 0 && Math.random() < 0.05) {
            this.burstTimer = 45;
        }

        let idealPos = new Vector(
            formationPos.x * (1 - attackPhase) + tacticalPos.x * attackPhase,
            formationPos.y * (1 - attackPhase) + tacticalPos.y * attackPhase
        );

        if (!ball.isShot && ball.vel.mag() > 2.5 && ball.z < this.reach) {
            let ballDir = ball.vel.copy().normalize();
            let meToBall = Vector.sub(this.pos, ball.pos);
            let proj = meToBall.dot(ballDir);
            
            if (proj > 0 && proj < 600) {
                let distToLine = Math.abs(meToBall.x * ballDir.y - meToBall.y * ballDir.x);
                if (distToLine < 140) {
                    let interceptPt = Vector.add(ball.pos, ballDir.mult(proj));
                    let reactionMult = 0.7 + (this.effStats.reaction / 40); 
                    let interceptSteer = this.seek(interceptPt, reactionMult);
                    interceptSteer.add(this.avoidBorders(canvasWidth, canvasHeight));
                    return interceptSteer.limit(this.maxForce * 1.5); 
                }
            }
        }

        let toMe = Vector.sub(this.pos, ownerPos);
        let distToMe = toMe.mag();
        let dirToMe = toMe.copy().normalize();
        
        let avoidForce = new Vector(0, 0);
        let laneBlocked = false;
        let closestOppDist = Infinity;
        let closestOpp = null;

        for (let opp of opponents) {
            if (opp.stunTimer > 0) continue; 
            let d = Vector.dist(this.pos, opp.pos);
            if (d < closestOppDist) { closestOppDist = d; closestOpp = opp; }
            if (d < 120) {
                let diff = Vector.sub(this.pos, opp.pos);
                avoidForce.add(diff.normalize().mult(this.maxSpeed * (120 - d) / 120));
            }

            let toOpp = Vector.sub(opp.pos, ownerPos);
            let proj = toOpp.dot(dirToMe);
            if (proj > 0 && proj < distToMe) {
                let closestPointOnLine = Vector.add(ownerPos, dirToMe.copy().mult(proj));
                if (Vector.dist(opp.pos, closestPointOnLine) < 65) {
                    laneBlocked = true;
                    let perp = new Vector(-dirToMe.y, dirToMe.x);
                    let oppSideDot = perp.dot(Vector.sub(opp.pos, this.pos));
                    let shiftDir = oppSideDot > 0 ? perp.copy().mult(-1) : perp.copy();
                    let workRate = 0.5 + (this.effStats.confidence * 0.5);
                    avoidForce.add(shiftDir.normalize().mult(this.maxSpeed * 1.2 * workRate));
                }
            }
        }

        for (let tm of teammates) {
            if (tm === this) continue;
            let d = Vector.dist(this.pos, tm.pos);
            if (d < 160) { 
                let push = Vector.sub(this.pos, tm.pos).normalize().mult((160 - d) / 160);
                avoidForce.add(push.mult(this.maxSpeed * 1.2));
            }
        }
        
        let dOwner = Vector.dist(this.pos, ownerPos);
        if (dOwner > 0 && dOwner < 180) {
            let push = Vector.sub(this.pos, ownerPos).normalize().mult((180 - dOwner) / 180);
            avoidForce.add(push.mult(this.maxSpeed * 1.6));
        }

        if (laneBlocked || closestOppDist < 75) this.blockedTimer++;
        else this.blockedTimer = Math.max(0, this.blockedTimer - 2);

        if (this.blockedTimer > 60 && this.runTimer <= 0 && closestOpp) {
            this.runTimer = 90; 
            let escapeDir = Vector.sub(this.pos, closestOpp.pos).normalize();
            escapeDir.x += attackDir * 0.5; 
            escapeDir.normalize();

            this.runTarget = Vector.add(this.pos, escapeDir.mult(200));
            this.runTarget.x = Math.max(50, Math.min(canvasWidth - 50, this.runTarget.x));
            this.runTarget.y = Math.max(50, Math.min(canvasHeight - 50, this.runTarget.y));
            this.blockedTimer = 0;
        }

        if (this.runTimer > 0) {
            this.runTimer--;
            let escapeSteer = this.seek(this.runTarget, 1.0); 
            escapeSteer.add(avoidForce);
            escapeSteer.add(this.avoidBorders(canvasWidth, canvasHeight));
            return escapeSteer.limit(this.maxForce);
        }

        steer.add(avoidForce);

        let toIdeal = Vector.sub(idealPos, this.pos);
        if (toIdeal.mag() > 20) { 
            let speed = 0.85; 
            if (this.burstTimer > 0 || makingDeepRun) speed = 1.1; 
            else if (owner.isSettling) speed = 0.6;
            
            let distToBall = Vector.dist(this.pos, ball ? ball.pos : this.pos);
            let isUrgent = distToBall < 200 || attackPhase > 0.7 || makingDeepRun; 
            if (!isUrgent && this.stamina < 65 && this.stamina >= 30) {
                speed *= 0.70 + (this.stamina / 65) * 0.30; 
            } else if (this.stamina < 30) {
                speed *= 0.60; 
            }
            
            steer.add(toIdeal.normalize().mult(this.maxSpeed * speed));
        }

        // TACTICAL ATTACKING GUIDANCE
        if (teammates && teammates.tactics && teammates.tactics.runs) {
            steer.add(this.getTacticForce(teammates.tactics.runs, attackDir, canvasWidth, canvasHeight));
        }

        steer.add(this.avoidBorders(canvasWidth, canvasHeight));
        return steer.limit(this.maxForce);
    }

    dribble(ballPos, teammates, opponents, canvasWidth, canvasHeight, oppGoalPos, isBreakaway = false) {
        if (this.isKickingOff) return new Vector(0,0);

        this.isShielding = false;
        let desired = this.vel.copy();
        if (desired.mag() < 0.5) desired = this.lookDir.copy();
        
        let toGoal = Vector.sub(oppGoalPos, this.pos).normalize();

        if (isBreakaway) {
            this.isJuking = false;
            this.jukeCommitted = false;
            this.isSettling = false;
            let breakSpeedMult = 1.15;
            if (this.burstTimer > 0) breakSpeedMult = 1.3;

            desired = toGoal.copy().mult(this.maxSpeed * breakSpeedMult);
            desired.add(this.avoidBorders(canvasWidth, canvasHeight));
            return Vector.sub(desired, this.vel).limit(this.maxForce * 1.2);
        }
        
        let closestOpponent = null;
        let closestOppDist = Infinity;

        let leftSpace = 0;
        let rightSpace = 0;
        let leftDir = new Vector(toGoal.x * Math.cos(-0.6) - toGoal.y * Math.sin(-0.6), toGoal.x * Math.sin(-0.6) + toGoal.y * Math.cos(-0.6));
        let rightDir = new Vector(toGoal.x * Math.cos(0.6) - toGoal.y * Math.sin(0.6), toGoal.x * Math.sin(0.6) + toGoal.y * Math.cos(0.6));

        for (let opp of opponents) {
            if (opp.stunTimer > 0) continue; 
            let toOpp = Vector.sub(opp.pos, this.pos);
            let d = toOpp.mag();
            if (d < closestOppDist) {
                closestOppDist = d;
                closestOpponent = opp;
            }
            if (d < 250) {
                if (toOpp.dot(toGoal) > 0) {
                    if (toOpp.dot(leftDir) > 0) leftSpace -= (250 - d);
                    if (toOpp.dot(rightDir) > 0) rightSpace -= (250 - d);
                }
            }
        }

        let isContested = closestOpponent && closestOppDist < 60;
        let speedMult = 1.0; 

        if (this.iFrames > 0) {
            desired = toGoal.copy().mult(this.maxSpeed * 1.4); 
            desired.add(this.avoidBorders(canvasWidth, canvasHeight));
            return Vector.sub(desired, this.vel).limit(this.maxForce * 1.5);
        }

        let goalWeight = 0.75;
        desired = toGoal.copy().mult(goalWeight);

        if (leftSpace > rightSpace + 50) desired.add(leftDir.mult(0.65));
        else if (rightSpace > leftSpace + 50) desired.add(rightDir.mult(0.65));

        if (isContested) {
            speedMult = 0.5;
            this.isJuking = false;
            this.jukeCommitted = false;
            this.isShielding = true;
        } else if (closestOpponent && closestOppDist < 130) {
            let toOpponent = Vector.sub(closestOpponent.pos, this.pos);
            let facingDot = this.lookDir.dot(toOpponent.copy().normalize());

            if (facingDot > 0.5) {
                speedMult = 0.85; 
                this.jukeTimer--;
                if (this.jukeTimer <= 0) {
                    this.jukeTimer = 55 + Math.random() * 45;
                    if (!this.jukeCommitted || Math.random() < 0.45) {
                        this.jukeSide = Math.random() > 0.5 ? 1 : -1;
                    }
                    this.isJuking = true;
                    this.jukeCommitted = true;
                }

                let evadeDir = new Vector(-toOpponent.y * this.jukeSide, toOpponent.x * this.jukeSide).normalize();
                let urgency = Math.max(0, (130 - closestOppDist) / 130);
                desired.add(evadeDir.mult(urgency * 0.45));
            } else {
                this.isJuking = false;
                this.jukeCommitted = false;
            }
        } else {
            this.isJuking = false;
            this.jukeCommitted = false;
        }

        if (this.burstTimer > 0) {
            speedMult = 1.1; 
        } else if (this.isSettling) {
            speedMult = 0.6; 
        }

        if (this.stamina < 55 && !isContested) {
            let tiredness = Math.max(0, (55 - this.stamina) / 55);
            speedMult *= (1.0 - tiredness * 0.30); 
        }

        for (let tm of teammates) {
            if (tm === this) continue;
            let d = Vector.dist(this.pos, tm.pos);
            if (d < 80) { 
                let push = Vector.sub(this.pos, tm.pos).normalize().mult((80 - d) / 80);
                desired.add(push.mult(0.5)); 
            }
        }

        if (desired.mag() < 0.01) desired = toGoal.copy();
        
        desired.normalize().mult(this.maxSpeed * speedMult);
        desired.add(this.avoidBorders(canvasWidth, canvasHeight));

        let steer = Vector.sub(desired, this.vel);
        return steer.limit(this.maxForce * 0.9);
    }

    update(canvasWidth, canvasHeight) {
        let currentSpeed = this.vel.mag();
        let sprintThreshold = this.baseMaxSpeed * 0.82; 
        
        if (currentSpeed > sprintThreshold || this.burstTimer > 0) {
            let drain = this.staminaDrain * (this.burstTimer > 0 ? 1.8 : 1.0);
            this.stamina = Math.max(0, this.stamina - drain);
        } else {
            let regenMult = currentSpeed < 1.0 ? 1.5 : 1.0; 
            this.stamina = Math.min(100, this.stamina + this.staminaRegen * regenMult);
        }

        let fatigueMult = 1.0;
        if (this.stamina < 65) {
            fatigueMult = 0.60 + (this.stamina / 65) * 0.40;
        }
        if (this.stamina < 45) {
            this.burstTimer = 0; 
        }
        
        this.maxSpeed = this.baseMaxSpeed * fatigueMult;
        
        this.vel.add(this.acc);
        this.vel.limit(this.maxSpeed); 
        this.pos.add(this.vel);
        this.acc.mult(0); 

        if (this.vel.mag() > 0.5) {
            this.footPhase += this.vel.mag() * 0.12; 
        } else {
            this.footPhase *= 0.8; 
        }

        if (this.kickSwingTimer > 0) this.kickSwingTimer--;

        if (this.uiEventTimer > 0) {
            this.uiEventTimer--;
            if (this.uiEventTimer === 0) this.uiEvent = '';
        }
        if (this.iFrames > 0) this.iFrames--;
        
        if (this.burstTimer > 0) {
            this.burstTimer--;
        } else if (!this.isGK && this.stamina > 55 && Math.random() < 0.004) { 
            this.burstTimer = Math.floor(50 + Math.random() * 40);
        } else if (!this.isGK && this.stamina > 75 && Math.random() < 0.002) {
            this.burstTimer = Math.floor(40 + Math.random() * 30);
        }
        
        if (this.stunTimer > 0) {
            this.stunTimer--;
        } else if (this.duelAttempts < 5 && Math.random() < 0.02) {
            this.duelAttempts++;
        }

        if (this.lookTarget) {
            let desiredLook = Vector.sub(this.lookTarget, this.pos);
            if (desiredLook.mag() > 0.1) {
                desiredLook.normalize();
                let blend = this.isJuking ? 0.08 : 0.20; 
                this.lookDir.x += (desiredLook.x - this.lookDir.x) * blend;
                this.lookDir.y += (desiredLook.y - this.lookDir.y) * blend;
                this.lookDir.normalize();
            }
        }

        if (this.pos.x < this.radius) { this.pos.x = this.radius; this.vel.x *= -0.5; }
        if (this.pos.x > canvasWidth - this.radius) { this.pos.x = canvasWidth - this.radius; this.vel.x *= -0.5; }
        if (this.pos.y < this.radius) { this.pos.y = this.radius; this.vel.y *= -0.5; }
        if (this.pos.y > canvasHeight - this.radius) { this.pos.y = canvasHeight - this.radius; this.vel.y *= -0.5; }
    }

    drawFeet(ctx) {
        let perp = new Vector(-this.lookDir.y, this.lookDir.x).normalize();
        let footOffset = 7; 

        let baseForward = this.lookDir.copy().mult(10); 

        let lFootPos = Vector.add(this.pos, perp.copy().mult(-footOffset)).add(baseForward);
        let rFootPos = Vector.add(this.pos, perp.copy().mult(footOffset)).add(baseForward);

        let lSwing = Math.sin(this.footPhase) * 8;
        let rSwing = Math.sin(this.footPhase + Math.PI) * 8;

        if (this.kickSwingTimer > 0) {
            let progress = this.kickSwingTimer / 12; 
            let kickExt = progress * 16; 

            if (this.kickLeg === -1) lSwing = kickExt;
            else rSwing = kickExt;
        }

        lFootPos.add(this.lookDir.copy().mult(lSwing));
        rFootPos.add(this.lookDir.copy().mult(rSwing));

        let angle = Math.atan2(this.lookDir.y, this.lookDir.x);

        ctx.fillStyle = '#111111'; 
        
        ctx.save();
        ctx.translate(lFootPos.x, lFootPos.y);
        ctx.rotate(angle);
        ctx.fillRect(0, -3, 11, 6); 
        ctx.restore();

        ctx.save();
        ctx.translate(rFootPos.x, rFootPos.y);
        ctx.rotate(angle);
        ctx.fillRect(0, -3, 11, 6); 
        ctx.restore();
    }

    draw(ctx) {
        const x = this.pos.x, y = this.pos.y, r = this.radius;

        ctx.save();
        ctx.globalAlpha = 0.28;
        ctx.fillStyle = '#000000';
        ctx.beginPath();
        ctx.ellipse(x + 3, y + r * 0.7, r * 0.85, r * 0.35, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        if (this.isGK) {
            ctx.beginPath();
            ctx.arc(x, y, r + 5, 0, Math.PI * 2);
            ctx.strokeStyle = 'rgba(255, 230, 0, 0.7)';
            ctx.lineWidth = 3;
            ctx.stroke();
        }

        if (this.stunTimer > 0) {
            ctx.beginPath();
            ctx.arc(x, y, r + 4, 0, Math.PI * 2);
            let stunAlpha = 0.4 + Math.sin(this.stunTimer * 0.3) * 0.3;
            ctx.strokeStyle = `rgba(255, 80, 80, ${stunAlpha})`;
            ctx.lineWidth = 3;
            ctx.stroke();
        }

        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = this.color;
        ctx.fill();

        ctx.save();
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.clip();
        ctx.fillStyle = this.isGK ? 'rgba(255, 230, 0, 0.25)' : 'rgba(255,255,255,0.18)';
        ctx.fillRect(x - r, y - r * 0.28, r * 2, r * 0.56);
        ctx.restore();

        ctx.save();
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.clip();
        let shine = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, 0, x, y, r);
        shine.addColorStop(0, 'rgba(255,255,255,0.22)');
        shine.addColorStop(0.5, 'rgba(255,255,255,0)');
        ctx.fillStyle = shine;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
        ctx.restore();

        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.strokeStyle = this.isGK ? 'rgba(255,230,0,0.9)' : 'rgba(0,0,0,0.55)';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = 'rgba(0,0,0,0.7)';
        ctx.lineWidth = 2.5;
        ctx.font = `bold 13px "Barlow Condensed", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.strokeText(this.number, x, y + 1);
        ctx.fillText(this.number, x, y + 1);

        let dir = this.lookDir.copy().mult(r);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + dir.x, y + dir.y);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
        ctx.lineWidth = 2;
        ctx.stroke();

        if (this.iFrames > 0) {
            ctx.beginPath();
            ctx.arc(x, y, r + 6, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(0, 230, 118, ${this.iFrames / 30})`;
            ctx.lineWidth = 2;
            ctx.stroke();
        }

        ctx.font = 'bold 13px "Barlow Condensed", sans-serif';
        ctx.textAlign = 'center';
        let displayName = this.name.split(' ').pop(); 
        ctx.strokeStyle = 'rgba(0,0,0,0.75)';
        ctx.lineWidth = 2.5;
        ctx.strokeText(displayName.toUpperCase(), x, y - r - 15);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.97)';
        ctx.fillText(displayName.toUpperCase(), x, y - r - 15);

        if (this.injuryTimer > 0) {
            ctx.fillStyle = '#ff3d3d';
            ctx.beginPath(); ctx.arc(x, y - r - 25, 8, 0, Math.PI*2); ctx.fill();
            ctx.fillStyle = '#fff'; ctx.fillRect(x - 1, y - r - 29, 2, 8); ctx.fillRect(x - 4, y - r - 26, 8, 2);
        }

        let barW = 28;
        let barH = 3;
        let barX = x - barW / 2;
        let barY = y - r - 9;
        
        ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
        ctx.fillRect(barX, barY, barW, barH);
        
        let stamColor = this.stamina > 65 ? '#00e676' : (this.stamina > 30 ? '#FF851B' : '#FF4136');
        ctx.fillStyle = stamColor;
        ctx.fillRect(barX, barY, barW * (this.stamina / 100), barH);
    }
}