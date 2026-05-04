

export class ReplayManager {
    constructor(maxFrames = 600) { 
        this.maxFrames = maxFrames;
        this.frames = [];
        this.isReplaying = false;
        this.currentFrameIdx = 0;
        this.pendingShot = null;
        this.shotFrameIdx = -1;
        this.goalFrameIdx = -1;
        this.activeShotData = null;
        this.lastValidFrame = null;
    }

    recordFrame(ball, players) {
        if (this.isReplaying) return;
        
        const frame = {
            ball: { 
                x: ball.pos.x, 
                y: ball.pos.y, 
                isShot: ball.isShot, 
                history: ball.history.map(v => v.copy()) 
            },
            players: players.map(p => ({
                x: p.pos.x, 
                y: p.pos.y, 
                lookX: p.lookDir.x, 
                lookY: p.lookDir.y,
                stunTimer: p.stunTimer, 
                iFrames: p.iFrames,
                kickSwingTimer: p.kickSwingTimer, 
                kickLeg: p.kickLeg, 
                footPhase: p.footPhase,
                stamina: p.stamina
            }))
        };

        if (this.pendingShot) {
            frame.shotData = this.pendingShot;
            this.pendingShot = null;
        }
        
        this.frames.push(frame);
        
        if (this.frames.length > this.maxFrames) {
            this.frames.shift();
            if (this.shotFrameIdx > -1) this.shotFrameIdx--;
            if (this.goalFrameIdx > -1) this.goalFrameIdx--;
        }
    }

    registerShot(pos, dir, accuracy, power, dist) {
        this.pendingShot = {
            pos: pos.copy(),
            dir: dir.copy(),
            accuracy: accuracy,
            power: power,
            dist: dist,
            speedKmH: Math.floor(power * 6.5) 
        };
    }

    // Scrub the most recent shot from the buffer (called when GK saves)
    invalidateLastShot() {
        for (let i = this.frames.length - 1; i >= Math.max(0, this.frames.length - 150); i--) {
            if (this.frames[i].shotData) {
                this.frames[i].shotData = null;
            }
        }
        this.pendingShot = null;
    }
    
    markGoalFrame() {
        this.goalFrameIdx = this.frames.length - 1;
    }

    startReplay() {
        this.isReplaying = true;
        this.currentFrameIdx = 0;
        this.activeShotData = null;
        this.shotFrameIdx = -1;

        if (this.goalFrameIdx !== -1) {
            // Only associate a shot cone if it was directly responsible for the goal 
            // (Looking backwards no more than ~2.5 seconds / 150 frames)
            for (let i = this.goalFrameIdx; i >= Math.max(0, this.goalFrameIdx - 150); i--) {
                if (this.frames[i].shotData) {
                    this.shotFrameIdx = i;
                    this.activeShotData = this.frames[i].shotData;
                    break;
                }
            }
        }
    }

    getPlaybackFrame(speed = 1.0) {
        if (!this.isReplaying) return null;
        if (this.currentFrameIdx >= this.frames.length - 1) return null;
        
        let idx = Math.floor(this.currentFrameIdx);
        let nextIdx = Math.min(idx + 1, this.frames.length - 1);
        let t = this.currentFrameIdx - idx;
        
        let f1 = this.frames[idx];
        let f2 = this.frames[nextIdx];
        
        this.currentFrameIdx += speed;
        
        return this.interpolateFrames(f1, f2, t);
    }

    interpolateFrames(f1, f2, t) {
        return {
            ball: {
                x: f1.ball.x + (f2.ball.x - f1.ball.x) * t,
                y: f1.ball.y + (f2.ball.y - f1.ball.y) * t,
                isShot: f1.ball.isShot,
                history: f1.ball.history 
            },
            players: f1.players.map((p1, i) => {
                let p2 = f2.players[i];
                return {
                    x: p1.x + (p2.x - p1.x) * t,
                    y: p1.y + (p2.y - p1.y) * t,
                    lookX: p1.lookX + (p2.lookX - p1.lookX) * t,
                    lookY: p1.lookY + (p2.lookY - p1.lookY) * t,
                    stunTimer: p1.stunTimer,
                    iFrames: p1.iFrames,
                    kickSwingTimer: p1.kickSwingTimer, 
                    kickLeg: p1.kickLeg,
                    footPhase: p1.footPhase + (p2.footPhase - p1.footPhase) * t,
                    stamina: p1.stamina + (p2.stamina - p1.stamina) * t
                };
            })
        };
    }
    
    clear() {
        this.frames = [];
        this.isReplaying = false;
        this.lastValidFrame = null;
        this.pendingShot = null;
        this.shotFrameIdx = -1;
        this.goalFrameIdx = -1;
    }
}