

// --- NAME & ROSTER GENERATION ---

const FIRST_NAMES = [
    "John", "Alex", "David", "Chris", "Tom", "James", "Luke", "Paul", "Sam", "Leo", 
    "Diego", "Carlos", "Luis", "Miguel", "Mateo", "Lukas", "Leon", "Felix", "Bastian", "Julian", 
    "Marco", "Mario", "Antoine", "Pierre", "Hugo", "Lucas", "Liam", "Noah", "Oliver", "Elijah", 
    "William", "Benjamin", "Henry", "Alexander", "Matias", "Thiago", "Arthur", "Heitor", "Bernardo", 
    "Davi", "Théo", "Lorenzo", "Gabriel", "Pedro", "Mateus", "Jadon", "Marcus", "Phil", "Declan", "Mason"
];

const LAST_NAMES = [
    "Smith", "Johnson", "Williams", "Brown", "Jones", "Garcia", "Miller", "Davis", "Moore", "Silva", 
    "Santos", "Oliveira", "Souza", "Rodrigues", "Ferreira", "Alves", "Pereira", "Lima", "Gomes", "Costa", 
    "Ribeiro", "Martins", "Carvalho", "Almeida", "Lopes", "Soares", "Fernandes", "Müller", "Schmidt", "Schneider", 
    "Fischer", "Weber", "Meyer", "Wagner", "Becker", "Hoffmann", "Rousseau", "Lefebvre", "Laurent", "Michel", 
    "Rossi", "Russo", "Ferrari", "Esposito", "Bianchi", "Romano", "Colombo", "Ricci", "Kane", "Foden"
];

const CITIES = [
    "London", "Manchester", "Liverpool", "Madrid", "Barcelona", "Munich", "Berlin", "Paris", "Marseille", "Rome", 
    "Milan", "Naples", "Lisbon", "Porto", "Amsterdam", "Rio", "Sao Paulo", "Buenos Aires", "Tokyo", "Seoul", 
    "New York", "Chicago", "Los Angeles", "Toronto", "Sydney", "Melbourne", "Cairo", "Lagos", "Cape Town", "Mumbai", 
    "Athens", "Istanbul", "Prague", "Warsaw", "Vienna", "Budapest", "Stockholm", "Oslo", "Copenhagen", "Helsinki", 
    "Dublin", "Glasgow", "Edinburgh", "Cardiff", "Belfast", "Brussels", "Bruges", "Geneva", "Zurich", "Lyon", 
    "Turin", "Genoa", "Bremen", "Dortmund", "Stuttgart", "Frankfurt", "Sevilla", "Valencia", "Bilbao", "Flamengo"
];

const BRIT_SUFFIXES = ["City", "United", "Rovers", "Wanderers", "Athletic", "Town", "Albion", "County", "Wednesday", "Hotspur", "Villa", "Palace", "Rangers", "Celtic", "Thistle", "Orient"];
const LATIN_PREFIXES = ["Real", "Atletico", "Sporting", "Deportivo", "Club", "Racing", "Independiente"];
const EASTERN_PREFIXES = ["Dynamo", "Lokomotiv", "Spartak", "Zenit", "CSKA", "Slavia", "Red Star", "Partizan"];
const ABBREVIATIONS = ["FC", "SC", "CR", "SV", "TSV", "VfL", "VfB", "FSV", "AS", "AC", "AFC"];

function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

export function randomPlayerName() {
    return `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}`;
}

function generateTeamNameString() {
    let type = Math.floor(Math.random() * 5);
    let city = pick(CITIES);
    
    switch(type) {
        case 0: return `${city} ${pick(BRIT_SUFFIXES)}`;   
        case 1: return `${pick(ABBREVIATIONS)} ${city}`;    
        case 2: return `${city} ${pick(ABBREVIATIONS)}`;    
        case 3: return `${pick(LATIN_PREFIXES)} ${city}`;   
        case 4: return `${pick(EASTERN_PREFIXES)} ${city}`; 
    }
}

export function generateUniqueTeamName(existingNames) {
    let maxTries = 100;
    for (let i = 0; i < maxTries; i++) {
        let name = generateTeamNameString();
        if (!existingNames.some(n => n.toLowerCase() === name.toLowerCase())) {
            return name;
        }
    }
    return generateTeamNameString() + " Reserves"; 
}

function hslToHex(h, s, l) {
    l /= 100;
    const a = s * Math.min(l, 1 - l) / 100;
    const f = n => {
        const k = (n + h / 30) % 12;
        const color = l - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
        return Math.round(255 * color).toString(16).padStart(2, '0');
    };
    return `#${f(0)}${f(8)}${f(4)}`;
}

