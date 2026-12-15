/* AXIOM 21 — interface Roulette européenne */
(function () {
  'use strict';
  const RR = window.RouletteRules;
  const N = RR.WHEEL.length;
  const SECT = 360 / N;
  let A; // API fournie par app.js (window.AX)
  let root;
  let layoutKey = '';
  let geo = null;
  let den = 0; // jeton sélectionné
  let wheelAngle = 0; // angle courant de la roue
  let spinKey = null;
  let spinW0 = 0;
  let restPocket = null; // numéro où repose la bille
  let lastTickPocket = -1;
  let lastTickAt = 0;
  let lastIdle = 0;
  let resultShownRound = -1;

  // ------------------------------------------------------------ géométrie du tapis
  function geometry(portrait) {
    const g = { portrait, cells: {}, outside: {}, zones: [] };
    if (!portrait) {
      const x0 = 520, y0 = 150, zw = 58, cw = 52, ch = 78;
      g.zero = { x: x0, y: y0, w: zw, h: ch * 3 };
      for (let n = 1; n <= 36; n++) {
        const k = Math.floor((n - 1) / 3);
        const r = 2 - ((n - 1) % 3);
        g.cells[n] = { x: x0 + zw + k * cw, y: y0 + r * ch, w: cw, h: ch };
      }
      const right = x0 + zw + 12 * cw;
      for (let r = 0; r < 3; r++) g.outside['column:' + (3 - r)] = { x: right, y: y0 + r * ch, w: 56, h: ch, label: '2:1' };
      const yD = y0 + 3 * ch;
      for (let d = 0; d < 3; d++) g.outside['dozen:' + (d + 1)] = { x: x0 + zw + d * 4 * cw, y: yD, w: 4 * cw, h: 54, label: ['1ʳᵉ 12', '2ᵉ 12', '3ᵉ 12'][d] };
      const yE = yD + 54;
      ['low', 'even', 'red', 'black', 'odd', 'high'].forEach((k, i) => { g.outside[k] = { x: x0 + zw + i * 2 * cw, y: yE, w: 2 * cw, h: 54 }; });
      g.W = 1280; g.H = 720;
      g.wheel = { x: 40, y: 140, size: 440 };
    } else {
      const xE = 24, xD = 104, x0 = 184, cw = 192, y0 = 560, zh = 72, ch = 58;
      g.zero = { x: x0, y: y0, w: cw * 3, h: zh };
      for (let n = 1; n <= 36; n++) {
        const k = Math.floor((n - 1) / 3);
        const c = (n - 1) % 3;
        g.cells[n] = { x: x0 + c * cw, y: y0 + zh + k * ch, w: cw, h: ch };
      }
      const bottom = y0 + zh + 12 * ch;
      for (let c = 0; c < 3; c++) g.outside['column:' + (c + 1)] = { x: x0 + c * cw, y: bottom, w: cw, h: 60, label: '2:1' };
      for (let d = 0; d < 3; d++) g.outside['dozen:' + (d + 1)] = { x: xD, y: y0 + zh + d * 4 * ch, w: 80, h: 4 * ch, label: ['1ʳᵉ 12', '2ᵉ 12', '3ᵉ 12'][d], vertical: true };
      ['low', 'even', 'red', 'black', 'odd', 'high'].forEach((k, i) => { g.outside[k] = { x: xE, y: y0 + zh + i * 2 * ch, w: 80, h: 2 * ch, vertical: true }; });
      g.W = 800; g.H = bottom + 60 + 40;
      g.wheel = { x: 160, y: 60, size: 480 };
    }
    const cell = (n) => (n === 0 ? g.zero : g.cells[n]);
    const center = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
    const T = 16; // épaisseur des zones de bord
    const edge = (a, b) => {
      if (Math.abs(a.x + a.w - b.x) < 1 || Math.abs(b.x + b.w - a.x) < 1) {
        const x = Math.abs(a.x + a.w - b.x) < 1 ? b.x : a.x;
        const y1 = Math.max(a.y, b.y), y2 = Math.min(a.y + a.h, b.y + b.h);
        return { x: x - T / 2, y: y1 + 8, w: T, h: y2 - y1 - 16 };
      }
      const y = Math.abs(a.y + a.h - b.y) < 1 ? b.y : a.y;
      const x1 = Math.max(a.x, b.x), x2 = Math.min(a.x + a.w, b.x + b.w);
      return { x: x1 + 8, y: y - T / 2, w: x2 - x1 - 16, h: T };
    };
    const dot = (p) => ({ x: p.x - 11, y: p.y - 11, w: 22, h: 22 });
    const add = (key, r, layer) => g.zones.push({ key, ...r, layer });
    // chevaux
    for (let n = 1; n <= 36; n++) {
      if (n + 3 <= 36) add(`split:${n}-${n + 3}`, edge(cell(n), cell(n + 3)), 1);
      if (n % 3 !== 0) add(`split:${n}-${n + 1}`, edge(cell(n), cell(n + 1)), 1);
    }
    for (let n = 1; n <= 3; n++) add(`split:0-${n}`, edge(g.zero, cell(n)), 1);
    // carrés
    for (let n = 1; n <= 32; n++) {
      if (n % 3 === 0) continue;
      const a = cell(n), b = cell(n + 4);
      add(`corner:${n}-${n + 1}-${n + 3}-${n + 4}`, dot(center({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x) + a.w, h: Math.abs(a.y - b.y) + a.h })), 2);
    }
    // transversales : bord extérieur de la case 3k+1 (côté opposé à 3k+2)
    const streetZone = (k) => {
      const c1 = cell(3 * k + 1);
      if (!portrait) return { x: c1.x + 8, y: c1.y + c1.h - T / 2, w: c1.w - 16, h: T };
      return { x: c1.x - T / 2, y: c1.y + 8, w: T, h: c1.h - 16 };
    };
    for (let k = 0; k < 12; k++) { const z = streetZone(k); add('street:' + (3 * k + 1), z, 1); }
    // sixains : coin extérieur entre deux transversales
    for (let k = 0; k < 11; k++) {
      const c = cell(3 * k + 4);
      const p = portrait ? { x: c.x, y: c.y } : { x: c.x, y: c.y + c.h };
      add('line:' + (3 * k + 1), dot(p), 2);
    }
    // trios et premiers quatre
    const z1 = cell(1), z2 = cell(2), z3 = cell(3);
    if (!portrait) {
      add('trio:0-1-2', dot({ x: z1.x, y: z1.y }), 2);
      add('trio:0-2-3', dot({ x: z2.x, y: z2.y }), 2);
      add('basket', dot({ x: z1.x, y: z1.y + z1.h }), 2);
    } else {
      add('trio:0-1-2', dot({ x: z2.x, y: z2.y }), 2);
      add('trio:0-2-3', dot({ x: z3.x, y: z3.y }), 2);
      add('basket', dot({ x: z1.x, y: z1.y }), 2);
    }
    g.anchor = (key) => {
      const b = RR.parse(key);
      if (!b) return null;
      if (b.type === 'straight') return center(cell(b.nums[0]));
      if (g.outside[key]) return center(g.outside[key]);
      const z = g.zones.find((x) => x.key === key);
      return z ? center(z) : null;
    };
    return g;
  }

  // ------------------------------------------------------------ roue SVG
  function wheelSVG() {
    let sectors = '';
    let pockets = '';
    let labels = '';
    const R1 = 190, R2 = 150, R3 = 124;
    const pt = (r, a) => [(r * Math.sin((a * Math.PI) / 180)).toFixed(2), (-r * Math.cos((a * Math.PI) / 180)).toFixed(2)];
    RR.WHEEL.forEach((n, i) => {
      const a0 = i * SECT - SECT / 2, a1 = i * SECT + SECT / 2;
      const col = n === 0 ? '#0f7a45' : RR.color(n) === 'red' ? '#b3122e' : '#15171d';
      const dark = n === 0 ? '#0a5531' : RR.color(n) === 'red' ? '#7d0c20' : '#0b0c10';
      const [ax, ay] = pt(R1, a0), [bx, by] = pt(R1, a1), [cx, cy] = pt(R2, a1), [dx, dy] = pt(R2, a0);
      sectors += `<path d="M${ax} ${ay} A${R1} ${R1} 0 0 1 ${bx} ${by} L${cx} ${cy} A${R2} ${R2} 0 0 0 ${dx} ${dy} Z" fill="${col}" stroke="#d9b45a" stroke-width="1.1"/>`;
      const [ex, ey] = pt(R2, a0), [fx, fy] = pt(R2, a1), [gx, gy] = pt(R3, a1), [hx, hy] = pt(R3, a0);
      pockets += `<path d="M${ex} ${ey} A${R2} ${R2} 0 0 1 ${fx} ${fy} L${gx} ${gy} A${R3} ${R3} 0 0 0 ${hx} ${hy} Z" fill="${dark}" stroke="#c9a24a" stroke-width="1.4"/>`;
      const [lx, ly] = pt(170, i * SECT);
      labels += `<text x="${lx}" y="${ly}" transform="rotate(${(i * SECT).toFixed(2)} ${lx} ${ly})" text-anchor="middle" dominant-baseline="central">${n}</text>`;
    });
    let diamonds = '';
    for (let k = 0; k < 8; k++) {
      const a = k * 45 + 22.5;
      const [x, y] = pt(204, a);
      diamonds += `<path d="M${x} ${(+y - 6).toFixed(1)} l4 6 l-4 6 l-4 -6z" transform="rotate(${a} ${x} ${y})" fill="url(#g-gold)"/>`;
    }
    return `<svg viewBox="-230 -230 460 460" class="rl-svg" aria-hidden="true">
      <defs>
        <radialGradient id="rl-wood" cx="0" cy="0" r="230" gradientUnits="userSpaceOnUse"><stop offset=".55" stop-color="#5b3519"/><stop offset=".86" stop-color="#3a1f0d"/><stop offset="1" stop-color="#1c0e05"/></radialGradient>
        <radialGradient id="rl-cone" cx="0" cy="-20" r="130" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#8a5a2b"/><stop offset=".7" stop-color="#4a2a12"/><stop offset="1" stop-color="#2b1607"/></radialGradient>
        <radialGradient id="rl-track" cx="0" cy="0" r="214" gradientUnits="userSpaceOnUse"><stop offset=".86" stop-color="#2a1a0e"/><stop offset=".93" stop-color="#6b4422"/><stop offset="1" stop-color="#2a1a0e"/></radialGradient>
      </defs>
      <circle r="226" fill="url(#rl-wood)"/>
      <circle r="214" fill="url(#rl-track)" stroke="#d9b45a" stroke-width="2"/>
      ${diamonds}
      <g class="rl-rotor">
        <circle r="192" fill="#0c0c0c"/>
        ${sectors}
        <g class="rl-nums">${labels}</g>
        ${pockets}
        <circle r="${R3}" fill="url(#rl-cone)" stroke="#d9b45a" stroke-width="2"/>
        <g fill="url(#g-gold)" stroke="#7d5512" stroke-width="1">
          <circle r="22"/>
          ${[0, 90, 180, 270].map((a) => `<g transform="rotate(${a})"><rect x="-4" y="-78" width="8" height="58" rx="3"/><circle cy="-82" r="9"/></g>`).join('')}
          <circle r="10" fill="#f7e48d"/>
        </g>
      </g>
      <g class="rl-ball-g"><circle class="rl-ball" r="7.5" cx="0" cy="-200"/></g>
    </svg>`;
  }

  // ------------------------------------------------------------ montage / construction du tapis
  function mount() {
    A = window.AX;
    root = A.$('#stage-roulette');
    root.innerHTML = `
      <div class="rl-felt"></div>
      <div class="rl-wheel" data-shoe>${wheelSVG()}</div>
      <div class="rl-result hidden" id="rlResult"></div>
      <div class="rl-strip" id="rlStrip"></div>
      <div class="rl-board" id="rlBoard"></div>
      <div class="rl-chips" id="rlChips"></div>
      <div class="rl-players" id="rlPlayers"></div>
      <div class="rl-tip hidden" id="rlTip"></div>`;
    const board = A.$('#rlBoard', root);
    board.addEventListener('click', (e) => {
      const z = e.target.closest('[data-key]');
      if (z) placeBet(z.dataset.key);
    });
    board.addEventListener('contextmenu', (e) => { if (e.target.closest('[data-key]')) { e.preventDefault(); undo(); } });
    board.addEventListener('mouseover', (e) => hover(e.target.closest('[data-key]')));
    board.addEventListener('mouseleave', () => hover(null));
  }

  function buildBoard(portrait) {
    geo = geometry(portrait);
    const board = A.$('#rlBoard', root);
    const r = (o) => `left:${o.x}px;top:${o.y}px;width:${o.w}px;height:${o.h}px`;
    let html = `<div class="rl-cell zero" data-key="straight:0" data-n="0" style="${r(geo.zero)}"><span>0</span></div>`;
    for (let n = 1; n <= 36; n++) {
      html += `<div class="rl-cell ${RR.color(n)}" data-key="straight:${n}" data-n="${n}" style="${r(geo.cells[n])}"><span>${n}</span></div>`;
    }
    const labelOf = (k, o) => {
      if (o.label) return o.label;
      if (k === 'red') return '<i class="dia red"></i>';
      if (k === 'black') return '<i class="dia black"></i>';
      return { low: '1-18', high: '19-36', even: 'PAIR', odd: 'IMPAIR' }[k];
    };
    for (const [k, o] of Object.entries(geo.outside)) {
      html += `<div class="rl-out ${o.vertical ? 'vert' : ''}" data-key="${k}" style="${r(o)}"><span>${labelOf(k, o)}</span></div>`;
    }
    for (const z of geo.zones) html += `<div class="rl-zone l${z.layer}" data-key="${z.key}" style="${r(z)}"></div>`;
    board.innerHTML = html;
    const w = geo.wheel;
    Object.assign(A.$('.rl-wheel', root).style, { left: w.x + 'px', top: w.y + 'px', width: w.size + 'px', height: w.size + 'px' });
    layoutKey = String(portrait);
  }

  // ------------------------------------------------------------ mises
  function denoms(st) {
    const s = st.settings;
    let list = A.DENOMS.filter((d) => d >= s.minBet && d <= Math.max(s.minBet, s.maxTotal));
    if (list.length > 6) list = list.slice(0, 6);
    if (!list.length) list = [s.minBet];
    if (!list.includes(den)) den = list[0];
    return list;
  }

  async function placeBet(key) {
    const st = A.st;
    if (!st || st.phase !== 'betting' || !A.me || A.me.seat === null) return;
    denoms(st);
    const r = await A.act({ kind: 'roulette', op: 'bet', key, amount: den });
    if (r.ok) window.Sound.play('chip');
  }
  const op = (o) => A.act({ kind: 'roulette', op: o });
  const undo = () => op('undo');

  const touch = window.matchMedia && matchMedia('(hover: none)').matches;
  function hover(z) {
    A.$$('.rl-cell.hl, .rl-out.hl', root).forEach((e) => e.classList.remove('hl'));
    const tip = A.$('#rlTip', root);
    if (!z || touch) { tip.classList.add('hidden'); return; }
    const b = RR.parse(z.dataset.key);
    if (!b) return;
    b.nums.forEach((n) => { const c = A.$(`.rl-cell[data-n="${n}"]`, root); if (c) c.classList.add('hl'); });
    if (A.$(`.rl-out[data-key="${b.key}"]`, root)) A.$(`.rl-out[data-key="${b.key}"]`, root).classList.add('hl');
    tip.innerHTML = `<b>${A.esc(b.label)}</b> · paie ${b.mult}:1`;
    tip.classList.remove('hidden');
    const zr = z.getBoundingClientRect(), sr = root.getBoundingClientRect();
    const k = A.scale || 1;
    tip.style.left = ((zr.left + zr.width / 2 - sr.left) / k) + 'px';
    tip.style.top = ((zr.top - sr.top) / k - 8) + 'px';
  }

  // ------------------------------------------------------------ rendu
  function render(st) {
    if (layoutKey !== String(A.portrait)) buildBoard(A.portrait);
    renderChips(st);
    renderStrip(st);
    renderPlayers(st);
    renderResult(st);
    renderDock(st);
    root.classList.toggle('closed', st.phase !== 'betting');
  }

  function shortAmt(v) {
    return v >= 1e6 ? (v / 1e6).toFixed(v % 1e6 ? 1 : 0) + 'M' : v >= 1000 ? (v / 1000).toFixed(v % 1000 ? 1 : 0) + 'K' : String(Math.round(v * 100) / 100);
  }

  function renderChips(st) {
    const layer = A.$('#rlChips', root);
    const byKey = {};
    for (const p of st.players) {
      for (const [k, v] of Object.entries(p.bets || {})) {
        (byKey[k] = byKey[k] || { total: 0, mine: 0, colors: [] }).total += v;
        if (p.id === st.you) byKey[k].mine += v;
        if (byKey[k].colors.length < 4 && !byKey[k].colors.includes(p.color)) byKey[k].colors.push(p.color);
      }
    }
    const winKeys = new Set();
    if (st.phase === 'result') for (const p of st.players) for (const w of p.wins || []) winKeys.add(w.key);
    const sig = JSON.stringify([byKey, [...winKeys], st.phase, layoutKey]);
    if (layer.dataset.sig === sig) return;
    layer.dataset.sig = sig;
    let html = '';
    for (const [k, b] of Object.entries(byKey)) {
      const at = geo.anchor(k);
      if (!at) continue;
      const v = A.chipStack(b.total).pop() || 1;
      const ring = b.colors.length > 1 ? `conic-gradient(${b.colors.map((c, i) => `${c} ${(i * 100) / b.colors.length}% ${((i + 1) * 100) / b.colors.length}%`).join(',')})` : b.colors[0];
      const lost = st.phase === 'result' && !winKeys.has(k);
      html += `<div class="rl-chip ${b.mine ? 'mine' : ''} ${winKeys.has(k) ? 'won' : ''} ${lost ? 'lost' : ''}" style="left:${at.x}px;top:${at.y}px;--ring:${ring}" title="${A.esc(RR.parse(k).label)} : ${A.fmt(b.total)}${b.mine ? ' (dont vous : ' + A.fmt(b.mine) + ')' : ''}">
        ${A.chipHTML(v)}<b>${shortAmt(b.total)}</b></div>`;
    }
    layer.innerHTML = html;
  }

  function renderStrip(st) {
    const el = A.$('#rlStrip', root);
    const h = st.history.slice(-16).reverse();
    const sig = h.join(',') + st.phase;
    if (el.dataset.sig === sig) return;
    el.dataset.sig = sig;
    const hide = st.phase === 'spinning' ? 1 : 0; // on ne montre pas le résultat avant la fin de l'animation
    el.innerHTML = h.slice(hide).map((n, i) => `<span class="rl-n ${RR.color(n)} ${i === 0 && !hide ? 'last' : ''}">${n}</span>`).join('') || '<em>Aucun tirage</em>';
  }

  function renderPlayers(st) {
    const el = A.$('#rlPlayers', root);
    const list = st.players.filter((p) => p.seat !== null);
    el.innerHTML = list.map((p) => {
      const res = st.phase === 'result' && p.wagered ? (p.lastNet > 0 ? `<em class="pos">+${A.fmt(p.lastNet)}</em>` : p.lastNet < 0 ? `<em class="neg">${A.signed(p.lastNet)}</em>` : '<em>±0</em>') : '';
      return `<div class="rl-p ${p.id === st.you ? 'me' : ''}"><i style="background:${p.color}">${p.isBot ? '🤖' : A.esc(p.name.charAt(0).toUpperCase())}</i><span><b>${A.esc(p.name.replace(/^🤖\s*/, ''))}</b><small>${A.fmt(p.chips)}${p.wagered ? ' · misé ' + A.fmt(p.wagered) : ''}</small></span>${p.ready && st.phase === 'betting' ? '<u title="Prêt">✓</u>' : ''}${res}</div>`;
    }).join('');
  }

  function renderResult(st) {
    const el = A.$('#rlResult', root);
    A.$$('.rl-cell.win', root).forEach((c) => c.classList.remove('win'));
    if (st.phase !== 'result' || st.result === null) { el.classList.add('hidden'); return; }
    const n = st.result;
    const c = A.$(`.rl-cell[data-n="${n}"]`, root);
    if (c) c.classList.add('win');
    const traits = n === 0 ? 'ZÉRO' : `${RR.color(n) === 'red' ? 'ROUGE' : 'NOIR'} · ${n % 2 ? 'IMPAIR' : 'PAIR'} · ${n <= 18 ? 'MANQUE' : 'PASSE'}`;
    el.innerHTML = `<span class="rl-n big ${RR.color(n)}">${n}</span><small>${traits}</small>`;
    el.classList.remove('hidden');
  }

  function renderDock(st) {
    const me = A.me;
    const c = A.$('#dockCenter');
    const right = A.$('#dockRight');
    if (!me) return;
    const list = denoms(st);
    const key = JSON.stringify([st.phase, me.seat, me.wagered, me.ready, me.chips, den, st.canRebet, st.canRebuy, me.lastNet, st.result, list]);
    if (!A.dockKey(key)) return;
    if (me.seat === null) {
      c.innerHTML = `<div class="dock-msg">Vous êtes spectateur<small>Une place se libère ? Utilisez le bouton ci-contre.</small></div><button class="btn btn-gold" data-rl="sit">Prendre une place</button>`;
      right.innerHTML = '';
      return;
    }
    if (st.phase === 'lobby') {
      c.innerHTML = `<div class="dock-msg">Salon de la table<small>${st.hostId === st.you ? 'Réglez la table puis lancez la partie.' : 'En attente de l\'hôte…'}</small></div>`;
      right.innerHTML = '';
      return;
    }
    if (st.phase !== 'spinning' && !me.wagered && me.chips < st.settings.minBet && !st.settings.allowRebuy) {
      c.innerHTML = '<div class="dock-msg">Vous êtes à sec<small>La recave est désactivée sur cette table : vous pouvez regarder la partie.</small></div>';
      right.innerHTML = '';
      return;
    }
    if (st.phase === 'betting') {
      if (st.canRebuy) {
        c.innerHTML = `<div class="dock-msg">Plus assez de jetons</div><button class="btn btn-gold" data-rl="rebuy">Se recaver (+${A.fmt(st.settings.startingChips)})</button>`;
      } else {
        c.innerHTML = `
          <div class="chip-row">${list.map((d, i) => `<button class="chip-btn ${d === den ? 'sel' : ''}" data-den="${d}" title="Jeton de ${d} (touche ${i + 1})">${A.chipHTML(d)}</button>`).join('')}</div>
          <div class="btn-col">
            <button class="btn btn-ghost btn-sm" data-rl="undo" ${me.wagered ? '' : 'disabled'}>Annuler <kbd>⌫</kbd></button>
            <button class="btn btn-ghost btn-sm" data-rl="clear" ${me.wagered ? '' : 'disabled'}>Effacer</button>
          </div>
          <div class="btn-col">
            <button class="btn btn-ghost btn-sm" data-rl="rebet" ${st.canRebet && !me.wagered ? '' : 'disabled'}>Rejouer <kbd>R</kbd></button>
            <button class="btn btn-ghost btn-sm" data-rl="double" ${me.wagered ? '' : 'disabled'}>×2 <kbd>D</kbd></button>
          </div>
          <button class="btn ${me.ready ? 'btn-ghost' : 'btn-gold'} btn-lg" data-rl="ready" ${me.wagered ? '' : 'disabled'}>${me.ready ? 'Prêt ✓' : 'Lancer la bille'} <kbd>⏎</kbd></button>`;
      }
      right.innerHTML = `<div class="hint-box"><b>Misé : ${A.fmt(me.wagered)}</b> / ${A.fmt(st.settings.maxTotal)}<br><span class="muted">Clic sur un numéro = plein · bord = cheval · coin = carré · clic droit = annuler. <span data-countdown></span></span></div>`;
      return;
    }
    if (st.phase === 'spinning') {
      c.innerHTML = `<div class="dock-msg">Rien ne va plus<small>La bille tourne…</small></div>`;
      right.innerHTML = me.wagered ? `<div class="hint-box"><b>Misé : ${A.fmt(me.wagered)}</b></div>` : '';
      return;
    }
    if (st.phase === 'result') {
      const n = st.result;
      const head = n === null ? 'Résultat' : `Le ${n} ${n === 0 ? 'vert' : RR.color(n) === 'red' ? 'rouge' : 'noir'}`;
      const sub = me.wagered ? (me.lastNet > 0 ? `Gain ${A.signed(me.lastNet)}` : me.lastNet < 0 ? `Perte ${A.signed(me.lastNet)}` : 'Mise rendue') : 'Vous n\'avez pas misé.';
      c.innerHTML = `<div class="dock-msg">${head}<small>${sub} · Prochain tour dans <span data-countdown></span></small></div>` + (st.hostId === st.you ? '<button class="btn btn-ghost btn-sm" data-rl="lobby">Pause / salon</button>' : '');
      const wins = (me.wins || []).map((w) => `${A.esc(RR.parse(w.key).label)} +${A.fmt(w.got - w.amount)}`).join('<br>');
      right.innerHTML = wins ? `<div class="hint-box"><b>Mises gagnantes</b><br>${wins}</div>` : '';
    }
  }

  async function onDockClick(e) {
    const d = e.target.closest('[data-den]');
    if (d) { den = Number(d.dataset.den); window.Sound.play('click'); A.resetDock(); A.render(); return; }
    const b = e.target.closest('[data-rl]');
    if (!b || b.disabled) return;
    const what = b.dataset.rl;
    if (what === 'sit') return A.call('seat:take');
    if (what === 'rebuy') return A.call('rebuy');
    if (what === 'lobby') return A.call('room:lobby');
    if (what === 'ready') return A.act({ kind: 'roulette', op: 'ready', ready: !A.me.ready });
    const r = await op(what);
    if (r.ok) window.Sound.play(what === 'clear' || what === 'undo' ? 'click' : 'chip');
  }

  function onKey(e, key) {
    const st = A.st;
    if (!st || st.phase !== 'betting') return false;
    const list = denoms(st);
    const n = Number(e.key);
    if (n >= 1 && n <= list.length) { den = list[n - 1]; A.resetDock(); A.render(); return true; }
    if (e.key === 'Backspace') { e.preventDefault(); undo(); return true; }
    if (e.key === 'Enter' && A.me && A.me.wagered) { e.preventDefault(); A.act({ kind: 'roulette', op: 'ready', ready: !A.me.ready }); return true; }
    if (key === 'r') { op('rebet'); return true; }
    if (key === 'd') { op('double'); return true; }
    return false;
  }

  // ------------------------------------------------------------ animation de la roue
  const ease = (t) => 1 - Math.pow(1 - t, 3);
  function pocketAngle(n) { return RR.WHEEL.indexOf(n) * SECT; }

  function setWheel(rotor, ballG, ball, w, ballAbs, radius) {
    rotor.setAttribute('transform', `rotate(${w.toFixed(2)})`);
    ballG.setAttribute('transform', `rotate(${ballAbs.toFixed(2)})`);
    ball.setAttribute('cy', (-radius).toFixed(2));
  }

  function tick(now, st) {
    if (!root || !st) return;
    const rotor = root.querySelector('.rl-rotor');
    const ballG = root.querySelector('.rl-ball-g');
    const ball = root.querySelector('.rl-ball');
    if (!rotor) return;
    if (st.phase === 'spinning' && st.spin) {
      const sp = st.spin;
      if (spinKey !== sp.startedAt) { spinKey = sp.startedAt; spinW0 = wheelAngle; lastTickPocket = -1; }
      const t = Math.max(0, Math.min(1, (now - sp.startedAt) / sp.duration));
      const turns = 1.6 + (sp.seed % 50) / 100;
      const w = spinW0 + 360 * turns * ease(t);
      const travel = -360 * (7 + (sp.seed % 3));
      const rel = pocketAngle(sp.result) + travel * Math.pow(1 - t, 2.3);
      let radius = 200;
      if (t > 0.5 && t < 0.86) {
        const u = (t - 0.5) / 0.36;
        radius = 200 - (200 - 137) * ease(u) + Math.sin(u * Math.PI * 5) * 9 * (1 - u);
      } else if (t >= 0.86) radius = 137 + Math.sin((t - 0.86) * 60) * 2 * (1 - t);
      setWheel(rotor, ballG, ball, w, w + rel, radius);
      wheelAngle = w;
      restPocket = sp.result;
      // cliquetis de la bille sur les cases
      const pocket = Math.floor(Math.abs(rel) / SECT);
      if (t > 0.45 && t < 0.97 && pocket !== lastTickPocket && now - lastTickAt > 45) {
        lastTickPocket = pocket;
        lastTickAt = now;
        window.Sound.play('tick');
      }
      return;
    }
    // hors lancer : la roue tourne lentement, la bille reste dans sa case
    const dt = lastIdle ? Math.min(100, now - lastIdle) : 16;
    lastIdle = now;
    wheelAngle = (wheelAngle + dt * 0.012) % 360;
    if (restPocket === null && st.history.length) restPocket = st.history[st.history.length - 1];
    if (restPocket === null) setWheel(rotor, ballG, ball, wheelAngle, 0, 200);
    else setWheel(rotor, ballG, ball, wheelAngle, wheelAngle + pocketAngle(restPocket), 137);
  }

  function onState(prev, st, noAnim) {
    if (st.phase === 'result' && st.result !== null && prev && prev.phase === 'spinning' && resultShownRound !== st.round && !noAnim) {
      resultShownRound = st.round;
      const me = st.players.find((p) => p.id === st.you);
      if (me && me.wagered) {
        if (me.lastNet > 0) {
          A.centerMsg('+' + A.fmt(me.lastNet), `Le ${st.result} · gagné`, 'pos');
          const straight = (me.wins || []).some((w) => RR.parse(w.key).type === 'straight');
          window.Sound.play(straight ? 'blackjack' : 'win');
          A.confetti(straight ? 220 : 90);
        } else if (me.lastNet < 0) { A.centerMsg(A.signed(me.lastNet), `Le ${st.result}`, 'neg'); window.Sound.play('lose'); }
        else { A.centerMsg('ÉGALITÉ', `Le ${st.result}`); window.Sound.play('push'); }
      }
    }
    if (st.phase === 'spinning' && prev && prev.phase === 'betting' && A.portrait) {
      A.$('#stageWrap').scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  function onFx(f) {
    if (f.type === 'spin') { window.Sound.play('shuffle'); return true; }
    return false;
  }

  // ------------------------------------------------------------ côté coque
  window.GameUI = window.GameUI || {};
  window.GameUI.roulette = {
    mount,
    render,
    tick,
    onState,
    onFx,
    onKey,
    onDockClick,
    settledPhase: 'result',
    pausable: ['betting', 'result'],
    historyTitle: 'Derniers numéros',
    size(portrait) { const g = geometry(portrait); return { W: g.W, H: g.H }; },
    onOrientation() { layoutKey = ''; },
    liveCards() { return []; },
    topInfo(st) {
      const s = st.settings;
      const labels = { lobby: 'Salon', betting: 'Faites vos jeux', spinning: 'Rien ne va plus', result: 'Résultat' };
      return `<span>Mise <b>${A.fmt(s.minBet)}–${A.fmt(s.maxTotal)}</b></span><span>Phase <b>${labels[st.phase] || st.phase}</b></span>`;
    },
    historyHTML(st) {
      const h = st.history;
      if (!h.length) return '<span class="muted" style="background:none">Aucun tirage.</span>';
      const red = h.filter((n) => RR.color(n) === 'red').length;
      const zero = h.filter((n) => n === 0).length;
      const cnt = {};
      h.forEach((n) => { cnt[n] = (cnt[n] || 0) + 1; });
      const hot = Object.entries(cnt).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([n, c]) => `<span class="rl-n ${RR.color(+n)}" title="${c} fois">${n}</span>`).join('');
      return `<div class="rl-hist">${h.slice().reverse().map((n) => `<span class="rl-n ${RR.color(n)}">${n}</span>`).join('')}</div>
        <p class="muted" style="font-size:12px;margin:10px 0 6px">Sur ${h.length} tirages : rouge ${Math.round((100 * red) / h.length)} % · noir ${Math.round((100 * (h.length - red - zero)) / h.length)} % · zéro ${zero}</p>
        <div class="rl-hist"><small class="muted" style="width:100%">Numéros chauds</small>${hot}</div>`;
    },
    rulesHTML(st) {
      const s = st.settings;
      return `<h4>Roulette européenne</h4>
        <p>37 cases (0 à 36). Misez sur le tapis pendant le temps imparti, puis la bille est lancée. Le tirage est fait côté serveur (aléatoire cryptographique) au moment du « rien ne va plus ».</p>
        <table class="pay">
          <tr><td>Plein (1 numéro)</td><td>35:1</td></tr><tr><td>Cheval (2, bord entre deux cases)</td><td>17:1</td></tr>
          <tr><td>Transversale (3, bord extérieur) · Trio avec le 0</td><td>11:1</td></tr><tr><td>Carré (4, coin) · Premiers quatre 0-1-2-3</td><td>8:1</td></tr>
          <tr><td>Sixain (6, coin extérieur)</td><td>5:1</td></tr><tr><td>Douzaine · Colonne</td><td>2:1</td></tr>
          <tr><td>Rouge/Noir · Pair/Impair · Manque/Passe</td><td>1:1</td></tr></table>
        <h4>Cette table</h4>
        <ul><li>Mise minimale ${A.fmt(s.minBet)} · maximum ${A.fmt(s.maxTotal)} par tour · ${A.fmt(s.maxStraight)} par plein</li>
        <li>${s.betTime} s pour miser (lancement anticipé quand tout le monde est prêt)</li>
        <li>${s.laPartage ? 'La partage : sur le zéro, les chances simples rendent la moitié' : 'Sur le zéro, les chances simples perdent'}</li></ul>
        <h4>Raccourcis</h4><ul><li><kbd>1</kbd>…<kbd>6</kbd> jeton · <kbd>⌫</kbd> annuler · <kbd>R</kbd> rejouer · <kbd>D</kbd> doubler · <kbd>⏎</kbd> prêt</li></ul>`;
    },
    fields: [
      { k: 'minBet', label: 'Mise minimale (jeton)', type: 'number', min: 1 },
      { k: 'maxTotal', label: 'Mise max par tour', type: 'number', min: 1 },
      { k: 'maxStraight', label: 'Mise max sur un plein', type: 'number', min: 1 },
      { k: 'startingChips', label: 'Cave de départ', type: 'number', min: 10 },
      { k: 'betTime', label: 'Temps pour miser (s)', type: 'number', min: 8, max: 120 },
      { k: 'maxSeats', label: 'Places', type: 'select', num: true, opts: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => [n, n + (n > 1 ? ' places' : ' place')]) },
      { k: 'dealerSpeed', label: 'Vitesse', type: 'select', opts: [['slow', 'Posée'], ['normal', 'Normale'], ['fast', 'Rapide']] },
      { k: 'laPartage', label: 'La partage (zéro : moitié rendue)', type: 'toggle' },
      { k: 'allowRebuy', label: 'Recave autorisée', type: 'toggle' },
      { k: 'roast', label: 'Croupier insolent (langage grossier, 18+)', type: 'toggle' },
      { k: 'roastHard', label: 'Sans filtre : encore plus cru + commente tout (18+)', type: 'toggle' },
      { k: 'isPrivate', label: 'Table privée (cachée de la liste des tables)', type: 'toggle' }
    ]
  };
})();
