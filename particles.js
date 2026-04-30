export class ParticleManager {
    constructor() {
        this.particles = [];
    }

    emit(x, y, color, speedScale, baseSize, count, maxLife, type = 'normal') {
        for (let i = 0; i < count; i++) {
            let angle = Math.random() * Math.PI * 2;
            let speed = Math.random() * speedScale;
            this.particles.push({
                x: x, 
                y: y,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                color: color,
                size: baseSize * (0.5 + Math.random() * 0.8),
                life: maxLife,
                maxLife: maxLife,
                type: type
            });
        }
    }

    updateAndDraw(ctx) {
        for (let i = this.particles.length - 1; i >= 0; i--) {
            let p = this.particles[i];
            
            p.x += p.vx;
            p.y += p.vy;
            p.life--;

            // Behavior based on particle type
            if (p.type === 'normal') {
                p.vx *= 0.92; 
                p.vy *= 0.92;
            } else if (p.type === 'sparks') {
                p.vy += 0.1; // Gravity
                p.vx *= 0.95;
                p.size *= 0.95; // Shrink
            } else if (p.type === 'firework') {
                p.vy += 0.05; // Light gravity
                p.vx *= 0.98;
                p.vy *= 0.98;
            } else if (p.type === 'dust') {
                p.size += 0.15; // Plume expands
                p.vx *= 0.85;
                p.vy *= 0.85;
            } else if (p.type === 'stars') {
                p.vy -= 0.05; // Float upwards
                p.vx *= 0.9;
            }

            if (p.life <= 0 || p.size <= 0.1) {
                this.particles.splice(i, 1);
                continue;
            }

            // Draw
            let alpha = p.life / p.maxLife;
            ctx.globalAlpha = alpha;
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.globalAlpha = 1.0;
    }
}

export const pm = new ParticleManager();