

import { calculatePlayerOVR, calculatePlayerValue } from './teampower.js';

export let transferList = [];
export let userBudget = 0;

export function initMarket(initialBudget) {
    userBudget = initialBudget;
}

export function awardMatchMoney(result) {
    let earnings = 0;
    if (result === 'W') earnings = 1.2;      // Win Bonus + Tickets
    else if (result === 'D') earnings = 0.5; // Draw + Tickets
    else earnings = 0.2;                     // Base Ticket Sales
    
    userBudget += earnings;
    return earnings;
}

export function awardSeasonPrize(tier, finalPosition) {
    let basePool = tier === 1 ? 80.0 : (tier === 2 ? 30.0 : 10.0);
    let positionMultiplier = Math.max(0.1, 1.1 - (finalPosition * 0.08));
    let prize = basePool * positionMultiplier;
    userBudget += prize;
    return prize;
}

export function refreshMarket(worldLeagues, userTeamRef) {
    transferList = [];
    let allAiTeams = [];
    
    worldLeagues.forEach(league => {
        allAiTeams.push(...league.teams.filter(t => t !== userTeamRef));
    });

    for(let i = 0; i < 14; i++) {
        let rTeam = allAiTeams[Math.floor(Math.random() * allAiTeams.length)];
        let rPlayerIdx = Math.floor(Math.random() * (rTeam.roster.length - 1)) + 1;
        let player = rTeam.roster[rPlayerIdx];
        
        let ovr = calculatePlayerOVR(player.stats);
        let baseValue = parseFloat(calculatePlayerValue(ovr));
        let price = baseValue * (0.85 + Math.random() * 0.3);
        price = Math.max(0.1, Math.round(price * 10) / 10);

        let leagueName = worldLeagues.find(l => l.teams.includes(rTeam))?.name || "Unknown";

        transferList.push({ player, sourceTeam: rTeam, leagueName, ovr, price });
    }
    
    transferList.sort((a, b) => b.ovr - a.ovr);
}

export function executeTransfer(userTeam, replaceIndex, marketItem) {
    let sellingPlayer = userTeam.roster[replaceIndex];
    let sellOvr = calculatePlayerOVR(sellingPlayer.stats);
    let sellValue = parseFloat(calculatePlayerValue(sellOvr)) * 0.75; 
    sellValue = Math.round(sellValue * 10) / 10;

    let netCost = marketItem.price - sellValue;
    
    if (userBudget >= netCost) {
        userBudget -= netCost;
        
        userTeam.roster[replaceIndex] = marketItem.player;
        let aiRosterIdx = marketItem.sourceTeam.roster.indexOf(marketItem.player);
        marketItem.sourceTeam.roster[aiRosterIdx] = sellingPlayer;

        transferList = transferList.filter(item => item !== marketItem);
        return true;
    }
    return false;
}

// NEW: Simulates a background transfer between two AI teams for world building
export function simulateAITransfer(worldLeagues, userTeamRef) {
    let allAiTeams = [];
    worldLeagues.forEach(l => allAiTeams.push(...l.teams.filter(t => t !== userTeamRef)));
    
    let teamA = allAiTeams[Math.floor(Math.random() * allAiTeams.length)];
    let teamB = allAiTeams[Math.floor(Math.random() * allAiTeams.length)];
    
    if (teamA === teamB) return null;

    // Pick a random starting outfield player from teamA
    let pIdxA = Math.floor(Math.random() * 5) + 1; 
    let playerA = teamA.roster[pIdxA];

    // Pick a random player to swap from teamB
    let pIdxB = Math.floor(Math.random() * 5) + 1;
    let playerB = teamB.roster[pIdxB];

    // Execute swap
    teamA.roster[pIdxA] = playerB;
    teamB.roster[pIdxB] = playerA;

    return { player: playerA, from: teamA, to: teamB };
}