function hexToRgb(hex) {
    let bigint = parseInt(hex.slice(1), 16);
    return { r: (bigint >> 16) & 255, g: (bigint >> 8) & 255, b: bigint & 255 };
}

function colorDistance(c1, c2) {
    let rDiff = c1.r - c2.r;
    let gDiff = c1.g - c2.g;
    let bDiff = c1.b - c2.b;
    return Math.sqrt(rDiff * rDiff + gDiff * gDiff + bDiff * bDiff);
}

export function generateUniqueColor(existingColorsHex) {
    let existingRgb = existingColorsHex.map(hexToRgb);
    let maxTries = 150;
    let minDistance = 100; 

    for (let tries = 0; tries < maxTries; tries++) {
        let h = Math.floor(Math.random() * 360);
        let s = 65 + Math.floor(Math.random() * 35);
        let l = 40 + Math.floor(Math.random() * 20);
        
        let newHex = hslToHex(h, s, l);
        let newRgb = hexToRgb(newHex);

        let isUnique = true;
        for (let extRgb of existingRgb) {
            if (colorDistance(newRgb, extRgb) < minDistance) {
                isUnique = false;
                break;
            }
        }
        
        if (isUnique) return newHex;
        if (tries % 20 === 0) minDistance -= 10; 
    }
    
    return hslToHex(Math.floor(Math.random() * 360), 80, 50);
}

export function generateRoster(tier = null) {
    const DEF_STYLES = ['Tight', 'Zonal', 'Interceptor'];

    if (tier === null) {
        const roll = Math.random();
        if      (roll < 0.10) tier = 4; 
        else if (roll < 0.28) tier = 3; 
        else if (roll < 0.62) tier = 2; 
        else if (roll < 0.85) tier = 1; 
        else                  tier = 0; 
    }

    const T = [
        { speed:[2.6,0.6], passAcc:[0.30,0.25], passPow:[17,7],  kickAcc:[0.25,0.25], kickPow:[21,7],  dribble:[0.20,0.25], confidence:[0.20,0.25], aggression:[0.20,0.30], phase:[30,20] },
        { speed:[2.9,0.6], passAcc:[0.40,0.25], passPow:[20,7],  kickAcc:[0.35,0.28], kickPow:[24,7],  dribble:[0.28,0.30], confidence:[0.25,0.30], aggression:[0.28,0.35], phase:[38,20] },
        { speed:[3.2,0.8], passAcc:[0.52,0.28], passPow:[23,8],  kickAcc:[0.45,0.30], kickPow:[27,8],  dribble:[0.38,0.35], confidence:[0.35,0.35], aggression:[0.35,0.35], phase:[48,18] },
        { speed:[3.6,0.7], passAcc:[0.63,0.22], passPow:[27,7],  kickAcc:[0.58,0.25], kickPow:[30,7],  dribble:[0.50,0.30], confidence:[0.48,0.30], aggression:[0.45,0.30], phase:[58,18] },
        { speed:[3.9,0.6], passAcc:[0.74,0.18], passPow:[29,7],  kickAcc:[0.67,0.22], kickPow:[32,7],  dribble:[0.62,0.25], confidence:[0.60,0.28], aggression:[0.55,0.28], phase:[68,20] },
    ][tier];

    const r = (base, range) => base + Math.random() * range;

    let roster = [];
    for (let i = 0; i < 10; i++) {
        roster.push({
            name: randomPlayerName(),
            number: i + 2,
            phaseValue: Math.min(100, Math.floor(r(T.phase[0], T.phase[1]))),
            // NEW: Added condition and injury timer base states
            condition: 100,
            injuryTimer: 0,
            playedThisWeek: false,
            stats: {
                speed:      r(T.speed[0],      T.speed[1]),
                aoc:        30 + Math.random() * 15, 
                passAcc:    Math.min(1, r(T.passAcc[0],    T.passAcc[1])),
                passPow:    r(T.passPow[0],    T.passPow[1]),
                kickAcc:    Math.min(1, r(T.kickAcc[0],    T.kickAcc[1])),
                kickPow:    r(T.kickPow[0],    T.kickPow[1]),
                dribble:    Math.min(1, r(T.dribble[0],    T.dribble[1])),
                confidence: Math.min(1, r(T.confidence[0], T.confidence[1])),
                reaction:   Math.floor(6 + Math.random() * 14),
                aggression: Math.min(1, r(T.aggression[0], T.aggression[1])),
                defStyle:   pick(DEF_STYLES)
            },
            seasonStats: { goals: 0, assists: 0, tackles: 0 }
        });
    }
    return roster;
}