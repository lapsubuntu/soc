

// --- CLUB BRANDING: LOGO / SHIELD GENERATION ---

function hexToRgbVals(hex) {
    let r = 0, g = 0, b = 0;
    if (hex.length === 4) {
        r = parseInt(hex[1] + hex[1], 16);
        g = parseInt(hex[2] + hex[2], 16);
        b = parseInt(hex[3] + hex[3], 16);
    } else if (hex.length === 7) {
        r = parseInt(hex.substring(1, 3), 16);
        g = parseInt(hex.substring(3, 5), 16);
        b = parseInt(hex.substring(5, 7), 16);
    }
    return { r: r / 255, g: g / 255, b: b / 255 };
}

export function generateLogoSVG(teamColor, teamName, forceShape = null, forceIcon = null, forceBg = null) {
    const shapes  = ['triangle', 'square', 'circle', 'ellipse', 'diamond', 'shield'];
    const fills   = ['#ffffff', '#222222', '#333333', '#dddddd', '#f4f4f4', '#111111'];
    const symbols = ['✦','★','⚽','♠','♣','♦','♥','⚡','⚔','🛡','⚓','♚','♛','🦅','🦁','🐉','🐺','🐻','🔥','🗡'];

    const shape = forceShape || shapes[Math.floor(Math.random() * shapes.length)];
    const fill  = forceBg || fills[Math.floor(Math.random() * fills.length)];

    let isSymbolOnly = false;
    let useInitials = false;
    let symbol = '';

    if (forceIcon) {
        if (forceIcon === 'TEXT') {
            useInitials = true;
        } else {
            symbol = forceIcon;
        }
    } else {
        isSymbolOnly = Math.random() < 0.25;
        useInitials  = Math.random() < 0.5;
        symbol = symbols[Math.floor(Math.random() * symbols.length)];
    }

    const initials = teamName.split(' ').map(w => w[0]).join('').substring(0, 3).toUpperCase() || 'FC';

    let textFill   = teamColor;
    let textStroke = '#ffffff';
    let shapeSVG   = '';

    if (isSymbolOnly) {
        textStroke = '#111111';
    } else {
        const sw = 8;
        if      (shape === 'triangle') shapeSVG = `<polygon points="10,10 90,10 50,90" fill="${fill}" stroke="${teamColor}" stroke-width="${sw}" stroke-linejoin="round"/>`;
        else if (shape === 'square')   shapeSVG = `<rect x="15" y="15" width="70" height="70" fill="${fill}" stroke="${teamColor}" stroke-width="${sw}" rx="8"/>`;
        else if (shape === 'circle')   shapeSVG = `<circle cx="50" cy="50" r="40" fill="${fill}" stroke="${teamColor}" stroke-width="${sw}"/>`;
        else if (shape === 'ellipse')  shapeSVG = `<ellipse cx="50" cy="50" rx="45" ry="35" fill="${fill}" stroke="${teamColor}" stroke-width="${sw}"/>`;
        else if (shape === 'diamond')  shapeSVG = `<polygon points="50,10 90,50 50,90 10,50" fill="${fill}" stroke="${teamColor}" stroke-width="${sw}" stroke-linejoin="round"/>`;
        else if (shape === 'shield')   shapeSVG = `<path d="M 15 15 L 85 15 L 85 45 C 85 75 50 95 50 95 C 50 95 15 75 15 45 Z" fill="${fill}" stroke="${teamColor}" stroke-width="${sw}" stroke-linejoin="round"/>`;

        textStroke = (fill === '#ffffff' || fill === '#f4f4f4' || fill === '#dddddd') ? '#111111' : '#ffffff';
    }

    const innerContent = useInitials ? initials : symbol;
    const fontSize = useInitials ? (initials.length === 3 ? '28' : '36') : '45';
    const textY    = useInitials ? '54' : '55';

    const f = hexToRgbVals(textFill);
    const s = hexToRgbVals(textStroke);

    const filterSVG = `
    <defs>
        <filter id="recolor">
            <feColorMatrix in="SourceAlpha" type="matrix" values="0 0 0 0 ${f.r}  0 0 0 0 ${f.g}  0 0 0 0 ${f.b}  0 0 0 1 0" result="fill"/>
            <feMorphology in="SourceAlpha" operator="dilate" radius="2.5" result="dilated"/>
            <feColorMatrix in="dilated" type="matrix" values="0 0 0 0 ${s.r}  0 0 0 0 ${s.g}  0 0 0 0 ${s.b}  0 0 0 1 0" result="stroke"/>
            <feMerge><feMergeNode in="stroke"/><feMergeNode in="fill"/></feMerge>
        </filter>
    </defs>`;

    const textSVG = `<text x="50" y="${textY}" font-size="${fontSize}" font-family="sans-serif" font-weight="bold" text-anchor="middle" dominant-baseline="middle" filter="url(#recolor)">${innerContent}</text>`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100">${filterSVG}${shapeSVG}${textSVG}</svg>`;

    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}