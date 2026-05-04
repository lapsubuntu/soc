

// --- NEWSLETTER / DASHBOARD FEED SYSTEM ---

export const newsFeed = [];

export function addNews(headline, subheadline, logoUrl, tag) {
    newsFeed.unshift({ 
        id: Date.now() + Math.random(),
        headline, 
        subheadline, 
        logoUrl, 
        tag 
    });
    
    if (newsFeed.length > 8) {
        newsFeed.pop();
    }
}

export function generateMatchNews(userTeam, oppTeam, userScore, oppScore) {
    let headline, subheadline, logoUrl, tag;
    
    if (userScore > oppScore) {
        headline = `${userTeam.name} Secure Vital Win!`;
        subheadline = `A brilliant performance sees them triumph ${userScore}-${oppScore} against ${oppTeam.name}.`;
        logoUrl = userTeam.logo;
        tag = "Match Result";
    } else if (userScore < oppScore) {
        headline = `Heartbreak for ${userTeam.name}`;
        subheadline = `${oppTeam.name} take all three points in a ${oppScore}-${userScore} victory.`;
        logoUrl = oppTeam.logo;
        tag = "Match Result";
    } else {
        headline = `Stalemate at the Final Whistle`;
        subheadline = `${userTeam.name} and ${oppTeam.name} share the spoils in a ${userScore}-${oppScore} draw.`;
        logoUrl = userTeam.logo;
        tag = "Match Result";
    }
    
    addNews(headline, subheadline, logoUrl, tag);
}

export function generateTransferNews(userTeam, incomingPlayer, outgoingPlayer) {
    let headline = `Blockbuster Signing!`;
    let subheadline = `${incomingPlayer.name} joins ${userTeam.name} as ${outgoingPlayer.name} departs in a shock move.`;
    let logoUrl = userTeam.logo;
    let tag = "Club Transfers";
    
    addNews(headline, subheadline, logoUrl, tag);
}

export function generateSeasonNews(userTeam, finalPosition, leagueName, isPromoted, isRelegated) {
    let headline = `Season Wrapped Up!`;
    let subheadline = `${userTeam.name} finish ${finalPosition} in ${leagueName}. `;
    let tag = "Season Review";
    
    if (isPromoted) {
        headline = `PROMOTION!`;
        subheadline += `The fans are ecstatic as the club moves up to a higher division!`;
        tag = "Club History";
    } else if (isRelegated) {
        headline = `RELEGATION!`;
        subheadline += `Devastating scenes as the club drops down a tier. Time to rebuild.`;
        tag = "Club History";
    } else {
        subheadline += `The board is preparing the budget for next year.`;
    }

    addNews(headline, subheadline, userTeam.logo, tag);
}

export function generateMatchMVPNews(player, team, isUserTeam) {
    const quotes = [
        `"I felt great out there today. The team played brilliantly."`,
        `"It's an honor to be named MVP, but the 3 points matter most."`,
        `"I've been working hard in training and it paid off."`,
        `"The fans were amazing, this performance was for them."`,
        `"We stuck to the manager's tactics and got the job done."`
    ];
    let q = quotes[Math.floor(Math.random() * quotes.length)];
    let headline = `${player.name} Shines as MVP`;
    let sub = isUserTeam ? `The ${team.name} star was untouchable. ${q}` : `Opponent star ${player.name} stole the show today.`;
    
    addNews(headline, sub, team.logo, "Match MVP");
}

export function generateOtherClubResultNews(result) {
    let {t1, s1, t2, s2} = result;
    if (s1 === 0 && s2 === 0) return; 

    let diff = Math.abs(s1 - s2);
    let headline, subheadline, tag = "League Roundup";
    let dominantTeam = s1 > s2 ? t1 : t2;
    let losingTeam = s1 > s2 ? t2 : t1;

    if (diff >= 3) {
        headline = `${dominantTeam.name} Destroy Opponents!`;
        subheadline = `A crushing ${Math.max(s1,s2)}-${Math.min(s1,s2)} victory over ${losingTeam.name} sends a message to the league.`;
    } else if (s1 === s2 && s1 >= 2) {
        headline = `Goal Fest Ends in Draw`;
        subheadline = `Spectators were treated to a thrilling ${s1}-${s2} stalemate between ${t1.name} and ${t2.name}.`;
    } else {
        headline = `Narrow Victory for ${dominantTeam.name}`;
        subheadline = `They edge past ${losingTeam.name} in a tightly contested ${Math.max(s1,s2)}-${Math.min(s1,s2)} match.`;
    }

    addNews(headline, subheadline, dominantTeam.logo, tag);
}

export function generatePOTWNews(player, team) {
    let headline = `Player of the Week: ${player.name}`;
    let subheadline = `The ${team.name} talisman has been awarded the POTW honor after an incredible run of form.`;
    addNews(headline, subheadline, team.logo, "Global POTW");
}

export function generateAITransferNews(player, fromTeam, toTeam) {
    let headline = `Market Moves: ${player.name}`;
    let subheadline = `${toTeam.name} have successfully hijacked negotiations to sign the star from ${fromTeam.name}.`;
    addNews(headline, subheadline, toTeam.logo, "Global Transfers");
}

// NEW: Medical / Injury News
export function generateInjuryNews(player, team, weeks) {
    addNews(
        `Injury Blow: ${player.name}`, 
        `Devastating news for ${team.name} as their star is sidelined for ${weeks} weeks following a heavy challenge.`, 
        team.logo, 
        "Medical Update"
    );
}

export function generateRecoveryNews(player, team) {
    addNews(
        `Injury Boost for ${team.name}`, 
        `${player.name} has been cleared by the medical staff and is ready to return to the pitch.`, 
        team.logo, 
        "Medical Update"
    );
}