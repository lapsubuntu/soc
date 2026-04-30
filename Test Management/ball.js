import { Vector } from './vector.js';

export class Ball {
    constructor(x, y) {
        this.pos = new Vector(x, y);
        this.vel = new Vector(0, 0);
        this.acc = new Vector(0, 0);
        this.radius = 6;
        this.friction = 0.96;
        
        this.isShot = false;
        this.spin = 0; 
        
        this.history = [];
    }

    update(canvasWidth, canvasHeight) {
        // Tapered Trail History
        if (this.vel.mag() > 1.5) {
            this.history.push(this.pos.copy());
            if (this.history.length > 12) this.history.shift();
        } else if (this.history.length > 0) {
            this.history.shift(); 
        }

        // Curve (Magnus Effect)
        if (Math.abs(this.spin) > 0.01) {
            let speed = this.vel.mag();
            if (speed > 2) { 
                let perp = new Vector(-this.vel.y, this.vel.x).normalize();
                this.vel.add(perp.mult(this.spin));
                this.spin *= 0.98; 
            } else {
                this.spin = 0;
            }
        }

        this.vel.add(this.acc);
        this.pos.add(this.vel);
        this.vel.mult(this.friction); 
        this.acc.mult(0);

        let goalHalfWidth = 70;
        let inLeftGoal = this.pos.y > canvasHeight / 2 - goalHalfWidth && this.pos.y < canvasHeight / 2 + goalHalfWidth && this.pos.x < this.radius + 5;
        let inRightGoal = this.pos.y > canvasHeight / 2 - goalHalfWidth && this.pos.y < canvasHeight / 2 + goalHalfWidth && this.pos.x > canvasWidth - this.radius - 5;

        if (this.pos.x < this.radius && !inLeftGoal) { 
            this.pos.x = this.radius; this.vel.x *= -0.8; this.spin *= -0.5; 
        }
        if (this.pos.x > canvasWidth - this.radius && !inRightGoal) { 
            this.pos.x = canvasWidth - this.radius; this.vel.x *= -0.8; this.spin *= -0.5;
        }
        if (this.pos.y < this.radius) { 
            this.pos.y = this.radius; this.vel.y *= -0.8; this.spin *= -0.5;
        }
        if (this.pos.y > canvasHeight - this.radius) { 
            this.pos.y = canvasHeight - this.radius; this.vel.y *= -0.8; this.spin *= -0.5;
        }
        
        if (this.vel.mag() < 1.0) this.isShot = false;
    }

    draw(ctx) {
        // Draw Tapered Glowing Trail
        if (this.history.length > 1) {
            for (let i = 0; i < this.history.length - 1; i++) {
                ctx.beginPath();
                ctx.moveTo(this.history[i].x, this.history[i].y);
                ctx.lineTo(this.history[i+1].x, this.history[i+1].y);
                let alpha = (i / this.history.length) * (this.isShot ? 0.8 : 0.4);
                ctx.strokeStyle = this.isShot ? `rgba(255, 215, 0, ${alpha})` : `rgba(255, 255, 255, ${alpha})`;
                ctx.lineWidth = (i / this.history.length) * this.radius * 1.8;
                ctx.lineCap = 'round';
                ctx.stroke();
                ctx.closePath();
            }
        }

        // Draw Ball Glow (if shot)
        if (this.isShot) {
            ctx.beginPath();
            ctx.arc(this.pos.x, this.pos.y, this.radius + 3, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(255, 215, 0, 0.4)';
            ctx.fill();
            ctx.closePath();
        }

        // Draw Core Ball
        ctx.beginPath();
        ctx.arc(this.pos.x, this.pos.y, this.radius, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.closePath();
    }
}