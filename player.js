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

        // Base Stats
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
            defStyle: ['Tight', 'Zonal', 'Interceptor'][Math.floor(Math.random() * 3)]
        };
        
        this.phaseValue = phaseValue !== null ? phaseValue : Math.floor(40 + Math.random() * 20); 
        this.effStats = {}; 
        this.updateEffectiveStats(); 

        this.matchStats = { passes: 0, shots: 0, tackles: 0, lostBalls: 0, rating: 6.0 };
        
        this.role = isGK ? 'Goalkeeper' : 'Support'; 
        this.wingerSide = 1;   
        
        this.jukeTimer = 0;
        this.jukeSide = 1; 
        this.isJuking = false;
        
        this.isShielding = false;
        this.iFrames = 0; 
        this.dribbleCooldown = 0;
        this.stunTimer = 0; 
        
        this.markErrorOffset = new Vector(0, 0);
        this.markErrorTimer = 0;
        this.blockedTimer = 0;
        this.runTimer = 0;
        this.runTarget = null;

        this.gkErrorOffset = 0;
        this.gkErrorTimer = 0;

        this.uiEvent = '';
        this.uiEventTimer = 0;
    }

    updateEffectiveStats() {
        let phaseMod = 0.8 + (this.phaseValue / 100) * 0.4; 
        
        this.effStats = {
            speed: Math.min(5.5, this.stats.speed * phaseMod),
            aoc: this.stats.aoc * phaseMod,
            passAcc: Math.min(1.0, this.stats.passAcc * phaseMod),
            passPow: this.stats.passPow * phaseMod,
            kickAcc: Math.min(1.0, this.stats.kickAcc * phaseMod),
            kickPow: this.stats.kickPow * phaseMod,
            dribble: Math.min(1.0, this.stats.dribble * phaseMod), 
            confidence: Math.min(1.0, this.stats.confidence * phaseMod),
            reaction: Math.max(5, this.stats.reaction / phaseMod), 
            aggression: Math.min(1.0, this.stats.aggression * phaseMod),
            defStyle: this.stats.defStyle
        };
        
        this.maxSpeed = this.isGK ? 4.8 : this.effStats.speed; 
        this.aoc = this.isGK ? 45 : this.effStats.aoc;
        this.maxForce = 0.2; 
    }

    triggerUIEvent(type) {
        this.uiEvent = type;
        this.uiEventTimer = 60; 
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

    seek(target) {
        let desired = Vector.sub(target, this.pos);
        desired.normalize().mult(this.maxSpeed);
        let steer = Vector.sub(desired, this.vel);
        steer.limit(this.maxForce);
        return steer;
    }

    arrive(target, slowRadius = 50) {
        let desired = Vector.sub(target, this.pos);
        let dist = desired.mag();
        desired.normalize();
        
        if (dist < slowRadius) desired.mult(this.maxSpeed * (dist / slowRadius));
        else desired.mult(this.maxSpeed);
        
        let steer = Vector.sub(desired, this.vel);
        steer.limit(this.maxForce);
        return steer;
    }

    pursue(ball, canvasWidth, canvasHeight) {
        let toBall = Vector.sub(ball.pos, this.pos);
        let dist = toBall.mag();
        let t = dist / this.maxSpeed; 
        
        let f = 0.97;
        let frictionMultiplier = (1 - Math.pow(f, t)) / (1 - f);
        
        let futurePos = Vector.add(ball.pos, ball.vel.copy().mult(frictionMultiplier));
        
        futurePos.x = Math.max(this.radius, Math.min(canvasWidth - this.radius, futurePos.x));
        futurePos.y = Math.max(this.radius, Math.min(canvasHeight - this.radius, futurePos.y));

        return this.seek(futurePos);
    }

    defendGoal(ball, myGoalPos) {
        let interceptTarget = new Vector(myGoalPos.x + (myGoalPos.x > 600 ? -30 : 30), myGoalPos.y);

        if (ball.isShot && ball.vel.mag() > 2) {
            let maxTravelX = ball.vel.x / 0.03; 
            let distToGoalX = myGoalPos.x - ball.pos.x;
            
            if (Math.abs(maxTravelX) >= Math.abs(distToGoalX)) {
                let t = Math.abs(distToGoalX) / Math.abs(ball.vel.x);
                let f = 0.97;
                let yMultiplier = (1 - Math.pow(f, t)) / (1 - f);
                
                let predictedY = ball.pos.y + (ball.vel.y * yMultiplier);
                
                this.gkErrorTimer++;
                if (this.gkErrorTimer > 15) {
                    this.gkErrorTimer = 0;
                    let errorSeverity = (1 - (this.effStats.speed / 5.0)) * 50; 
                    this.gkErrorOffset = (Math.random() - 0.5) * errorSeverity;
                }
                
                predictedY += this.gkErrorOffset;
                predictedY = Math.max(myGoalPos.y - 60, Math.min(myGoalPos.y + 60, predictedY)); 
                interceptTarget.y = predictedY;
                
                let distToBall = Vector.dist(this.pos, ball.pos);
                if (distToBall < 180) {
                    return this.pursue(ball, 1600, 900); 
                }
            }
        } else {
            let toBall = Vector.sub(ball.pos, myGoalPos);
            let standDist = Math.max(20, Math.min(80, toBall.mag() * 0.2));
            interceptTarget = Vector.add(myGoalPos, toBall.normalize().mult(standDist));
            
            if (Vector.dist(myGoalPos, ball.pos) < 200 && ball.vel.mag() < 3) {
                return this.seek(ball.pos);
            }
        }
        
        return this.arrive(interceptTarget, 40);
    }

    press(ball, owner, myGoalPos) {
        if (!owner) return this.seek(ball.pos);

        let distToTarget = Vector.dist(this.pos, owner.pos);
        if (owner.isJuking && distToTarget < 90 && this.stunTimer === 0) {
            if (Math.random() > 0.4) {
                this.stunTimer = this.effStats.reaction;
            }
        }

        if (this.stunTimer > 0) {
            this.stunTimer--;
            this.maxForce = 0.05; 
            this.maxSpeed = this.effStats.speed * 0.5; 
        } else {
            this.maxForce = 0.2;
            this.maxSpeed = this.isGK ? 4.8 : this.effStats.speed;
        }

        let distToGoal = Vector.dist(owner.pos, myGoalPos);
        let urgency = Math.max(0, Math.min(1, (800 - distToGoal) / 500)); 
        
        let containDist = 30 + (1 - this.effStats.aggression) * 80;
        containDist *= (1 - (urgency * 0.8)); 

        let toGoal = Vector.sub(myGoalPos, owner.pos).normalize();
        let blockPos;

        if (this.effStats.defStyle === 'Tight') {
            let sweetSpotDist = owner.radius + 15;
            blockPos = Vector.add(owner.pos, owner.lookDir.copy().mult(sweetSpotDist));
        } else if (this.effStats.defStyle === 'Zonal') {
            blockPos = Vector.add(owner.pos, toGoal.mult(containDist * 1.5));
        } else {
            blockPos = Vector.add(owner.pos, toGoal.mult(containDist));
        }
        
        return this.arrive(blockPos, 60);
    }

    mark(target, ball, myGoalPos, canvasWidth, canvasHeight) {
        let targetPos = target.pos;

        let distToTarget = Vector.dist(this.pos, targetPos);
        if (target.isJuking && distToTarget < 90 && this.stunTimer === 0) {
            if (Math.random() > 0.4) {
                this.stunTimer = this.effStats.reaction;
            }
        }

        if (this.stunTimer > 0) {
            this.stunTimer--;
            this.maxForce = 0.05; 
            this.maxSpeed = this.effStats.speed * 0.5;
        } else {
            this.maxForce = 0.2;
            this.maxSpeed = this.isGK ? 4.8 : this.effStats.speed;
        }

        let distToGoal = Vector.dist(targetPos, myGoalPos);
        let urgency = Math.max(0, Math.min(1, (800 - distToGoal) / 500)); 
        let containDist = 40 + (1 - this.effStats.aggression) * 60;
        containDist *= (1 - (urgency * 0.6));

        let idealPos;
        let toGoal = Vector.sub(myGoalPos, targetPos).normalize();

        if (this.effStats.defStyle === 'Tight') {
            idealPos = Vector.add(targetPos, toGoal.mult(containDist));
        } else if (this.effStats.defStyle === 'Zonal') {
            idealPos = Vector.add(targetPos, toGoal.mult(containDist * 2)); 
        } else { 
            let toBall = Vector.sub(ball.pos, targetPos);
            let markDist = Math.min(toBall.mag() * 0.4, 100); 
            idealPos = Vector.add(targetPos, toBall.normalize().mult(markDist));
        }

        this.markErrorTimer++;
        if (this.markErrorTimer > 40) { 
            this.markErrorTimer = 0;
            let errorAngle = Math.random() * Math.PI * 2;
            let errorRadius = Math.random() * 30; 
            this.markErrorOffset = new Vector(Math.cos(errorAngle), Math.sin(errorAngle)).mult(errorRadius);
        }

        idealPos.add(this.markErrorOffset);
        let steer = this.arrive(idealPos, 40);
        steer.add(this.avoidBorders(canvasWidth, canvasHeight));
        return steer.limit(this.maxForce);
    }

    trackBack(myGoalPos, ball, canvasWidth, canvasHeight) {
        let dirFromGoal = myGoalPos.x === 0 ? 1 : -1; 
        
        let defX = myGoalPos.x;
        if (this.role === 'Support') defX += dirFromGoal * (canvasWidth * 0.15); 
        else if (this.role === 'Winger') defX += dirFromGoal * (canvasWidth * 0.30); 
        else if (this.role === 'Striker') defX += dirFromGoal * (canvasWidth * 0.45); 

        let defY = ball.pos.y;
        if (this.role === 'Winger') defY = this.wingerSide > 0 ? canvasHeight - 200 : 200;
        else if (this.role === 'Support') defY = canvasHeight / 2 + (ball.pos.y - canvasHeight / 2) * 0.3; 

        let idealPos = new Vector(defX, defY);

        let ballDistFromGoal = Math.abs(ball.pos.x - myGoalPos.x);
        let idealDistFromGoal = Math.abs(idealPos.x - myGoalPos.x);

        if (idealDistFromGoal > ballDistFromGoal - 50) {
            idealPos.x = ball.pos.x - dirFromGoal * 60; 
        }

        if (this.effStats.defStyle === 'Interceptor') {
            idealPos.x += dirFromGoal * 40;
        }

        let steer = this.arrive(idealPos, 60);
        steer.add(this.avoidBorders(canvasWidth, canvasHeight));
        return steer.limit(this.maxForce);
    }

    // FIXED: Formations are permanently anchored to the goal direction, ensuring reliable attacking shapes
    getOpen(owner, opponents, canvasWidth, canvasHeight, oppGoalPos, attackDir, formationSlot) {
        this.isJuking = false; 

        let steer = new Vector(0, 0);
        let ballPos = owner.pos || owner; 
        
        // AttackDir (1 or -1) ensures the shape always faces the opponent's goal
        let baseAngle = attackDir === 1 ? 0 : Math.PI;
        let slotAngle = baseAngle + formationSlot.angle;
        
        let idealPos = new Vector(
            ballPos.x + Math.cos(slotAngle) * formationSlot.dist,
            ballPos.y + Math.sin(slotAngle) * formationSlot.dist
        );

        // Positional constraints based on role
        if (this.role === 'Striker') {
            idealPos.x = oppGoalPos.x - attackDir * 200; 
            idealPos.y = canvasHeight / 2; 
        } else if (this.role === 'Winger') {
            idealPos.x = ballPos.x + attackDir * 200; 
            idealPos.y = this.wingerSide > 0 ? canvasHeight - 150 : 150; 
        } else if (this.role === 'Support') {
            idealPos.x = ballPos.x - attackDir * 120;
        }

        let toMe = Vector.sub(this.pos, ballPos);
        let distToMe = toMe.mag();
        let dirToMe = toMe.copy().normalize();
        
        let avoidForce = new Vector(0, 0);
        let laneBlocked = false;
        let closestOppDist = Infinity;
        let closestOpp = null;

        for (let opp of opponents) {
            let d = Vector.dist(this.pos, opp.pos);
            if (d < closestOppDist) { closestOppDist = d; closestOpp = opp; }
            if (d < 120) {
                let diff = Vector.sub(this.pos, opp.pos);
                avoidForce.add(diff.normalize().mult(this.maxSpeed * (120 - d) / 120));
            }

            let toOpp = Vector.sub(opp.pos, ballPos);
            let proj = toOpp.dot(dirToMe);
            if (proj > 0 && proj < distToMe) {
                let closestPointOnLine = Vector.add(ballPos, dirToMe.copy().mult(proj));
                if (Vector.dist(opp.pos, closestPointOnLine) < 60) {
                    laneBlocked = true;
                    let pushDir = Vector.sub(closestPointOnLine, opp.pos);
                    if (pushDir.mag() < 0.1) pushDir = new Vector(-dirToMe.y, dirToMe.x); 
                    avoidForce.add(pushDir.normalize().mult(this.maxSpeed * 1.5)); 
                }
            }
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
            let steer = this.seek(this.runTarget);
            steer.add(avoidForce);
            steer.add(this.avoidBorders(canvasWidth, canvasHeight));
            return steer.limit(this.maxForce);
        }

        steer.add(avoidForce);

        let toIdeal = Vector.sub(idealPos, this.pos);
        if (toIdeal.mag() > 20) { 
            let speed = this.maxSpeed * 0.85;
            steer.add(toIdeal.normalize().mult(speed));
        }

        steer.add(this.avoidBorders(canvasWidth, canvasHeight));
        return steer.limit(this.maxForce);
    }

    // FIXED: Beautiful combination of goal-drive, smooth juking, and stat-based immunity bursts
    dribble(ballPos, opponents, canvasWidth, canvasHeight, oppGoalPos) {
        this.isShielding = false;
        let desired = this.vel.copy();
        if (desired.mag() < 0.5) desired = this.lookDir.copy();
        
        let toGoal = Vector.sub(oppGoalPos, this.pos).normalize();
        
        let closestOpponent = null;
        let closestOppDist = Infinity;

        for (let opp of opponents) {
            let d = Vector.dist(this.pos, opp.pos);
            if (d < closestOppDist) {
                closestOppDist = d;
                closestOpponent = opp;
            }
        }

        // Immunity sprint
        if (this.iFrames > 0) {
            desired = toGoal.mult(this.maxSpeed * 1.5); 
            desired.add(this.avoidBorders(canvasWidth, canvasHeight));
            return Vector.sub(desired, this.vel).limit(this.maxForce * 1.5);
        }

        // Stat-based Dribble Check
        if (closestOpponent && closestOppDist < 80) {
            let toOpponent = Vector.sub(closestOpponent.pos, this.pos);
            
            if (this.dribbleCooldown === 0) {
                if (Math.random() < this.effStats.dribble * 0.8) {
                    this.iFrames = 30; 
                    this.dribbleCooldown = 150; 
                    
                    let evadeDir = new Vector(-toOpponent.y, toOpponent.x).normalize();
                    if (Math.random() > 0.5) evadeDir.mult(-1);
                    
                    desired = Vector.add(toGoal, evadeDir).normalize().mult(this.maxSpeed * 1.5);
                    this.triggerUIEvent('rating-up');
                    return Vector.sub(desired, this.vel).limit(this.maxForce * 2);
                } else {
                    this.dribbleCooldown = 90; 
                }
            }
            
            if (this.iFrames === 0) {
                this.isShielding = true;
                // Don't reverse direction, let the juke logic below handle evasion while guarding the ball
            }
        }

        // Goal drive + Smooth Juke
        desired.add(toGoal.mult(0.8)); 
        desired.normalize().mult(this.maxSpeed);

        if (closestOpponent && closestOppDist < 160) {
            let toOpponent = Vector.sub(closestOpponent.pos, this.pos);
            let facingDot = this.lookDir.dot(toOpponent.copy().normalize());

            if (facingDot > 0.2) { 
                this.jukeTimer--;
                if (this.jukeTimer <= 0) {
                    this.jukeTimer = 40 + Math.random() * 40; 
                    this.jukeSide = Math.random() > 0.5 ? 1 : -1;
                    this.isJuking = true; 
                }

                let evadeDir = new Vector(-toOpponent.y * this.jukeSide, toOpponent.x * this.jukeSide).normalize();
                let urgency = Math.max(0, 160 - closestOppDist) / 160; 
                
                evadeDir.mult(this.maxSpeed * urgency * 1.5); 
                desired.add(evadeDir);
            } else {
                this.isJuking = false;
            }
        } else {
            this.isJuking = false;
        }

        desired.normalize().mult(this.maxSpeed);
        desired.add(this.avoidBorders(canvasWidth, canvasHeight)).normalize().mult(this.maxSpeed);

        return Vector.sub(desired, this.vel).limit(this.maxForce);
    }

    update(canvasWidth, canvasHeight) {
        this.vel.add(this.acc);
        this.vel.limit(this.maxSpeed);
        this.pos.add(this.vel);
        this.acc.mult(0); 

        if (this.uiEventTimer > 0) {
            this.uiEventTimer--;
            if (this.uiEventTimer === 0) this.uiEvent = '';
        }
        if (this.iFrames > 0) this.iFrames--;
        if (this.dribbleCooldown > 0) this.dribbleCooldown--;

        if (this.lookTarget) {
            let desiredLook = Vector.sub(this.lookTarget, this.pos);
            if (desiredLook.mag() > 0.1) {
                desiredLook.normalize();
                this.lookDir.x += (desiredLook.x - this.lookDir.x) * 0.15;
                this.lookDir.y += (desiredLook.y - this.lookDir.y) * 0.15;
                this.lookDir.normalize();
            }
        }

        if (this.pos.x < this.radius) { this.pos.x = this.radius; this.vel.x *= -0.5; }
        if (this.pos.x > canvasWidth - this.radius) { this.pos.x = canvasWidth - this.radius; this.vel.x *= -0.5; }
        if (this.pos.y < this.radius) { this.pos.y = this.radius; this.vel.y *= -0.5; }
        if (this.pos.y > canvasHeight - this.radius) { this.pos.y = canvasHeight - this.radius; this.vel.y *= -0.5; }
    }

    draw(ctx) {
        ctx.beginPath();
        ctx.arc(this.pos.x, this.pos.y, this.radius, 0, Math.PI * 2);
        ctx.fillStyle = this.color;
        ctx.fill();
        ctx.strokeStyle = this.isGK ? '#FFFF00' : 'rgba(0,0,0,0.5)';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.closePath();
        
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 2;
        ctx.font = 'bold 14px Arial';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.strokeText(this.number, this.pos.x, this.pos.y + 1);
        ctx.fillText(this.number, this.pos.x, this.pos.y + 1);

        let dir = this.lookDir.copy().mult(this.radius);
        ctx.beginPath();
        ctx.moveTo(this.pos.x, this.pos.y);
        ctx.lineTo(this.pos.x + dir.x, this.pos.y + dir.y);
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.closePath();
    }
}