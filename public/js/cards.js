/**
 * AXIOM 21 — rendu SVG des cartes (faces, figures originales, dos thématiques).
 * Toutes les définitions partagées (dégradés, symboles de couleurs, motifs) sont injectées
 * une seule fois dans un <svg> global ; chaque carte les référence.
 */
(function () {
  'use strict';

  const RED = '#b0122c';
  const BLACK = '#18203a';
  const SUIT_NAME = { S: 'Pique', H: 'Cœur', D: 'Carreau', C: 'Trèfle' };
  const RANK_NAME = { A: 'As', J: 'Valet', Q: 'Dame', K: 'Roi' };
  const isRed = (s) => s === 'H' || s === 'D';

  const SUIT_PATHS = {
    H: '<path d="M50 90 C22 68 4 50 4 30 C4 14 16 4 30 4 C40 4 47 10 50 19 C53 10 60 4 70 4 C84 4 96 14 96 30 C96 50 78 68 50 90 Z"/>',
    D: '<path d="M50 2 Q66 28 90 50 Q66 72 50 98 Q34 72 10 50 Q34 28 50 2 Z"/>',
    S: '<path d="M50 3 C58 18 96 38 96 62 C96 77 85 86 72 86 C63 86 57 82 53 75 C54 84 58 91 67 97 L33 97 C42 91 46 84 47 75 C43 82 37 86 28 86 C15 86 4 77 4 62 C4 38 42 18 50 3 Z"/>',
    C: '<circle cx="50" cy="27" r="20"/><circle cx="27" cy="59" r="20"/><circle cx="73" cy="59" r="20"/><path d="M45 50 L55 50 Q55 84 67 97 L33 97 Q45 84 45 50 Z"/><circle cx="50" cy="52" r="10"/>'
  };

  function defs() {
    let rays = '';
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      rays += `<line x1="125" y1="175" x2="${(125 + Math.cos(a) * 260).toFixed(1)}" y2="${(175 + Math.sin(a) * 260).toFixed(1)}"/>`;
    }
    let grid = '';
    for (let i = -8; i <= 8; i++) grid += `<line x1="${125 + i * 6}" y1="200" x2="${125 + i * 40}" y2="340"/>`;
    for (let k = 0; k < 7; k++) {
      const y = 200 + Math.pow(k / 6, 1.8) * 140;
      grid += `<line x1="0" y1="${y.toFixed(1)}" x2="250" y2="${y.toFixed(1)}"/>`;
    }
    return `
<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" style="position:absolute;width:0;height:0;overflow:hidden" aria-hidden="true">
 <defs>
  ${Object.entries(SUIT_PATHS).map(([k, p]) => `<symbol id="suit-${k}" viewBox="0 0 100 100">${p}</symbol>`).join('')}
  <linearGradient id="g-paper" x1="0" y1="0" x2="1" y2="1">
   <stop offset="0" stop-color="#fffdf8"/><stop offset=".55" stop-color="#fbf6ea"/><stop offset="1" stop-color="#efe4cc"/>
  </linearGradient>
  <linearGradient id="g-gold" x1="0" y1="0" x2="0" y2="1">
   <stop offset="0" stop-color="#f7e48d"/><stop offset=".5" stop-color="#d8a93c"/><stop offset="1" stop-color="#9c6d17"/>
  </linearGradient>
  <linearGradient id="g-gold-h" x1="0" y1="0" x2="1" y2="0">
   <stop offset="0" stop-color="#9c6d17"/><stop offset=".5" stop-color="#f7e48d"/><stop offset="1" stop-color="#9c6d17"/>
  </linearGradient>
  <radialGradient id="g-face-red" cx=".5" cy=".3" r=".9"><stop offset="0" stop-color="#fff6ee"/><stop offset="1" stop-color="#f3dccf"/></radialGradient>
  <radialGradient id="g-face-black" cx=".5" cy=".3" r=".9"><stop offset="0" stop-color="#f6f7fb"/><stop offset="1" stop-color="#d9deea"/></radialGradient>
  <clipPath id="clip-face"><rect x="48" y="46" width="154" height="258" rx="7"/></clipPath>
  <clipPath id="clip-top"><rect x="40" y="40" width="170" height="135"/></clipPath>
  <clipPath id="clip-back"><rect x="16" y="16" width="218" height="318" rx="10"/></clipPath>
  <pattern id="p-royal" width="22" height="22" patternUnits="userSpaceOnUse">
   <path d="M11 0 L22 11 L11 22 L0 11 Z" fill="none" stroke="#e2bd5c" stroke-opacity=".55" stroke-width="1"/>
   <circle cx="11" cy="11" r="1.6" fill="#e2bd5c" fill-opacity=".7"/>
   <circle cx="0" cy="0" r="1" fill="#e2bd5c" fill-opacity=".5"/>
  </pattern>
  <pattern id="p-cyber" width="50" height="50" patternUnits="userSpaceOnUse">
   <g stroke="#36f2b0" stroke-opacity=".38" stroke-width="1.4" fill="none">
    <path d="M0 10 H18 L26 18 V34 L34 42 H50"/><path d="M10 0 V8 L16 14"/><path d="M40 0 V12 L46 18 H50"/><path d="M0 34 H10 L16 40 V50"/>
   </g>
   <g fill="#36f2b0" fill-opacity=".65"><circle cx="18" cy="10" r="2.2"/><circle cx="34" cy="42" r="2.2"/><circle cx="16" cy="14" r="1.6"/><circle cx="10" cy="34" r="1.8"/></g>
  </pattern>
  <linearGradient id="g-neon-sky" x1="0" y1="0" x2="0" y2="1">
   <stop offset="0" stop-color="#1a0b3d"/><stop offset=".55" stop-color="#5a1667"/><stop offset=".58" stop-color="#0c0420"/><stop offset="1" stop-color="#090316"/>
  </linearGradient>
  <linearGradient id="g-neon-sun" x1="0" y1="0" x2="0" y2="1">
   <stop offset="0" stop-color="#ffe86b"/><stop offset=".5" stop-color="#ff7a59"/><stop offset="1" stop-color="#ff2f9a"/>
  </linearGradient>
  <mask id="m-sun"><rect x="0" y="0" width="250" height="350" fill="#fff"/>
   ${[150, 162, 172, 181, 189, 196].map((y, i) => `<rect x="0" y="${y}" width="250" height="${2 + i * 0.9}" fill="#000"/>`).join('')}
  </mask>
  <g id="neon-grid" stroke="#ff4fd8" stroke-opacity=".75" stroke-width="1.1">${grid}</g>
  <g id="deco-rays" stroke="#d9b45a" stroke-opacity=".22" stroke-width="1.2">${rays}</g>
 </defs>
</svg>`;
  }

  function pip(suit, x, y, size, flip) {
    const h = size / 2;
    const t = flip ? ` transform="rotate(180 ${x} ${y})"` : '';
    return `<use href="#suit-${suit}" x="${x - h}" y="${y - h}" width="${size}" height="${size}"${t}/>`;
  }

  const L = 82, M = 125, R = 168;
  const LAYOUT = {
    2: [[M, 86], [M, 264, 1]],
    3: [[M, 86], [M, 175], [M, 264, 1]],
    4: [[L, 86], [R, 86], [L, 264, 1], [R, 264, 1]],
    5: [[L, 86], [R, 86], [M, 175], [L, 264, 1], [R, 264, 1]],
    6: [[L, 86], [R, 86], [L, 175], [R, 175], [L, 264, 1], [R, 264, 1]],
    7: [[L, 86], [R, 86], [M, 130], [L, 175], [R, 175], [L, 264, 1], [R, 264, 1]],
    8: [[L, 86], [R, 86], [M, 130], [L, 175], [R, 175], [M, 220, 1], [L, 264, 1], [R, 264, 1]],
    9: [[L, 86], [R, 86], [L, 145], [R, 145], [M, 175], [L, 205, 1], [R, 205, 1], [L, 264, 1], [R, 264, 1]],
    10: [[L, 86], [R, 86], [M, 116], [L, 145], [R, 145], [L, 205, 1], [R, 205, 1], [M, 234, 1], [L, 264, 1], [R, 264, 1]]
  };

  function corner(rank, suit) {
    const ten = rank === '10';
    return `<g>
      <text x="31" y="52" text-anchor="middle" font-family="Cinzel, 'Times New Roman', serif" font-weight="700"
        font-size="${ten ? 33 : 42}" ${ten ? 'letter-spacing="-3"' : ''}>${rank}</text>
      ${pip(suit, 31, 76, 26)}
    </g>`;
  }

  function figure(rank, suit) {
    const red = isRed(suit);
    const robe = red ? '#a3142d' : '#1f2b52';
    const accent = red ? '#1f2b52' : '#a3142d';
    const gold = 'url(#g-gold)';
    const skin = '#f1d3b5';
    const line = '#3a2a1c';
    const eyes = `<path d="M114 94 q4 -3 8 0" stroke="${line}" stroke-width="2" fill="none" stroke-linecap="round"/>
      <path d="M128 94 q4 -3 8 0" stroke="${line}" stroke-width="2" fill="none" stroke-linecap="round"/>
      <path d="M125 97 l-2 8 h3" stroke="${line}" stroke-width="1.4" fill="none" stroke-linecap="round"/>`;
    const robeShape = `<path d="M58 178 L58 160 Q64 132 100 125 L150 125 Q186 132 192 160 L192 178 Z" fill="${robe}"/>
      <path d="M58 160 Q64 132 100 125" stroke="${gold}" stroke-width="3" fill="none"/>
      <path d="M192 160 Q186 132 150 125" stroke="${gold}" stroke-width="3" fill="none"/>
      <path d="M100 125 L125 166 L150 125" fill="${accent}" stroke="${gold}" stroke-width="3"/>
      <g fill="${gold}">
        <path d="M78 150 l6 -8 l6 8 l-6 8 z"/><path d="M160 150 l6 -8 l6 8 l-6 8 z"/>
        <circle cx="125" cy="140" r="3"/><circle cx="125" cy="152" r="2.4"/>
      </g>
      <g stroke="${gold}" stroke-width="1.2" stroke-opacity=".7">
        <line x1="68" y1="170" x2="68" y2="178"/><line x1="76" y1="168" x2="76" y2="178"/><line x1="174" y1="168" x2="174" y2="178"/><line x1="182" y1="170" x2="182" y2="178"/>
      </g>`;
    const head = `<rect x="117" y="110" width="16" height="18" fill="${skin}"/>
      <ellipse cx="125" cy="96" rx="20" ry="23" fill="${skin}" stroke="#c9a07c" stroke-width="1"/>`;

    let top = '';
    if (rank === 'K') {
      top = `${robeShape}
        <path d="M62 162 Q125 138 188 162 L188 172 Q125 150 62 172 Z" fill="#f7f3ea" stroke="#cbbfa6" stroke-width="1"/>
        <g fill="#18203a">${[78, 98, 118, 138, 158, 176].map((x, i) => `<path d="M${x} ${157 - (i === 2 || i === 3 ? 6 : 2)} l2 5 l-2 2 l-2 -2 z"/>`).join('')}</g>
        <line x1="180" y1="178" x2="170" y2="88" stroke="${gold}" stroke-width="5" stroke-linecap="round"/>
        <circle cx="170" cy="82" r="8" fill="${gold}" stroke="#7d5512" stroke-width="1"/>
        <path d="M170 72 v-7 M166.5 68.5 h7" stroke="#7d5512" stroke-width="2"/>
        ${head}${eyes}
        <path d="M105 99 Q106 130 125 134 Q144 130 145 99 Q136 113 125 113 Q114 113 105 99 Z" fill="#ece6d9" stroke="#b9ab90" stroke-width="1"/>
        <path d="M113 110 Q125 104 137 110 Q125 114 113 110 Z" fill="#ddd4c2"/>
        <path d="M101 80 L101 57 L111 68 L118 50 L125 64 L132 50 L139 68 L149 57 L149 80 Z" fill="${gold}" stroke="#7d5512" stroke-width="1.2"/>
        <rect x="100" y="76" width="50" height="7" rx="2" fill="${gold}" stroke="#7d5512" stroke-width="1"/>
        <circle cx="125" cy="70" r="4" fill="${red ? '#1f6fd1' : '#d11f3c'}"/><circle cx="111" cy="72" r="2.6" fill="#2fbf71"/><circle cx="139" cy="72" r="2.6" fill="#2fbf71"/>`;
    } else if (rank === 'Q') {
      top = `${robeShape}
        <path d="M100 92 Q96 62 125 62 Q154 62 150 92 L156 128 Q142 122 144 102 Q141 80 125 80 Q109 80 106 102 Q108 122 94 128 Z" fill="#5b3a1a"/>
        ${head}${eyes}
        <path d="M119 112 q6 3 12 0" stroke="#b0122c" stroke-width="2.2" fill="none" stroke-linecap="round"/>
        <path d="M105 82 Q125 76 145 82 Q140 70 125 70 Q110 70 105 82 Z" fill="#5b3a1a"/>
        <path d="M103 74 Q125 48 147 74 L141 76 Q125 60 109 76 Z" fill="${gold}" stroke="#7d5512" stroke-width="1"/>
        <circle cx="125" cy="58" r="5" fill="${accent}" stroke="${gold}" stroke-width="1.5"/>
        <circle cx="112" cy="66" r="2.2" fill="#fff"/><circle cx="138" cy="66" r="2.2" fill="#fff"/>
        <path d="M168 178 Q170 140 172 118" stroke="#2f7a3a" stroke-width="3" fill="none"/>
        <path d="M172 124 q10 -4 12 -12 q-10 0 -12 12z" fill="#2f7a3a"/>
        <g transform="translate(172 108)"><circle r="9" fill="${red ? '#e23d5b' : '#f2f2f2'}" stroke="${gold}" stroke-width="1.5"/>
          <circle r="4" fill="${gold}"/></g>
        <g fill="${gold}">${[-1, 1].map((s) => `<circle cx="${125 + s * 22}" cy="104" r="2.6"/>`).join('')}</g>`;
    } else {
      top = `${robeShape}
        <line x1="178" y1="178" x2="170" y2="78" stroke="#6b4a2a" stroke-width="4" stroke-linecap="round"/>
        <path d="M170 64 l7 12 l-7 10 l-7 -10 z" fill="${gold}" stroke="#7d5512" stroke-width="1"/>
        <path d="M100 96 Q96 110 104 118 L108 100 Z M150 96 Q154 110 146 118 L142 100 Z" fill="#b8742d"/>
        ${head}${eyes}
        <path d="M119 112 q6 2.5 12 0" stroke="${line}" stroke-width="1.8" fill="none" stroke-linecap="round"/>
        <path d="M98 84 Q100 58 126 58 Q154 58 154 80 Q140 72 125 74 Q110 74 98 84 Z" fill="${accent}" stroke="${gold}" stroke-width="2"/>
        <rect x="100" y="76" width="52" height="6" rx="3" fill="${gold}"/>
        <path d="M150 66 Q168 40 186 34 Q172 50 162 70 Z" fill="${red ? '#f1c232' : '#e9e4d8'}" stroke="#7d5512" stroke-width="1"/>
        <path d="M152 66 Q166 48 182 38" stroke="#7d5512" stroke-width="1" fill="none"/>`;
    }

    const face = `url(#g-face-${red ? 'red' : 'black'})`;
    return `
      <rect x="48" y="46" width="154" height="258" rx="7" fill="${face}"/>
      <g clip-path="url(#clip-face)">
        <g clip-path="url(#clip-top)">${top}${pip(suit, 70, 66, 24)}</g>
        <g transform="rotate(180 125 175)"><g clip-path="url(#clip-top)">${top}${pip(suit, 70, 66, 24)}</g></g>
        <rect x="48" y="171" width="154" height="8" fill="url(#g-gold-h)"/>
        <path d="M125 167 l8 8 l-8 8 l-8 -8 z" fill="${red ? RED : BLACK}" stroke="#f7e48d" stroke-width="1.5"/>
      </g>
      <rect x="48" y="46" width="154" height="258" rx="7" fill="none" stroke="url(#g-gold)" stroke-width="3"/>
      <rect x="53" y="51" width="144" height="248" rx="5" fill="none" stroke="${red ? RED : BLACK}" stroke-opacity=".35" stroke-width="1"/>`;
  }

  function ace(suit) {
    const special = suit === 'S';
    let s = `<circle cx="125" cy="175" r="${special ? 92 : 78}" fill="none" stroke="url(#g-gold)" stroke-width="${special ? 3 : 2}" stroke-dasharray="${special ? '0' : '2 6'}" stroke-linecap="round"/>`;
    if (special) {
      s += `<circle cx="125" cy="175" r="82" fill="none" stroke="#18203a" stroke-width="1" stroke-opacity=".5"/>`;
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        s += `<circle cx="${(125 + Math.cos(a) * 92).toFixed(1)}" cy="${(175 + Math.sin(a) * 92).toFixed(1)}" r="${i % 2 ? 2 : 3.2}" fill="url(#g-gold)"/>`;
      }
      s += `<path id="ace-arc" d="M60 175 A65 65 0 0 0 190 175" fill="none"/>
        <text font-family="Cinzel, serif" font-size="13" letter-spacing="4" fill="#9c6d17" text-anchor="middle">
         <textPath href="#ace-arc" startOffset="50%">AXIOM · XXI</textPath></text>`;
    }
    s += pip(suit, 125, special ? 165 : 175, special ? 110 : 120);
    return s;
  }

  const frontCache = new Map();
  function front(rank, suit) {
    const key = rank + suit;
    if (frontCache.has(key)) return frontCache.get(key);
    const color = isRed(suit) ? RED : BLACK;
    let center = '';
    if (rank === 'A') center = ace(suit);
    else if (rank === 'J' || rank === 'Q' || rank === 'K') center = figure(rank, suit);
    else center = LAYOUT[Number(rank)].map(([x, y, f]) => pip(suit, x, y, 44, f)).join('');
    const svg = `<svg viewBox="0 0 250 350" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${RANK_NAME[rank] || rank} de ${SUIT_NAME[suit]}">
      <rect x="1.5" y="1.5" width="247" height="347" rx="17" fill="url(#g-paper)" stroke="#cdbf9f" stroke-width="2"/>
      <rect x="9" y="9" width="232" height="332" rx="12" fill="none" stroke="#d8a93c" stroke-opacity=".45" stroke-width="1.2"/>
      <g fill="${color}">
        ${center}
        ${corner(rank, suit)}
        <g transform="rotate(180 125 175)">${corner(rank, suit)}</g>
      </g>
    </svg>`;
    frontCache.set(key, svg);
    return svg;
  }

  const BACKS = {
    royal: { label: 'Royal', base: '#5c0f20' },
    neon: { label: 'Néon', base: '#0c0420' },
    cyber: { label: 'Cyber', base: '#04130d' },
    obsidian: { label: 'Obsidienne', base: '#0c0c10' }
  };

  const backCache = new Map();
  function back(theme) {
    if (!BACKS[theme]) theme = 'royal';
    if (backCache.has(theme)) return backCache.get(theme);
    const b = BACKS[theme];
    let inner = '';
    let frame = 'url(#g-gold)';
    if (theme === 'royal') {
      inner = `<rect x="16" y="16" width="218" height="318" fill="url(#p-royal)"/>
        <circle cx="125" cy="175" r="52" fill="${b.base}" stroke="url(#g-gold)" stroke-width="3"/>
        <circle cx="125" cy="175" r="44" fill="none" stroke="#e2bd5c" stroke-opacity=".6" stroke-dasharray="2 4"/>
        <use href="#suit-S" x="97" y="145" width="56" height="56" fill="url(#g-gold)"/>
        <text x="125" y="214" text-anchor="middle" font-family="Cinzel, serif" font-size="10" letter-spacing="3" fill="#e2bd5c">XXI</text>`;
    } else if (theme === 'neon') {
      frame = '#ff4fd8';
      inner = `<rect x="16" y="16" width="218" height="318" fill="url(#g-neon-sky)"/>
        <g fill="#fff" fill-opacity=".8">${[[40, 40], [200, 60], [70, 90], [180, 110], [120, 34], [212, 150], [34, 150]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.3"/>`).join('')}</g>
        <circle cx="125" cy="165" r="56" fill="url(#g-neon-sun)" mask="url(#m-sun)"/>
        <use href="#neon-grid"/>
        <text x="125" y="300" text-anchor="middle" font-family="'Space Grotesk', sans-serif" font-weight="700" font-size="22" letter-spacing="6" fill="#5ef2e6" style="paint-order:stroke" stroke="#ff4fd8" stroke-width=".6">21</text>`;
    } else if (theme === 'cyber') {
      frame = '#36f2b0';
      inner = `<rect x="16" y="16" width="218" height="318" fill="url(#p-cyber)"/>
        <path d="M125 120 L172 147 L172 203 L125 230 L78 203 L78 147 Z" fill="#04130d" stroke="#36f2b0" stroke-width="2.5"/>
        <path d="M125 134 L160 154 L160 196 L125 216 L90 196 L90 154 Z" fill="none" stroke="#36f2b0" stroke-opacity=".45"/>
        <text x="125" y="184" text-anchor="middle" font-family="'JetBrains Mono', monospace" font-weight="700" font-size="26" fill="#36f2b0">A21</text>
        <text x="125" y="320" text-anchor="middle" font-family="'JetBrains Mono', monospace" font-size="9" letter-spacing="2" fill="#36f2b0" fill-opacity=".6">0x15 // AXIOM</text>`;
    } else {
      inner = `<use href="#deco-rays"/>
        <g fill="none" stroke="#d9b45a" stroke-opacity=".55" stroke-width="1.5">
          ${[30, 46, 62].map((r) => `<path d="M16 ${16 + r} A${r} ${r} 0 0 0 ${16 + r} 16"/><path d="M234 ${16 + r} A${r} ${r} 0 0 1 ${234 - r} 16"/><path d="M16 ${334 - r} A${r} ${r} 0 0 1 ${16 + r} 334"/><path d="M234 ${334 - r} A${r} ${r} 0 0 0 ${234 - r} 334"/>`).join('')}
        </g>
        <path d="M125 118 L170 175 L125 232 L80 175 Z" fill="#0c0c10" stroke="url(#g-gold)" stroke-width="3"/>
        <path d="M125 132 L159 175 L125 218 L91 175 Z" fill="none" stroke="#d9b45a" stroke-opacity=".5"/>
        <text x="125" y="186" text-anchor="middle" font-family="Cinzel, serif" font-weight="700" font-size="30" fill="url(#g-gold)">21</text>`;
    }
    const svg = `<svg viewBox="0 0 250 350" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Carte face cachée">
      <rect x="1.5" y="1.5" width="247" height="347" rx="17" fill="${b.base}" stroke="#000" stroke-opacity=".4" stroke-width="2"/>
      <rect x="9" y="9" width="232" height="332" rx="13" fill="none" stroke="${frame}" stroke-width="3"/>
      <g clip-path="url(#clip-back)">${inner}</g>
      <rect x="16" y="16" width="218" height="318" rx="10" fill="none" stroke="${frame}" stroke-opacity=".6" stroke-width="1.2"/>
    </svg>`;
    backCache.set(theme, svg);
    return svg;
  }

  function installDefs() {
    if (document.getElementById('axiom-card-defs')) return;
    const wrap = document.createElement('div');
    wrap.id = 'axiom-card-defs';
    wrap.innerHTML = defs();
    document.body.prepend(wrap);
  }

  window.Cards = { front, back, installDefs, BACKS, SUIT_NAME, RANK_NAME, isRed };
})();
