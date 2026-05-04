import { Vector } from './vector.js';

export class Ball {
    constructor(x, y) {
        this.pos = new Vector(x, y);
        this.vel = new Vector(0, 0);
        this.radius = 6;
        this.spin = 0; 
        this.isShot = false;
        this.history = [];
        this.iFrames = 0; // Simulates ball being in the air (Z-axis)
    }

    update(canvasWidth, canvasHeight) {
        // Airborne decrement
        if (this.iFrames > 0) this.iFrames--;

        // Magnus effect (Curve)
        if (Math.abs(this.spin) > 0.01) {
            let speed = this.vel.mag();
            let curveDir = new Vector(-this.vel.y, this.vel.x).normalize();
            let curveForce = curveDir.mult(this.spin * speed * 0.035);
            this.vel.add(curveForce);
            this.spin *= 0.98; 
        }

        this.pos.add(this.vel);
        this.vel.mult(0.985); // Grass friction

        if (this.vel.mag() > 2) {
            this.history.push(this.pos.copy());
            if (this.history.length > 8) this.history.shift();
        } else {
            if (this.history.length > 0) this.history.shift();
        }

        // Wall bounces
        if (this.pos.x < this.radius) { this.pos.x = this.radius; this.vel.x *= -0.6; }
        if (this.pos.x > canvasWidth - this.radius) { this.pos.x = canvasWidth - this.radius; this.vel.x *= -0.6; }
        if (this.pos.y < this.radius) { this.pos.y = this.radius; this.vel.y *= -0.6; }
        if (this.pos.y > canvasHeight - this.radius) { this.pos.y = canvasHeight - this.radius; this.vel.y *= -0.6; }
    }

    draw(ctx) {
        // Draw Trail
        if (this.history.length > 1) {
            ctx.beginPath();
            ctx.moveTo(this.history[0].x, this.history[0].y);
            for (let i = 1; i < this.history.length; i++) {
                ctx.lineTo(this.history[i].x, this.history[i].y);
            }
            // Trail is bright yellow if airborne/shot, otherwise faint white
            ctx.strokeStyle = (this.isShot || this.iFrames > 0) ? 'rgba(255, 215, 0, 0.6)' : 'rgba(255, 255, 255, 0.3)';
            ctx.lineWidth = 3;
            ctx.stroke();
        }

        ctx.save();
        
        // VISUAL CUE: Bright Yellow Glow for Aerial/IFrames or Power Shots
        if (this.iFrames > 0 || this.isShot) {
            ctx.shadowColor = '#FFDC00';
            ctx.shadowBlur = 20;
            ctx.fillStyle = '#FFFFFF';
            ctx.strokeStyle = '#FFDC00';
            ctx.lineWidth = 2;
        } else {
            ctx.shadowBlur = 0;
            ctx.fillStyle = '#EAEAEA';
            ctx.strokeStyle = '#000000';
            ctx.lineWidth = 1;
        }

        ctx.beginPath();
        ctx.arc(this.pos.x, this.pos.y, this.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Core highlight
        ctx.beginPath();
        ctx.arc(this.pos.x - 2, this.pos.y - 2, this.radius * 0.3, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
        ctx.fill();
        ctx.restore();
    }
}