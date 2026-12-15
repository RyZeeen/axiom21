/* AXIOM 21 — interface Baccara (Punto Banco) */
(function () {
  'use strict';
  let A;
  let root;
  let den = 0;
  let built = '';
  let shownRound = -1;
  const SPOT = {
    player: { label: 'JOUEUR', pay: '1:1' },
    banker: { label: 'BANQUE', pay: '0,95:1' },
    tie: { label: 'ÉGALITÉ', pay: '8:1' },
    ppair: { label: 'PAIRE JOUEUR', pay: '11:1' },
    bpair: { label: 'PAIRE BANQUE', pay: '11:1' }
  };
  const G = {
    land: {
      W: 1280, H: 720,
      felt: { x: 40, y: 60, w: 1200, h: 610 },
      boxP: { x: 250, y: 150, w: 300, h: 170 }, boxB: { x: 730, y: 150, w: 300, h: 170 },
      spots: { player: { x: 250, y: 360, w: 300, h: 150 }, tie: { x: 570, y: 360, w: 140, h: 150 }, banker: { x: 730, y: 360, w: 300, h: 150 }, ppair: { x: 250, y: 522, w: 300, h: 56 }, bpair: { x: 730, y: 522, w: 300, h: 56 } },
      road: { x: 1060, y: 330, w: 166, h: 250 }, players: { x: 60, y: 600, w: 1160 }, shoe: { x: 1080, y: 150 }
    },
    port: {
      W: 800, H: 1180,
      felt: { x: 16, y: 60, w: 768, h: 1100 },
      boxP: { x: 40, y: 150, w: 350, h: 180 }, boxB: { x: 410, y: 150, w: 350, h: 180 },
      spots: { player: { x: 40, y: 370, w: 350, h: 170 }, banker: { x: 410, y: 370, w: 350, h: 170 }, tie: { x: 220, y: 556, w: 360, h: 100 }, ppair: { x: 40, y: 672, w: 350, h: 70 }, bpair: { x: 410, y: 672, w: 350, h: 70 } },
      road: { x: 40, y: 770, w: 720, h: 200 }, players: { x: 40, y: 990, w: 720 }, shoe: { x: 640, y: 60 }
    }
  };
  const geo = () => (A.portrait ? G.port : G.land);
  const box = (r) => `left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px`;

  function mount() {
    A = window.AX;
    root = A.$('#stage-baccarat');
    root.innerHTML = `<div class="bc-felt"></div>
      <div class="bc-box p"><span>JOUEUR</span><b class="bc-score" id="bcPS"></b><div class="bc-cards" id="bcPC"></div></div>
      <div class="bc-box b"><span>BANQUE</span><b class="bc-score" id="bcBS"></b><div class="bc-cards" id="bcBC"></div></div>
      <div id="bcSpots"></div>
      <div class="bc-shoe" data-shoe><div class="bc-shoe-in"></div><small id="bcShoe"></small></div>
      <div class="bc-road" id="bcRoad"></div>
      <div class="rl-players bc-players" id="bcPlayers"></div>`;
    A.$('#bcSpots', root).addEventListener('click', (e) => {
      const s = e.target.closest('[data-spot]');
      if (s) bet(s.dataset.spot);
    });
    A.$('#bcSpots', root).addEventListener('contextmenu', (e) => { if (e.target.closest('[data-spot]')) { e.preventDefault(); A.act({ kind: 'baccarat', op: 'undo' }); } });
  }

  function build() {
    const g = geo();
    Object.assign(A.$('.bc-felt', root).style, { left: g.felt.x + 'px', top: g.felt.y + 'px', width: g.felt.w + 'px', height: g.felt.h + 'px' });
    A.$('.bc-box.p', root).setAttribute('style', box(g.boxP));
    A.$('.bc-box.b', root).setAttribute('style', box(g.boxB));
    A.$('#bcSpots', root).innerHTML = Object.entries(g.spots).map(([k, r]) =>
      `<div class="bc-spot ${k}" data-spot="${k}" style="${box(r)}"><b>${SPOT[k].label}</b><small>paie ${SPOT[k].pay}</small><div class="bc-stack"></div></div>`).join('');
    A.$('#bcRoad', root).setAttribute('style', box(g.road));
    Object.assign(A.$('#bcPlayers', root).style, { left: g.players.x + 'px', top: g.players.y + 'px', width: g.players.w + 'px' });
    Object.assign(A.$('.bc-shoe', root).style, { left: g.shoe.x + 'px', top: g.shoe.y + 'px' });
    built = String(A.portrait);
  }

  function denoms(st) {
    const s = st.settings;
    let list = A.DENOMS.filter((d) => d <= s.maxBet && d * 20 >= s.minBet);
    if (list.length > 6) list = list.slice(list.length - 6);
    if (!list.length) list = [s.minBet];
    if (!list.includes(den)) den = list.find((d) => d >= s.minBet) || list[0];
    return list;
  }

  async function bet(spot) {
    const st = A.st;
    if (!st || st.phase !== 'betting' || !A.me || A.me.seat === null) return;
    denoms(st);
    // première mise sur Joueur/Banque : au moins la mise minimale
    const cur = (A.me.bets || {})[spot] || 0;
    let amount = den;
    if ((spot === 'player' || spot === 'banker') && cur + amount < st.settings.minBet) amount = st.settings.minBet - cur;
    const r = await A.act({ kind: 'baccarat', op: 'bet', spot, amount });
    if (r.ok) window.Sound.play('chip');
  }

  function render(st) {
    if (built !== String(A.portrait)) build();
    const t = st.table;
    A.syncHand(A.$('#bcPC', root), t.player);
    A.syncHand(A.$('#bcBC', root), t.banker);
    A.$$('.bc-cards', root).forEach((h) => { const c3 = h.children[2]; if (c3) c3.classList.add('third'); });
    const ps = A.$('#bcPS', root), bs = A.$('#bcBS', root);
    ps.textContent = t.player.length ? t.pt : '';
    bs.textContent = t.banker.length ? t.bt : '';
    A.$('.bc-box.p', root).classList.toggle('win', st.phase === 'result' && t.winner === 'player');
    A.$('.bc-box.b', root).classList.toggle('win', st.phase === 'result' && t.winner === 'banker');
    A.$$('.bc-box', root).forEach((b) => b.classList.toggle('tie', st.phase === 'result' && t.winner === 'tie'));
    renderSpots(st);
    renderRoad(st);
    renderPlayers(st);
    A.$('#bcShoe', root).textContent = st.shoe ? `${st.shoe.remaining} cartes` : '';
    renderDock(st);
    root.classList.toggle('closed', st.phase !== 'betting');
  }

  function renderSpots(st) {
    const winSpots = new Set();
    if (st.phase === 'result') {
      const t = st.table;
      winSpots.add(t.winner);
      if (t.player[0] && t.player[1] && t.player[0].rank === t.player[1].rank) winSpots.add('ppair');
      if (t.banker[0] && t.banker[1] && t.banker[0].rank === t.banker[1].rank) winSpots.add('bpair');
    }
    for (const k of Object.keys(SPOT)) {
      const el = root.querySelector(`.bc-spot[data-spot="${k}"]`);
      if (!el) continue;
      let total = 0, mine = 0;
      const colors = [];
      for (const p of st.players) {
        const v = (p.bets || {})[k] || 0;
        if (!v) continue;
        total += v;
        if (p.id === st.you) mine += v;
        if (colors.length < 4) colors.push(p.color);
      }
      el.classList.toggle('won', winSpots.has(k));
      el.classList.toggle('lost', st.phase === 'result' && !winSpots.has(k) && total > 0);
      const stk = A.$('.bc-stack', el);
      const sig = total + '|' + mine;
      if (stk.dataset.k !== sig) {
        stk.dataset.k = sig;
        stk.innerHTML = total ? `<div class="stack">${A.chipStack(total).slice(-6).map((v, j) => A.chipHTML(v, `style="top:${-j * 3}px"`)).join('')}</div><em>${A.fmt(total)}${mine && mine !== total ? ` <u>vous ${A.fmt(mine)}</u>` : ''}</em><i class="bc-dots">${colors.map((c) => `<s style="background:${c}"></s>`).join('')}</i>` : '';
      }
    }
  }

  function renderRoad(st) {
    const el = A.$('#bcRoad', root);
    const h = st.history;
    const sig = h.length + '|' + (h[h.length - 1] ? JSON.stringify(h[h.length - 1]) : '') + A.portrait;
    if (el.dataset.k === sig) return;
    el.dataset.k = sig;
    const rows = 6;
    const cols = Math.floor(geo().road.w / 26);
    const shown = h.slice(-(rows * cols));
    el.innerHTML = `<div class="bc-road-h"><b>Tableau</b><span class="p">J ${h.filter((x) => x.w === 'player').length}</span><span class="b">B ${h.filter((x) => x.w === 'banker').length}</span><span class="t">É ${h.filter((x) => x.w === 'tie').length}</span></div>
      <div class="bc-beads" style="grid-template-rows:repeat(${rows},22px)">${shown.map((x) => `<i class="${x.w[0]}${x.pp ? ' pp' : ''}${x.bp ? ' bp' : ''}" title="${x.p}-${x.b}">${x.w === 'tie' ? x.p : x.w === 'player' ? 'J' : 'B'}</i>`).join('')}</div>`;
  }

  function renderPlayers(st) {
    const el = A.$('#bcPlayers', root);
    el.innerHTML = st.players.filter((p) => p.seat !== null).map((p) => {
      const res = st.phase === 'result' && p.wagered ? (p.lastNet > 0 ? `<em class="pos">+${A.fmt(p.lastNet)}</em>` : p.lastNet < 0 ? `<em class="neg">${A.signed(p.lastNet)}</em>` : '<em>±0</em>') : '';
      return `<div class="rl-p ${p.id === st.you ? 'me' : ''}"><i style="background:${p.color}">${p.isBot ? '🤖' : A.esc(p.name.charAt(0).toUpperCase())}</i><span><b>${A.esc(p.name.replace(/^🤖\s*/, ''))}</b><small>${A.fmt(p.chips)}${p.wagered ? ' · misé ' + A.fmt(p.wagered) : ''}</small></span>${p.ready && st.phase === 'betting' ? '<u>✓</u>' : ''}${res}</div>`;
    }).join('');
  }

  function renderDock(st) {
    const me = A.me;
    if (!me) return;
    const c = A.$('#dockCenter');
    const right = A.$('#dockRight');
    const list = denoms(st);
    const key = JSON.stringify([st.phase, me.seat, me.wagered, me.ready, me.chips, den, st.canRebet, st.canRebuy, me.lastNet, st.table.winner, list]);
    if (!A.dockKey(key)) return;
    if (me.seat === null) {
      c.innerHTML = `<div class="dock-msg">Vous êtes spectateur</div><button class="btn btn-gold" data-bc="sit">Prendre une place</button>`;
      right.innerHTML = '';
      return;
    }
    if (st.phase === 'lobby') {
      c.innerHTML = `<div class="dock-msg">Salon de la table<small>${st.hostId === st.you ? 'Réglez la table puis lancez la partie.' : 'En attente de l\'hôte…'}</small></div>`;
      right.innerHTML = '';
      return;
    }
    if (st.phase !== 'dealing' && !me.wagered && me.chips < st.settings.minBet && !st.settings.allowRebuy) {
      c.innerHTML = '<div class="dock-msg">Vous êtes à sec<small>La recave est désactivée sur cette table : vous pouvez regarder la partie.</small></div>';
      right.innerHTML = '';
      return;
    }
    if (st.phase === 'betting') {
      if (st.canRebuy) {
        c.innerHTML = `<div class="dock-msg">Plus assez de jetons</div><button class="btn btn-gold" data-bc="rebuy">Se recaver (+${A.fmt(st.settings.startingChips)})</button>`;
        right.innerHTML = '';
        return;
      }
      c.innerHTML = `
        <div class="chip-row">${list.map((d, i) => `<button class="chip-btn ${d === den ? 'sel' : ''}" data-den="${d}" title="Jeton de ${d} (touche ${i + 1})">${A.chipHTML(d)}</button>`).join('')}</div>
        <div class="btn-col">
          <button class="btn btn-ghost btn-sm" data-bc="undo" ${me.wagered ? '' : 'disabled'}>Annuler <kbd>⌫</kbd></button>
          <button class="btn btn-ghost btn-sm" data-bc="clear" ${me.wagered ? '' : 'disabled'}>Effacer</button>
        </div>
        <button class="btn btn-ghost btn-sm" data-bc="rebet" ${st.canRebet && !me.wagered ? '' : 'disabled'}>Rejouer <kbd>R</kbd></button>
        <button class="btn ${me.ready ? 'btn-ghost' : 'btn-gold'} btn-lg" data-bc="ready" ${me.wagered ? '' : 'disabled'}>${me.ready ? 'Prêt ✓' : 'Distribuer'} <kbd>⏎</kbd></button>`;
      right.innerHTML = `<div class="hint-box"><b>Misé : ${A.fmt(me.wagered)}</b><br><span class="muted">Cliquez Joueur, Banque ou Égalité sur le tapis (raccourcis <kbd>J</kbd> <kbd>B</kbd> <kbd>E</kbd>). <span data-countdown></span></span></div>`;
      return;
    }
    if (st.phase === 'dealing') {
      c.innerHTML = '<div class="dock-msg">Rien ne va plus<small>Le croupier distribue…</small></div>';
      right.innerHTML = '';
      return;
    }
    const t = st.table;
    const head = t.winner === 'tie' ? `Égalité ${t.pt}-${t.bt}` : `${t.winner === 'player' ? 'Joueur' : 'Banque'} gagne ${Math.max(t.pt, t.bt)}-${Math.min(t.pt, t.bt)}`;
    const sub = me.wagered ? (me.lastNet > 0 ? `Gain ${A.signed(me.lastNet)}` : me.lastNet < 0 ? `Perte ${A.signed(me.lastNet)}` : 'Mise rendue') : 'Vous n\'avez pas misé.';
    c.innerHTML = `<div class="dock-msg">${head}<small>${sub} · Prochain coup dans <span data-countdown></span></small></div>` + (st.hostId === st.you ? '<button class="btn btn-ghost btn-sm" data-bc="lobby">Pause / salon</button>' : '');
    right.innerHTML = '';
  }

  async function onDockClick(e) {
    const d = e.target.closest('[data-den]');
    if (d) { den = Number(d.dataset.den); window.Sound.play('click'); A.resetDock(); A.render(); return; }
    const b = e.target.closest('[data-bc]');
    if (!b || b.disabled) return;
    const w = b.dataset.bc;
    if (w === 'sit') return A.call('seat:take');
    if (w === 'rebuy') return A.call('rebuy');
    if (w === 'lobby') return A.call('room:lobby');
    if (w === 'ready') return A.act({ kind: 'baccarat', op: 'ready', ready: !A.me.ready });
    const r = await A.act({ kind: 'baccarat', op: w });
    if (r.ok) window.Sound.play(w === 'rebet' ? 'chip' : 'click');
  }

  function onKey(e, key) {
    const st = A.st;
    if (!st || st.phase !== 'betting') return false;
    const list = denoms(st);
    const n = Number(e.key);
    if (n >= 1 && n <= list.length) { den = list[n - 1]; A.resetDock(); A.render(); return true; }
    if (key === 'j') bet('player');
    else if (key === 'b') bet('banker');
    else if (key === 'e') bet('tie');
    else if (key === 'r') A.act({ kind: 'baccarat', op: 'rebet' });
    else if (e.key === 'Backspace') { e.preventDefault(); A.act({ kind: 'baccarat', op: 'undo' }); }
    else if (e.key === 'Enter' && A.me && A.me.wagered) { e.preventDefault(); A.act({ kind: 'baccarat', op: 'ready', ready: !A.me.ready }); }
    else return false;
    return true;
  }

  function onState(prev, st, noAnim) {
    if (st.phase === 'result' && prev && prev.phase === 'dealing' && shownRound !== st.round && !noAnim) {
      shownRound = st.round;
      const me = st.players.find((p) => p.id === st.you);
      if (me && me.wagered) {
        if (me.lastNet > 0) {
          const big = (me.wins || []).some((w) => w.spot === 'tie' || w.spot.endsWith('pair'));
          A.centerMsg('+' + A.fmt(me.lastNet), big ? 'Gros coup !' : 'Gagné', 'pos');
          window.Sound.play(big ? 'blackjack' : 'win');
          if (big) A.confetti(160);
        } else if (me.lastNet < 0) { A.centerMsg(A.signed(me.lastNet), 'Perdu', 'neg'); window.Sound.play('lose'); }
        else { A.centerMsg('ÉGALITÉ', 'Mise rendue'); window.Sound.play('push'); }
      }
    }
  }

  window.GameUI = window.GameUI || {};
  window.GameUI.baccarat = {
    mount,
    render,
    onState,
    onKey,
    onDockClick,
    settledPhase: 'result',
    pausable: ['betting', 'result'],
    historyTitle: 'Tableau des coups',
    size(portrait) { const g = portrait ? G.port : G.land; return { W: g.W, H: g.H }; },
    onOrientation() { built = ''; },
    liveCards(st) { return st.table.player.map((c) => c.id).concat(st.table.banker.map((c) => c.id)); },
    topInfo(st) {
      const labels = { lobby: 'Salon', betting: 'Faites vos jeux', dealing: 'Distribution', result: 'Résultat' };
      return `<span>Mises <b>${A.fmt(st.settings.minBet)}–${A.fmt(st.settings.maxBet)}</b></span><span>Phase <b>${labels[st.phase] || st.phase}</b></span>`;
    },
    historyHTML(st) {
      if (!st.history.length) return '<span class="muted" style="background:none">Aucun coup joué.</span>';
      return '<div class="rl-hist">' + st.history.slice().reverse().map((x) => `<span class="bc-b ${x.w[0]}">${x.w === 'tie' ? 'É' : x.w === 'player' ? 'J' : 'B'} ${x.p}-${x.b}</span>`).join('') + '</div>';
    },
    rulesHTML(st) {
      const s = st.settings;
      return `<h4>Baccara (Punto Banco)</h4>
        <p>Pariez sur la main qui s'approchera le plus de 9 : <b>Joueur</b> ou <b>Banque</b> (ou l'égalité). Les figures et les 10 valent 0, l'As 1 ; on ne garde que le chiffre des unités (7 + 8 = 5).</p>
        <p>Le croupier tire automatiquement selon la règle fixe de la troisième carte : 8 ou 9 d'entrée = « naturel », personne ne tire ; le Joueur tire à 0-5 ; la Banque tire selon son total et la 3ᵉ carte du Joueur.</p>
        <table class="pay"><tr><td>Joueur</td><td>1:1</td></tr><tr><td>Banque (commission 5 %)</td><td>0,95:1</td></tr><tr><td>Égalité (Joueur/Banque remboursés)</td><td>8:1</td></tr><tr><td>Paire Joueur / Paire Banque</td><td>11:1</td></tr></table>
        <h4>Cette table</h4><ul><li>Joueur/Banque de ${A.fmt(s.minBet)} à ${A.fmt(s.maxBet)} · Égalité et paires jusqu'à ${A.fmt(s.maxSide)}</li><li>Sabot de ${s.decks} jeux · ${s.betTime} s pour miser</li></ul>
        <h4>Raccourcis</h4><ul><li><kbd>1</kbd>…<kbd>6</kbd> jeton · <kbd>J</kbd> Joueur · <kbd>B</kbd> Banque · <kbd>E</kbd> Égalité · <kbd>⌫</kbd> annuler · <kbd>⏎</kbd> distribuer</li></ul>`;
    },
    fields: [
      { k: 'minBet', label: 'Mise minimale', type: 'number', min: 1 },
      { k: 'maxBet', label: 'Mise maximale (Joueur/Banque)', type: 'number', min: 1 },
      { k: 'maxSide', label: 'Max Égalité / Paires', type: 'number', min: 1 },
      { k: 'startingChips', label: 'Cave de départ', type: 'number', min: 10 },
      { k: 'betTime', label: 'Temps pour miser (s)', type: 'number', min: 5, max: 120 },
      { k: 'decks', label: 'Jeux dans le sabot', type: 'select', num: true, opts: [[6, '6 jeux'], [8, '8 jeux']] },
      { k: 'maxSeats', label: 'Places', type: 'select', num: true, opts: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => [n, n + (n > 1 ? ' places' : ' place')]) },
      { k: 'dealerSpeed', label: 'Vitesse', type: 'select', opts: [['slow', 'Posée'], ['normal', 'Normale'], ['fast', 'Rapide']] },
      { k: 'allowRebuy', label: 'Recave autorisée', type: 'toggle' },
      { k: 'roast', label: 'Croupier insolent (langage grossier, 18+)', type: 'toggle' },
      { k: 'roastHard', label: 'Sans filtre : encore plus cru + commente tout (18+)', type: 'toggle' },
      { k: 'isPrivate', label: 'Table privée (cachée de la liste des tables)', type: 'toggle' }
    ]
  };
})();
