

export let worldLeagues = [];
let teamGenerator = null;

// Initialize a 3-Tier domestic pyramid + 4 parallel foreign top-flights
export function initWorld(userTeam, generateTeamFn) {
    teamGenerator = generateTeamFn;
    
    worldLeagues = [
        { id: 'dom_1', name: "Division 1", region: "Domestic", tier: 1, teams: [], results: [] },
        { id: 'dom_2', name: "Division 2", region: "Domestic", tier: 2, teams: [], results: [] },
        { id: 'dom_3', name: "Division 3", region: "Domestic", tier: 3, teams: [userTeam], results: [] },
        
        { id: 'for_1', name: "Premier League", region: "Foreign", tier: 1, teams: [], results: [] },
        { id: 'for_2', name: "La Liga", region: "Foreign", tier: 1, teams: [], results: [] },
        { id: 'for_3', name: "Serie A", region: "Foreign", tier: 1, teams: [], results: [] },
        { id: 'for_4', name: "Bundesliga", region: "Foreign", tier: 1, teams: [], results: [] }
    ];

    for(let i=0; i<12; i++) worldLeagues[0].teams.push(teamGenerator(1));
    for(let i=0; i<12; i++) worldLeagues[1].teams.push(teamGenerator(2)); 
    for(let i=0; i<11; i++) worldLeagues[2].teams.push(teamGenerator(3)); 

    for(let l=3; l<7; l++) {
        for(let i=0; i<12; i++) worldLeagues[l].teams.push(teamGenerator(1)); 
    }
}

function assignSimulatedMatchStats(team, goalsScored) {
    for (let i = 0; i < goalsScored; i++) {
        let scorer = team.roster[Math.floor(Math.random() * 5) + 1]; 
        scorer.seasonStats.goals++;
        
        if (Math.random() > 0.3) {
            let assister = team.roster[Math.floor(Math.random() * 5) + 1];
            if (assister !== scorer) assister.seasonStats.assists++;
        }
    }
    
    for (let i = 1; i < 6; i++) {
        team.roster[i].seasonStats.tackles += Math.floor(Math.random() * 4);
    }
}

// Helper to automatically rotate AI squads based on condition and injury
function rotateAITeam(team) {
    let gk = team.roster[0]; 
    let outfield = team.roster.slice(1);
    
    // Sort to put best fit players at the front (lower indices = starters)
    outfield.sort((a,b) => {
        let scoreA = (a.injuryTimer === 0 ? 1000 : 0) + (a.phaseValue * (a.condition / 100));
        let scoreB = (b.injuryTimer === 0 ? 1000 : 0) + (b.phaseValue * (b.condition / 100));
        return scoreB - scoreA;
    });
    
    team.roster = [gk, ...outfield];
}

export function simulateWorldMatchweek(userTeam, currentOpponent, userLeagueIndex) {
    for (let i = 0; i < worldLeagues.length; i++) {
        let league = worldLeagues[i];
        league.results = []; 
        let teamsToSim = [...league.teams];
        
        if (i === userLeagueIndex) {
            teamsToSim = teamsToSim.filter(t => t !== userTeam && t !== currentOpponent);
        }

        // Before pairing, let AI teams rotate their squads to handle condition/injuries
        teamsToSim.forEach(t => rotateAITeam(t));

        for (let j = teamsToSim.length - 1; j > 0; j--) {
            const k = Math.floor(Math.random() * (j + 1));
            [teamsToSim[j], teamsToSim[k]] = [teamsToSim[k], teamsToSim[j]];
        }

        for (let j = 0; j < teamsToSim.length; j += 2) {
            if (j + 1 >= teamsToSim.length) break;
            let t1 = teamsToSim[j]; let t2 = teamsToSim[j + 1];
            
            let s1 = Math.floor(Math.random() * 4);
            let s2 = Math.floor(Math.random() * 4);
            
            t1.gf += s1; t1.ga += s2;
            t2.gf += s2; t2.ga += s1;
            
            if (s1 > s2)      { t1.pts += 3; t1.w++; t2.l++; }
            else if (s2 > s1) { t2.pts += 3; t2.w++; t1.l++; }
            else              { t1.pts++; t1.d++; t2.pts++; t2.d++; }

            assignSimulatedMatchStats(t1, s1);
            assignSimulatedMatchStats(t2, s2);
            
            // Flag starting 6 as having played to drain their condition later
            t1.roster.slice(0, 6).forEach(p => p.playedThisWeek = true);
            t2.roster.slice(0, 6).forEach(p => p.playedThisWeek = true);

            league.results.push({ t1, s1, t2, s2 });
        }
    }
}

// Processes the condition drain and recovery for ALL players in the world
export function advanceWorldConditionAndInjuries(userTeamRef) {
    let recoveredPlayers = []; 

    worldLeagues.forEach(league => {
        league.teams.forEach(team => {
            team.roster.forEach(p => {
                
                // 1. Process Injury Timers
                if (p.injuryTimer > 0) {
                    p.injuryTimer--;
                    if (p.injuryTimer === 0) {
                        p.condition = 80; 
                        if (team === userTeamRef) recoveredPlayers.push(p);
                    }
                }

                // 2. Process Condition
                if (p.playedThisWeek) {
                    p.condition = Math.max(10, p.condition - (15 + Math.random() * 10));
                    
                    if (team !== userTeamRef) {
                        let risk = 0.005 + ((100 - p.condition) / 100) * 0.045; 
                        if (Math.random() < risk && p.injuryTimer === 0) {
                            p.injuryTimer = Math.floor(Math.random() * 3) + 2;
                        }
                    }
                } else {
                    p.condition = Math.min(100, p.condition + 35);
                }

                p.playedThisWeek = false;
            });
        });
    });

    return recoveredPlayers;
}

export function processSeasonEnd() {
    const sortFn = (a, b) => {
        if(b.pts !== a.pts) return b.pts - a.pts;
        return (b.gf - b.ga) - (a.gf - a.ga);
    };

    worldLeagues.forEach(l => l.teams.sort(sortFn));

    let div1 = worldLeagues[0];
    let div2 = worldLeagues[1];
    let div3 = worldLeagues[2];

    let d1Relegated = div1.teams.splice(-4, 4);

    let d2Promoted = div2.teams.splice(0, 4);
    let d2Relegated = div2.teams.splice(-3, 3);

    let d3Promoted = div3.teams.splice(0, 5);

    div1.teams.push(...d2Promoted);
    div2.teams.push(...d1Relegated, ...d3Promoted);
    div3.teams.push(...d2Relegated);

    while(div3.teams.length < 12) {
        div3.teams.push(teamGenerator(3));
    }

    for (let league of worldLeagues) {
        league.results = [];
        for (let t of league.teams) {
            t.pts = 0; t.w = 0; t.d = 0; t.l = 0; t.gf = 0; t.ga = 0;
            for (let p of t.roster) {
                p.seasonStats.goals = 0;
                p.seasonStats.assists = 0;
                p.seasonStats.tackles = 0;
                p.condition = 100; 
                p.injuryTimer = 0; 
            }
        }
    }
}