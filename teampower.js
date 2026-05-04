export function getTeamStarRating(team) {
    let totalSpeed = 0, totalPass = 0, totalKick = 0, totalDribble = 0;
    for (let p of team.roster) {
        totalSpeed += p.stats.speed;
        totalPass += p.stats.passAcc;
        totalKick += p.stats.kickPow;
        totalDribble += p.stats.dribble;
    }
    
    let avgSpeed = totalSpeed / team.roster.length;
    let avgPass = totalPass / team.roster.length;
    let avgKick = totalKick / team.roster.length;
    let avgDribble = totalDribble / team.roster.length;

    let score = (avgSpeed / 5.5) * 0.3 + avgPass * 0.3 + (avgKick / 40) * 0.2 + avgDribble * 0.2;
    
    if (score > 0.85) return 5;
    if (score > 0.75) return 4;
    if (score > 0.6) return 3;
    if (score > 0.45) return 2;
    return 1;
}

export function renderStars(count) {
    return '★'.repeat(count) + '☆'.repeat(5 - count);
}

export function getPowerLabel(stars) {
    if (stars === 5) return { text: "WORLD CLASS", color: "#b967ff" };
    if (stars === 4) return { text: "ELITE", color: "#00e676" };
    if (stars === 3) return { text: "PRO", color: "#2ECC40" };
    if (stars === 2) return { text: "AMATEUR", color: "#FF851B" };
    return { text: "ROOKIE", color: "#AAAAAA" };
}

// NEW: Calculate a 0-99 Overall Rating based on raw stats
export function calculatePlayerOVR(stats) {
    // Base max speed is ~5.5, passAcc ~1.0, kickPow ~40, dribble ~1.0, reaction ~25
    let spdScore = (stats.speed / 5.5) * 100;
    let passScore = stats.passAcc * 100;
    let kickScore = (stats.kickPow / 40) * 100;
    let dribScore = stats.dribble * 100;
    let reactScore = (stats.reaction / 25) * 100;

    let rawOvr = (spdScore * 0.25) + (passScore * 0.25) + (kickScore * 0.15) + (dribScore * 0.25) + (reactScore * 0.1);
    return Math.min(99, Math.max(40, Math.floor(rawOvr)));
}

// NEW: Calculate market value exponentially based on OVR (Returns string in Millions)
export function calculatePlayerValue(ovr) {
    let base = 0.05; 
    let multiplier = Math.pow(1.13, ovr - 40); 
    let value = base * multiplier;
    
    // Format clearly
    if (value < 1.0) return (Math.round(value * 10) / 10).toFixed(1);
    return Math.round(value).toFixed(1);
}

// NEW: Starting budget in Millions based on Club Star Rating
export function calculateTeamBudget(stars) {
    const budgets = {
        1: 2.0,   // Rookie: €2.0M
        2: 8.0,   // Amateur: €8.0M
        3: 25.0,  // Pro: €25.0M
        4: 65.0,  // Elite: €65.0M
        5: 150.0  // World Class: €150.0M
    };
    return budgets[stars] || 5.0;
}