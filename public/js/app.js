/* AXIOM 21 — client */
(function () {
  'use strict';

  // ================================================================ utilitaires
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n) => (Math.round(Number(n || 0) * 100) / 100).toLocaleString('fr-FR', { maximumFractionDigits: 2 });
  const signed = (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + fmt(Math.abs(n));
  const DENOMS = [1, 5, 25, 100, 500, 1000, 5000, 25000];
  const PREFS_KEY = 'axiom21.prefs';
  const SESSION_KEY = 'axiom21.session';
  const store = {
    get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (_) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} },
    del(k) { try { localStorage.removeItem(k); } catch (_) {} }
  };

  const prefs = Object.assign({ name: '', back: 'royal', sound: true, voice: false, autoHint: false, game: 'blackjack' }, store.get(PREFS_KEY, {}));
  const savePrefs = () => store.set(PREFS_KEY, prefs);
  let session = store.get(SESSION_KEY, null);
  // Identifiant de ce navigateur : la table retrouve votre solde si vous partez et revenez.
  if (!/^[a-f0-9]{32}$/.test(prefs.device || '')) {
    const b = new Uint8Array(16);
    (window.crypto || window.msCrypto).getRandomValues(b);
    prefs.device = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
    store.set(PREFS_KEY, prefs);
  }

  const S = {
    socket: null,
    st: null,
    me: null,
    offset: 0,
    scale: 1,
    draft: 0,
    side: { pp: 0, t3: 0 },
    target: 'main',
    last: { main: 0, pp: 0, t3: 0 },
    sideShownRound: -1,
    lastBet: 0,
    hint: null,
    showHint: false,
    seatCount: 0,
    dockKey: '',
    noAnim: true,
    netShownRound: -1,
    settingsOpen: false,
    unread: 0,
    leaveArmed: 0,
    rulesKey: '',
    settingsFormKey: ''
  };
  Sound.enabled = prefs.sound;

  // ================================================================ toasts & effets
  function toast(msg, kind = '') {
    const el = document.createElement('div');
    el.className = 'toast ' + kind;
    el.textContent = msg;
    $('#toasts').appendChild(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 320); }, 3200);
  }

  function centerMsg(big, sub = '', cls = '') {
    const box = $('#centerMsg');
    box.innerHTML = `<div class="big ${cls}">${esc(big)}</div>${sub ? `<div class="sub">${esc(sub)}</div>` : ''}`;
    clearTimeout(centerMsg.t);
    centerMsg.t = setTimeout(() => { box.innerHTML = ''; }, 2700);
  }

  const confetti = (() => {
    const cv = $('#confetti');
    const ctx = cv.getContext('2d');
    let parts = [];
    let running = false;
    function resize() {
      const d = window.devicePixelRatio || 1;
      cv.width = innerWidth * d;
      cv.height = innerHeight * d;
      ctx.setTransform(d, 0, 0, d, 0, 0);
    }
    addEventListener('resize', resize);
    resize();
    function loop() {
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      parts = parts.filter((p) => p.life > 0);
      for (const p of parts) {
        p.vy += 0.22; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.rot += p.vr; p.life -= 1;
        ctx.save();
        ctx.globalAlpha = Math.min(1, p.life / 40);
        ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.fillStyle = p.c;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.rot * 2)));
        ctx.restore();
      }
      if (parts.length) requestAnimationFrame(loop);
      else { running = false; ctx.clearRect(0, 0, innerWidth, innerHeight); }
    }
    return function burst(n = 160) {
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const colors = ['#f6e08e', '#d9b45a', '#5ef2e6', '#ffffff', '#e0475a', '#36d686'];
      for (let i = 0; i < n; i++) {
        const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.6;
        const sp = 8 + Math.random() * 10;
        parts.push({ x: innerWidth / 2, y: innerHeight * 0.55, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, w: 6 + Math.random() * 6, h: 8 + Math.random() * 8, c: colors[i % colors.length], life: 120 + Math.random() * 60 });
      }
      if (!running) { running = true; requestAnimationFrame(loop); }
    };
  })();

  // ================================================================ réseau
  function emit(ev, payload) {
    return new Promise((res) => {
      if (!S.socket || !S.socket.connected) return res({ ok: false, error: 'Connexion au serveur perdue.' });
      S.socket.timeout(8000).emit(ev, payload || {}, (err, r) => res(err ? { ok: false, error: 'Le serveur ne répond pas.' } : (r || { ok: false, error: 'Réponse vide.' })));
    });
  }
  async function call(ev, payload) {
    const r = await emit(ev, payload);
    if (!r.ok) { toast(r.error, 'err'); Sound.play('error'); }
    return r;
  }

  function connect() {
    if (window.__ioFailed || typeof io !== 'function') {
      toast('Serveur de jeu injoignable. Vérifiez SERVER_URL dans config.js.', 'err');
      return;
    }
    const url = (window.BJ_CONFIG && window.BJ_CONFIG.SERVER_URL) || undefined;
    const socket = io(url, { transports: ['websocket', 'polling'], reconnectionDelayMax: 4000 });
    S.socket = socket;
    let warned = false;

    socket.on('connect', async () => {
      warned = false;
      if (!session) startRoomsPolling();
      if (session && session.code && session.token) {
        const r = await emit('room:resume', session);
        if (r.ok) enterGame(r.code);
        else {
          if (S.st) toast(r.error, 'err');
          clearSession();
          showHome();
        }
      }
    });
    socket.on('connect_error', () => {
      if (!warned) { warned = true; toast('Connexion au serveur impossible, nouvelle tentative…', 'err'); }
    });
    socket.on('disconnect', (reason) => {
      if (S.st && reason !== 'io client disconnect') toast('Connexion perdue — reconnexion…', 'err');
    });
    socket.on('state', onState);
    socket.on('dealer:say', onSay);
    socket.on('fx', onFx);
    socket.on('chat', onChat);
    socket.on('kicked', () => {
      toast('Vous avez été exclu de la table.', 'err');
      clearSession();
      showHome();
    });
    socket.on('session:replaced', () => {
      socket.emit('session:ack-replaced');
      toast('Cette place a été reprise dans une autre fenêtre.', 'err');
      S.st = null;
      showHome();
    });
  }

  function saveSession(code, token) {
    session = { code, token };
    store.set(SESSION_KEY, session);
  }
  function clearSession() {
    session = null;
    store.del(SESSION_KEY);
  }

  // ================================================================ écrans
  function showHome() {
    $('#game').classList.add('hidden');
    $('#home').classList.remove('hidden');
    startRoomsPolling();
    S.st = null;
    S.me = null;
    $('#seats').innerHTML = '';
    $('#dealerHand').innerHTML = '';
    S.seatCount = 0;
    S.settingsFormKey = '';
    delete document.body.dataset.game;
    placeDealer();
    document.body.classList.remove('is-host');
    const url = new URL(location.href);
    url.searchParams.delete('room');
    history.replaceState(null, '', url);
  }

  function enterGame(code) {
    clearInterval(roomsTimer);
    $('#home').classList.add('hidden');
    $('#game').classList.remove('hidden');
    const url = new URL(location.href);
    url.searchParams.set('room', code);
    history.replaceState(null, '', url);
    S.noAnim = true;
    if (innerWidth < 1100) $('#side').classList.add('closed');
    fit();
  }

  // ================================================================ accueil
  const GAME_INFO = {
    blackjack: { label: 'Blackjack', icon: '♠', sub: 'Battez AXIOM, side bets' },
    poker: { label: 'Poker', icon: '♣', sub: "Texas Hold'em No-Limit" },
    roulette: { label: 'Roulette', icon: '◎', sub: 'Européenne, un zéro' },
    baccarat: { label: 'Baccara', icon: '♦', sub: 'Punto Banco' }
  };
  const gameOf = () => (S.st && S.st.game) || 'blackjack';
  const UI = () => (gameOf() === 'blackjack' ? null : window.GameUI && window.GameUI[gameOf()]);

  function buildHome() {
    const gp = $('#gamePicker');
    gp.innerHTML = Object.entries(GAME_INFO).map(([k, g]) =>
      `<button type="button" class="game-opt ${prefs.game === k ? 'sel' : ''}" data-game="${k}"><i>${g.icon}</i><b>${g.label}</b><small>${g.sub}</small></button>`).join('');
    gp.addEventListener('click', (e) => {
      const b = e.target.closest('.game-opt');
      if (!b) return;
      prefs.game = b.dataset.game;
      savePrefs();
      $$('.game-opt').forEach((x) => x.classList.toggle('sel', x === b));
      $('#btnCreateLabel').textContent = 'Créer une table de ' + GAME_INFO[prefs.game].label;
      Sound.play('click');
    });
    $('#btnCreateLabel').textContent = 'Créer une table de ' + GAME_INFO[prefs.game].label;
    const picker = $('#backPicker');
    picker.innerHTML = Object.entries(Cards.BACKS).map(([k, b]) =>
      `<button type="button" class="back-opt ${prefs.back === k ? 'sel' : ''}" data-back="${k}"><span class="mini">${Cards.back(k)}</span>${b.label}</button>`).join('');
    picker.addEventListener('click', (e) => {
      const b = e.target.closest('.back-opt');
      if (!b) return;
      setBack(b.dataset.back);
      Sound.play('click');
    });

    const deco = $('#homeDeco');
    const ranks = ['A', 'K', 'Q', 'J', '10', '7'];
    const suits = ['S', 'H', 'D', 'C'];
    for (let i = 0; i < 10; i++) {
      const el = document.createElement('div');
      el.className = 'float-card';
      const faceUp = i % 3 !== 0;
      el.innerHTML = faceUp ? Cards.front(ranks[i % ranks.length], suits[i % 4]) : Cards.back(prefs.back);
      if (!faceUp) el.dataset.back = '1';
      const x = (i * 37 + 7) % 100;
      const y = (i * 53 + 11) % 100;
      el.style.left = `calc(${x}vw - 60px)`;
      el.style.top = `calc(${y}vh - 84px)`;
      el.style.setProperty('--r0', `${(i * 47) % 60 - 30}deg`);
      el.style.setProperty('--r1', `${(i * 31) % 60 - 30}deg`);
      el.style.setProperty('--tx', `${(i % 2 ? 1 : -1) * (30 + i * 6)}px`);
      el.style.setProperty('--ty', `${(i % 3 ? -1 : 1) * (40 + i * 5)}px`);
      el.style.setProperty('--dur', `${18 + (i % 5) * 4}s`);
      el.style.setProperty('--blur', i % 4 === 0 ? '2px' : '0px');
      deco.appendChild(el);
    }

    const nameI = $('#nameInput');
    const codeI = $('#codeInput');
    nameI.value = prefs.name || '';
    const qRoom = new URL(location.href).searchParams.get('room');
    if (qRoom) codeI.value = qRoom.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
    codeI.addEventListener('input', () => { codeI.value = codeI.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5); });
    codeI.addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#btnJoin').click(); });
    nameI.addEventListener('keydown', (e) => { if (e.key === 'Enter') (codeI.value.length === 5 ? $('#btnJoin') : $('#btnCreate')).click(); });

    const getName = () => {
      const n = nameI.value.trim().slice(0, 16) || 'Joueur ' + Math.floor(100 + Math.random() * 900);
      prefs.name = nameI.value.trim().slice(0, 16);
      savePrefs();
      return n;
    };
    $('#btnCreate').addEventListener('click', async () => {
      Sound.unlock();
      const r = await call('room:create', { name: getName(), game: prefs.game, device: prefs.device });
      if (r.ok) { saveSession(r.code, r.token); enterGame(r.code); }
    });
    $('#btnJoin').addEventListener('click', async () => {
      Sound.unlock();
      const code = codeI.value.trim();
      if (code.length !== 5) { toast('Le code fait 5 caractères.', 'err'); codeI.focus(); return; }
      const r = await call('room:join', { code, name: getName(), device: prefs.device });
      if (r.ok) { saveSession(r.code, r.token); enterGame(r.code); }
    });
    (qRoom ? nameI : nameI).focus();

    $('#refreshRooms').addEventListener('click', () => { Sound.play('click'); refreshRooms(); });
    $('#roomsFilter').addEventListener('click', (e) => {
      const b = e.target.closest('[data-f]');
      if (!b) return;
      roomsFilter = b.dataset.f;
      $$('#roomsFilter [data-f]').forEach((x) => x.classList.toggle('on', x === b));
      renderRooms();
    });
    $('#roomList').addEventListener('click', (e) => {
      const b = e.target.closest('[data-join]');
      if (!b || b.disabled) return;
      codeI.value = b.dataset.join;
      $('#btnJoin').click();
    });
  }

  // ---------------------------------------------------------------- tables en cours (accueil)
  let roomsFilter = 'all';
  let roomsTimer = null;
  let lastRooms = [];
  const PHASES = { lobby: 'Au salon', betting: 'Mises', dealing: 'Distribution', insurance: 'Assurance', playing: 'En jeu', dealer: 'Croupier', settle: 'Résultats',
    waiting: 'Attend des joueurs', preflop: 'Préflop', flop: 'Flop', turn: 'Turn', river: 'River', handover: 'Fin de main', spinning: 'La bille tourne', result: 'Résultat' };

  async function refreshRooms() {
    if ($('#home').classList.contains('hidden') || !S.socket || !S.socket.connected) return;
    const r = await emit('rooms:list');
    if (r.ok) { lastRooms = r.rooms; renderRooms(); }
  }

  function renderRooms() {
    const list = $('#roomList');
    const rooms = lastRooms.filter((r) => roomsFilter === 'all' || r.game === roomsFilter);
    if (!rooms.length) {
      list.innerHTML = `<li class="room-empty">${lastRooms.length ? 'Aucune table de ce jeu pour l\'instant.' : 'Aucune table publique en cours.'}<br><small>Créez la vôtre, elle apparaîtra ici pour les autres.</small></li>`;
      return;
    }
    list.innerHTML = rooms.map((r) => {
      const g = GAME_INFO[r.game] || GAME_INFO.blackjack;
      const seatsFull = r.players >= r.maxSeats;
      const label = r.full ? 'Pleine' : seatsFull ? 'Regarder' : 'Rejoindre';
      const who = `${r.humans} joueur${r.humans > 1 ? 's' : ''}${r.bots ? ` + ${r.bots} bot${r.bots > 1 ? 's' : ''}` : ''}`;
      return `<li class="room-item g-${r.game}">
        <i class="room-ico">${g.icon}</i>
        <div class="room-main">
          <b>${esc(g.label)} <span class="room-code">${esc(r.code)}</span>${r.roast ? `<em class="room-badge" title="Croupier insolent">${r.roastHard ? '🔥 SANS FILTRE' : '🔥 18+'}</em>` : ''}</b>
          <small>${r.host ? 'Table de ' + esc(r.host) + ' · ' : ''}${who} · ${r.players}/${r.maxSeats} places${r.spectators ? ` · ${r.spectators} spect.` : ''}</small>
          <small class="room-meta">${esc(PHASES[r.phase] || r.phase)}${r.round ? ` · ${r.game === 'poker' ? 'main' : 'tour'} ${r.round}` : ''} · ${esc(r.stakes)}</small>
        </div>
        <button class="btn ${seatsFull ? 'btn-ghost' : 'btn-gold'} btn-sm" data-join="${esc(r.code)}" ${r.full ? 'disabled' : ''}>${label}</button>
      </li>`;
    }).join('');
  }

  function startRoomsPolling() {
    clearInterval(roomsTimer);
    refreshRooms();
    roomsTimer = setInterval(refreshRooms, 4000);
  }

  function setBack(theme) {
    prefs.back = theme;
    savePrefs();
    $$('.back-opt').forEach((b) => b.classList.toggle('sel', b.dataset.back === theme));
    const svg = Cards.back(theme);
    $$('.card-back').forEach((el) => { el.innerHTML = svg; });
    $$('.float-card[data-back]').forEach((el) => { el.innerHTML = svg; });
    renderShoeStack();
  }

  // ================================================================ mise à l'échelle de la scène
  function activeStage() {
    return gameOf() === 'blackjack' ? $('#stage') : $('#stage-' + gameOf());
  }

  function fit() {
    const wrap = $('#stageWrap');
    const stage = activeStage();
    const w = wrap.clientWidth;
    const h = wrap.clientHeight;
    if (!w || !h || !stage) return;
    const portrait = w < 900 && w / h < 0.9;
    $$('.stage').forEach((el) => el.classList.toggle('portrait', portrait));
    if (portrait !== S.portrait) {
      S.portrait = portrait;
      wrap.classList.toggle('portrait', portrait);
      S.seatCount = 0; // reconstruire les places avec la bonne géométrie
      if (S.st && gameOf() === 'blackjack') renderSeats(S.st);
      if (UI() && UI().onOrientation) UI().onOrientation(portrait);
    }
    let W = portrait ? 800 : 1280;
    let H = portrait ? (S.portraitH || 720) : 720;
    if (UI()) ({ W, H } = UI().size(portrait, S.st));
    stage.style.width = W + 'px';
    stage.style.height = H + 'px';
    const s = portrait ? w / W : Math.min(w / W, h / H);
    S.scale = s;
    const ty = Math.max(0, (h - H * s) / 2);
    stage.style.transform = `translate(${(w - W * s) / 2}px, ${ty}px) scale(${s})`;
    $('#stageSizer').style.height = portrait ? (H * s + ty) + 'px' : '0px';
  }

  /** Disposition portrait : places occupées sur deux colonnes (droite puis gauche), cartes au-dessus du cercle. */
  function portraitLayout(st) {
    const Y0 = 560;
    const PITCH = 322;
    const occ = st.players.filter((p) => p.seat !== null).map((p) => p.seat).sort((a, b) => a - b);
    const k = occ.length;
    const rightN = Math.ceil(k / 2);
    const pos = {};
    if (k === 1) pos[occ[0]] = { x: 400, y: Y0 };
    else occ.forEach((seat, idx) => {
      if (idx < rightN) pos[seat] = { x: 596, y: Y0 + idx * PITCH };
      else pos[seat] = { x: 204, y: Y0 + (k - 1 - idx) * PITCH };
    });
    return { pos, H: Y0 + (Math.max(1, rightN) - 1) * PITCH + 150 };
  }

  // ================================================================ état
  function onState(st) {
    const prev = S.st;
    S.offset = st.serverNow - Date.now();
    S.st = st;
    S.me = st.players.find((p) => p.id === st.you) || null;
    document.body.classList.toggle('is-host', st.hostId === st.you);
    if (document.body.dataset.game !== st.game) {
      document.body.dataset.game = st.game;
      S.settingsFormKey = '';
      S.rulesKey = '';
      S.dockKey = '';
      buildSettingsForm();
      placeDealer();
      requestAnimationFrame(fit);
    }
    if ($('#game').classList.contains('hidden')) enterGame(st.code);
    if (st.game !== 'blackjack') {
      const ui = window.GameUI[st.game];
      if (ui.onState) ui.onState(prev && prev.game === st.game ? prev : null, st, S.noAnim);
      render();
      S.noAnim = false;
      return;
    }

    const phaseChanged = !prev || prev.phase !== st.phase;
    if (phaseChanged && st.phase === 'betting') {
      S.draft = 0;
      S.side = { pp: 0, t3: 0 };
      S.showHint = false;
      if (prev && prev.phase !== 'lobby') { /* nouvelle manche */ }
      if (S.me && S.me.seat !== null && !S.noAnim) centerMsg('FAITES VOS JEUX', S.me.chips >= st.settings.minBet ? `Mise ${fmt(st.settings.minBet)} – ${fmt(st.settings.maxBet)}` : '');
    }
    if (phaseChanged && st.phase === 'settle' && !S.noAnim) celebrate(st);
    if (S.me && S.me.sideResults && S.sideShownRound !== st.round) {
      S.sideShownRound = st.round;
      if (!S.noAnim) celebrateSide(S.me.sideResults);
    }
    const myTurnNow = isMyTurn(st);
    const myTurnBefore = prev ? isMyTurn(prev) : false;
    if (myTurnNow && (!myTurnBefore || prev.turn.hand !== st.turn.hand)) {
      S.showHint = prefs.autoHint;
      if (S.portrait && S.me) {
        requestAnimationFrame(() => {
          const el = $(`#seats .seat[data-seat="${S.me.seat}"] .bet-spot`);
          if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        });
      }
    }
    if (phaseChanged && st.phase === 'lobby') S.settingsOpen = false;

    render();
    S.noAnim = false;
  }

  function celebrateSide(res) {
    const best = [res.pp, res.t3].filter((x) => x && x.hit).sort((a, b) => b.mult - a.mult)[0];
    if (!best) return;
    const total = (res.pp && res.pp.hit ? res.pp.win : 0) + (res.t3 && res.t3.hit ? res.t3.win : 0);
    centerMsg(best.label.toUpperCase(), `Side bet ${best.mult} pour 1 · +${fmt(total)}`, 'pos');
    Sound.play(best.mult >= 12 ? 'blackjack' : 'win');
    confetti(best.mult >= 25 ? 240 : best.mult >= 10 ? 150 : 80);
  }

  // ---------------------------------------------------------------- brouillon de mise (main + side bets)
  const TARGETS = ['main', 'pp', 't3'];
  const sideOn = (st, k) => (k === 'pp' ? st.settings.sidePerfectPairs : k === 't3' ? st.settings.side21p3 : true);
  const getDraft = (k) => (k === 'main' ? S.draft : S.side[k]);
  const setDraft = (k, v) => { if (k === 'main') S.draft = v; else S.side[k] = v; };
  const draftTotal = () => S.draft + S.side.pp + S.side.t3;
  function limitFor(st, k) {
    const chips = Math.floor(S.me ? S.me.chips : 0);
    const others = draftTotal() - getDraft(k);
    const cap = k === 'main' ? st.settings.maxBet : st.settings.sideMax;
    return Math.max(0, Math.min(cap, chips - others));
  }
  function fixTarget(st) {
    if (!sideOn(st, S.target)) S.target = 'main';
    for (const k of ['pp', 't3']) if (!sideOn(st, k)) S.side[k] = 0;
  }

  function isMyTurn(st) {
    return !!(st && st.phase === 'playing' && st.turn && st.turn.playerId === st.you && st.actions && st.actions.stand);
  }

  function celebrate(st) {
    const me = st.players.find((p) => p.id === st.you);
    if (!me || !me.inRound || me.lastNet == null) return;
    const res = me.hands.map((h) => h.result);
    const net = me.lastNet;
    if (res.includes('blackjack')) {
      centerMsg('BLACKJACK', signed(net) + ' jetons', '');
      Sound.play('blackjack');
      confetti(200);
    } else if (net > 0) {
      centerMsg(signed(net), res.length > 1 ? 'Mains gagnantes' : 'Gagné', 'pos');
      Sound.play('win');
      if (net >= me.hands.reduce((a, h) => a + h.bet, 0)) confetti(110);
    } else if (net < 0) {
      const allBust = res.every((r) => r === 'bust');
      centerMsg(signed(net), allBust ? 'Bust' : res.includes('surrender') ? 'Abandon' : 'Perdu', 'neg');
      Sound.play('lose');
    } else {
      centerMsg('ÉGALITÉ', 'Mise rendue');
      Sound.play('push');
    }
  }

  // ================================================================ rendu
  function render() {
    const st = S.st;
    if (!st) return;
    if (st.game !== 'blackjack') {
      collectStale(st);
      renderTop(st);
      renderBank(st);
      UI().render(st);
      renderLobby(st);
      renderSide(st);
      detached.clear();
      return;
    }
    collectStale(st);
    renderTop(st);
    renderFelt(st);
    renderShoe(st);
    renderDealer(st);
    renderSeats(st);
    renderDock(st);
    renderLobby(st);
    renderSide(st);
    detached.clear();
  }

  function renderTop(st) {
    $('#codeText').textContent = st.code;
    const seated = st.players.filter((p) => p.seat !== null).length;
    const labels = { lobby: 'Salon', betting: 'Mises', dealing: 'Distribution', insurance: 'Assurance', playing: 'Jeu', dealer: 'Croupier', settle: 'Résultats' };
    if (UI()) {
      const info = UI().topInfo(st);
      $('#topInfo').innerHTML = `<span><b>${GAME_INFO[st.game].label}</b></span><span>${st.game === 'poker' ? 'Main' : 'Tour'} <b>${st.round || '—'}</b></span><span>Joueurs <b>${seated}/${st.settings.maxSeats}</b></span>${info}`;
    } else
    $('#topInfo').innerHTML = `<span>Manche <b>${st.round || '—'}</b></span><span>Joueurs <b>${seated}/${st.settings.maxSeats}</b></span><span>Mises <b>${fmt(st.settings.minBet)}–${fmt(st.settings.maxBet)}</b></span><span>Phase <b>${labels[st.phase] || st.phase}</b></span>`;
    const cp = $('#countPill');
    if (st.count) {
      cp.classList.remove('hidden');
      cp.textContent = `RC ${st.count.running > 0 ? '+' : ''}${st.count.running} · TC ${st.count.true > 0 ? '+' : ''}${st.count.true}`;
    } else cp.classList.add('hidden');
    $('#btnSound').classList.toggle('off', !prefs.sound);
    $('#btnVoice').classList.toggle('off', !prefs.voice);
  }

  function renderFelt(st) {
    const s = st.settings;
    $('#printBJ').textContent = `BLACKJACK PAIE ${s.bjPayout === '6:5' ? '6 POUR 5' : '3 POUR 2'}`;
    $('#printDealer').textContent = s.dealerHitsSoft17 ? 'LE CROUPIER TIRE SUR SOFT 17' : 'LE CROUPIER RESTE SUR TOUS LES 17';
    $('#printIns').textContent = (s.insurance ? 'ASSURANCE PAIE 2 POUR 1 · ' : '') + `MISE ${s.minBet} – ${s.maxBet}`;
  }

  function renderShoe(st) {
    const sh = st.shoe;
    $('#shoeFill').style.width = (100 * sh.remaining / sh.total).toFixed(1) + '%';
    $('#shoeCut').style.left = (100 * (sh.total - sh.cut) / sh.total).toFixed(1) + '%';
    $('#shoeText').textContent = `${sh.remaining} CARTES · ${sh.decks} JEU${sh.decks > 1 ? 'X' : ''}`;
  }

  function renderShoeStack() {
    const box = $('#shoeCards');
    const svg = Cards.back(prefs.back);
    box.innerHTML = [0, 1, 2, 3].map((i) => `<div class="sc" style="left:${8 + i * 10}px;top:${10 - i * 2}px;transform:rotate(${-62 + i * 2}deg)">${svg}</div>`).join('');
  }

  // ---------------------------------------------------------------- cartes
  function makeCard(c) {
    const el = document.createElement('div');
    el.className = 'card';
    el.dataset.id = c.id;
    el.style.setProperty('--rot', (Math.random() * 4 - 2).toFixed(1) + 'deg');
    el.innerHTML = `<div class="card-inner"><div class="card-face card-front"></div><div class="card-face card-back">${Cards.back(prefs.back)}</div></div>`;
    updateCard(el, c);
    return el;
  }

  function updateCard(el, c) {
    if (c.hidden) {
      el.classList.add('down');
      return;
    }
    const key = c.rank + c.suit;
    if (el.dataset.face !== key) {
      el.querySelector('.card-front').innerHTML = Cards.front(c.rank, c.suit);
      el.dataset.face = key;
    }
    if (el.classList.contains('down')) {
      // forcer le navigateur à prendre en compte la face avant de retourner
      void el.offsetWidth;
      el.classList.remove('down');
    }
  }

  const detached = new Map();
  function findCard(id) {
    if (detached.has(id)) { const el = detached.get(id); detached.delete(id); return el; }
    return activeStage().querySelector(`.card[data-id="${CSS.escape(id)}"]:not(.collect)`);
  }

  function animateDeal(el) {
    if (S.noAnim) return;
    const shoeEl = activeStage().querySelector('.shoe, [data-shoe]');
    if (!shoeEl) return;
    const shoe = shoeEl.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const seat = el.closest('.seat');
    const k = (S.scale || 1) * (seat ? Number(seat.style.getPropertyValue('--ss')) || 1 : 1);
    const dx = (shoe.left + shoe.width * 0.3 - (r.left + r.width / 2)) / k;
    const dy = (shoe.top + shoe.height * 0.35 - (r.top + r.height / 2)) / k;
    el.style.setProperty('--dx', dx.toFixed(0) + 'px');
    el.style.setProperty('--dy', dy.toFixed(0) + 'px');
    el.classList.add('dealing');
    el.addEventListener('animationend', () => el.classList.remove('dealing'), { once: true });
  }

  function syncHand(container, cards) {
    const want = new Set(cards.map((c) => c.id));
    for (const el of [...container.children]) {
      if (!want.has(el.dataset.id)) { detached.set(el.dataset.id, el); el.remove(); }
    }
    cards.forEach((c, i) => {
      let el = findCard(c.id);
      let fresh = false;
      if (!el) { el = makeCard(c); fresh = true; }
      else updateCard(el, c);
      if (container.children[i] !== el) container.insertBefore(el, container.children[i] || null);
      if (fresh) animateDeal(el);
    });
  }

  /** Les cartes qui ne sont plus dans l'état partent vers la défausse. */
  function collectStale(st) {
    const live = new Set();
    if (UI()) UI().liveCards(st).forEach((id) => live.add(id));
    else {
      st.dealer.cards.forEach((c) => live.add(c.id));
      st.players.forEach((p) => p.hands.forEach((h) => h.cards.forEach((c) => live.add(c.id))));
    }
    const stage = activeStage();
    const stale = $$('.card[data-id]', stage).filter((el) => !live.has(el.dataset.id) && !el.classList.contains('collect'));
    if (!stale.length) return;
    if (S.noAnim) { stale.forEach((el) => el.remove()); return; }
    const sr = stage.getBoundingClientRect();
    const tray = stage.querySelector('.discard-tray');
    const dr = tray ? tray.getBoundingClientRect() : { left: sr.left + sr.width / 2, top: sr.top - 40, width: 0, height: 0 };
    const k = S.scale || 1;
    const tx = (dr.left + dr.width / 2 - sr.left) / k;
    const ty = (dr.top + dr.height / 2 - sr.top) / k;
    stale.forEach((el, i) => {
      const r = el.getBoundingClientRect();
      const seat = el.closest('.seat');
      const ssk = seat ? Number(seat.style.getPropertyValue('--ss')) || 1 : 1;
      const w = el.offsetWidth * ssk;
      const h = el.offsetHeight * ssk;
      const x = (r.left + r.width / 2 - sr.left) / k;
      const y = (r.top + r.height / 2 - sr.top) / k;
      Object.assign(el.style, { position: 'absolute', left: (x - w / 2) + 'px', top: (y - h / 2) + 'px', width: w + 'px', height: h + 'px', margin: '0', zIndex: 7 });
      el.style.setProperty('--cx', (tx - x).toFixed(0) + 'px');
      el.style.setProperty('--cy', (ty - y).toFixed(0) + 'px');
      el.classList.remove('dealing');
      stage.appendChild(el);
      void el.offsetWidth;
      setTimeout(() => el.classList.add('collect'), i * 25);
      setTimeout(() => el.remove(), 650 + i * 25);
    });
  }

  function totalLabel(h) {
    if (h.natural && h.cards.length === 2) return { text: 'BJ', cls: 'bj' };
    if (h.total > 21) return { text: h.total + ' ✕', cls: 'bust' };
    if (h.total === 21) return { text: '21', cls: 'twentyone' };
    if (h.soft) return { text: `${h.total - 10}/${h.total}`, cls: '' };
    return { text: String(h.total), cls: '' };
  }

  // ---------------------------------------------------------------- croupier
  function renderDealer(st) {
    syncHand($('#dealerHand'), st.dealer.cards);
    const badge = $('#dealerTotal');
    if (!st.dealer.cards.length) { badge.classList.add('hidden'); return; }
    badge.classList.remove('hidden');
    const t = st.dealer.total;
    const nat = st.dealer.revealed && st.dealer.cards.length === 2 && t === 21;
    badge.className = 'badge total-badge' + (t > 21 ? ' bust' : nat ? ' bj' : '');
    if (!st.dealer.revealed) badge.textContent = st.dealer.soft ? `${t - 10}/${t}` : String(t);
    else badge.textContent = nat ? 'BLACKJACK' : t > 21 ? `${t} · BUST` : (st.dealer.soft && t < 17 ? `${t - 10}/${t}` : String(t));
  }

  // ---------------------------------------------------------------- places
  /**
   * Disposition paysage : seules les places OCCUPÉES sont dessinées, réparties sur l'arc de la table.
   * Peu de joueurs → places groupées au centre et plus grandes ; 8 à 10 joueurs → arc complet, places compactes.
   * Les cartes sont posées devant le cercle de mise, vers le croupier.
   */
  function landscapeLayout(st) {
    const occ = st.players.filter((p) => p.seat !== null).map((p) => p.seat).sort((a, b) => a - b);
    const k = occ.length;
    const ss = k <= 3 ? 1.12 : k <= 5 ? 1.05 : k <= 7 ? 1 : k === 8 ? 0.9 : k === 9 ? 0.84 : 0.8;
    const span = k <= 1 ? 0 : Math.min(150, 28 * (k - 1));
    const pos = {};
    occ.forEach((seat, idx) => {
      const ang = k <= 1 ? 90 : 90 - span / 2 + (span * idx) / (k - 1);
      const rad = (ang * Math.PI) / 180;
      const x = 640 + 500 * Math.cos(rad);
      const y = 150 + 420 * Math.sin(rad);
      const hx = 640 + 382 * Math.cos(rad);
      const hy = 150 + 292 * Math.sin(rad);
      pos[seat] = { x, y, dx: (hx - x) / ss, dy: (hy - y) / ss };
    });
    return { pos, scale: ss, compact: k >= 8 };
  }

  function chipStack(amount) {
    const out = [];
    let rest = Math.floor(amount);
    for (let i = DENOMS.length - 1; i >= 0 && out.length < 10; i--) {
      while (rest >= DENOMS[i] && out.length < 10) { out.push(DENOMS[i]); rest -= DENOMS[i]; }
    }
    if (!out.length && amount > 0) out.push(1);
    return out.reverse();
  }
  function chipHTML(v, extra = '') {
    const label = v >= 1000 ? (v / 1000) + 'K' : String(v);
    return `<div class="chip" data-v="${v}" ${extra}><span>${label}</span></div>`;
  }

  function buildSeats(n) {
    const box = $('#seats');
    box.innerHTML = '';
    for (let i = 0; i < n; i++) {
      const el = document.createElement('div');
      el.className = 'seat';
      el.dataset.seat = i;
      el.style.display = 'none';
      el.innerHTML = `<div class="hands"></div><div class="bet-spot"><div class="stack"></div></div><div class="side-spot pp" data-side="pp"><div class="mini-stack"></div><em>PAIRES</em><span class="side-res"></span></div><div class="side-spot t3" data-side="t3"><div class="mini-stack"></div><em>21+3</em><span class="side-res"></span></div><div class="bet-amt hidden"></div><div class="ins-chip hidden"></div><div class="plate"></div>`;
      el.querySelector('.plate').addEventListener('click', () => {
        if (el.classList.contains('can-sit')) call('seat:take');
      });
      el.querySelectorAll('.side-spot, .bet-spot').forEach((spot) => spot.addEventListener('click', () => {
        if (!el.classList.contains('me') || !S.st || S.st.phase !== 'betting' || !S.me || S.me.betConfirmed) return;
        S.target = spot.dataset.side || 'main';
        fixTarget(S.st);
        Sound.play('click');
        render();
      }));
      box.appendChild(el);
    }
    S.seatCount = n;
  }

  function renderSeats(st) {
    const n = st.settings.maxSeats;
    if (S.seatCount !== n) buildSeats(n);
    const meSpectator = S.me && S.me.seat === null;
    let layout;
    if (S.portrait) {
      layout = portraitLayout(st);
      if (layout.H !== S.portraitH) { S.portraitH = layout.H; requestAnimationFrame(fit); }
    } else layout = landscapeLayout(st);
    $('#seats').classList.toggle('compact', !!layout.compact);
    for (let i = 0; i < n; i++) {
      const el = $(`#seats .seat[data-seat="${i}"]`);
      const p = st.players.find((x) => x.seat === i);
      const lp = layout.pos[i];
      const wasHidden = el.style.display === 'none';
      el.style.display = lp ? '' : 'none';
      if (lp) {
        if (wasHidden) el.classList.add('no-move'); // pas de glissement à l'apparition
        el.style.left = lp.x.toFixed(1) + 'px';
        el.style.top = lp.y.toFixed(1) + 'px';
        el.style.setProperty('--ss', S.portrait ? 1 : layout.scale);
        el.style.transform = `scale(${S.portrait ? 1 : layout.scale})`; // en ligne : indépendant du cache CSS
        el.style.setProperty('--hx', (S.portrait ? 0 : lp.dx).toFixed(1) + 'px');
        el.style.setProperty('--hy', (S.portrait ? -132 : lp.dy).toFixed(1) + 'px');
        if (wasHidden) requestAnimationFrame(() => requestAnimationFrame(() => el.classList.remove('no-move')));
      }
      const isMe = p && p.id === st.you;
      const turn = p && st.turn && st.turn.playerId === p.id && st.phase === 'playing';
      el.classList.toggle('empty', !p);
      el.classList.toggle('me', !!isMe);
      el.classList.toggle('turn', !!turn);
      el.classList.toggle('away', !!(p && (!p.connected || p.left)));
      el.classList.toggle('can-sit', !p && meSpectator);
      el.classList.toggle('betting-open', st.phase === 'betting' && !!isMe && !p.betConfirmed);

      // plaque
      const plate = el.querySelector('.plate');
      let plateKey;
      if (!p) {
        plateKey = 'empty' + meSpectator;
        if (plate.dataset.key !== plateKey) plate.innerHTML = meSpectator ? 'S\'asseoir ici' : 'Place libre';
      } else {
        const initial = p.isBot ? '🤖' : esc(p.name.trim().charAt(0).toUpperCase() || '?');
        const name = p.isBot ? p.name.replace(/^🤖\s*/, '') : p.name;
        const tags = `${p.id === st.hostId ? '<span class="plate-tag host">HÔTE</span>' : ''}${isMe ? '<span class="plate-tag">VOUS</span>' : ''}`;
        plateKey = [p.id, p.name, p.chips, p.connected, p.left, turn, st.hostId].join('|');
        if (plate.dataset.key !== plateKey) {
          plate.innerHTML = `<div class="avatar ${turn ? 'ring' : ''}" style="--c:${p.color}">${initial}</div>
            <div class="plate-txt"><div class="plate-name">${p.isBot ? '' : `<i class="status-dot ${p.connected && !p.left ? '' : 'off'}"></i>`}${esc(name)} ${tags}</div>
            <div class="plate-chips">${fmt(p.chips)}</div></div>`;
        }
      }
      plate.dataset.key = plateKey;

      // mise
      let amount = 0;
      let pending = false;
      if (p) {
        if (p.inRound && p.hands.length) amount = p.hands.reduce((a, h) => a + h.bet, 0);
        else if (p.betConfirmed) amount = p.bet;
        else if (isMe && st.phase === 'betting' && S.draft > 0) { amount = S.draft; pending = true; }
      }
      const stack = el.querySelector('.stack');
      const sk = amount + '|' + pending;
      if (stack.dataset.k !== sk) {
        const chips = chipStack(amount);
        stack.innerHTML = chips.map((v, j) => chipHTML(v, `style="top:${-j * 4}px;animation-delay:${j * 30}ms"`)).join('');
        stack.style.opacity = pending ? '.6' : '1';
        stack.dataset.k = sk;
      }
      const amt = el.querySelector('.bet-amt');
      amt.classList.toggle('hidden', !amount);
      amt.classList.toggle('pending', pending);
      amt.textContent = amount ? fmt(amount) : '';
      // side bets
      for (const k of ['pp', 't3']) {
        const spot = el.querySelector('.side-spot.' + k);
        const on = sideOn(st, k) && !!p;
        spot.style.display = on ? '' : 'none';
        if (!on) continue;
        let sAmt = 0;
        let sPending = false;
        if (p && (p.betConfirmed || p.inRound)) sAmt = p.sides[k];
        else if (isMe && st.phase === 'betting' && S.side[k] > 0) { sAmt = S.side[k]; sPending = true; }
        const res = p && p.sideResults && p.sideResults[k];
        const ms = spot.querySelector('.mini-stack');
        const mk = sAmt + '|' + sPending;
        if (ms.dataset.k !== mk) {
          ms.innerHTML = chipStack(sAmt).slice(-4).map((v, j) => chipHTML(v, `style="top:${-j * 3}px"`)).join('');
          ms.dataset.k = mk;
        }
        spot.classList.toggle('has', sAmt > 0);
        spot.classList.toggle('pending', sPending);
        spot.classList.toggle('target', !!(isMe && st.phase === 'betting' && !p.betConfirmed && S.target === k));
        spot.classList.toggle('won', !!(res && res.hit));
        spot.classList.toggle('lost', !!(res && !res.hit));
        const sr = spot.querySelector('.side-res');
        sr.textContent = res ? (res.hit ? '+' + fmt(res.win) : '✕') : sAmt ? fmt(sAmt) : '';
        spot.title = res && res.hit ? `${res.label} — ${res.mult} pour 1` : k === 'pp' ? 'Paires parfaites' : '21+3';
      }
      el.querySelector('.bet-spot').classList.toggle('target', !!(isMe && st.phase === 'betting' && !p.betConfirmed && S.target === 'main' && (st.settings.sidePerfectPairs || st.settings.side21p3)));
      if (p && p.sideResults && el.dataset.sideRound !== String(st.round) && !S.noAnim) {
        el.dataset.sideRound = String(st.round);
        const hits = [p.sideResults.pp, p.sideResults.t3].filter((x) => x && x.hit);
        hits.forEach((h, j) => {
          const pop = document.createElement('div');
          pop.className = 'net-pop pos side-pop';
          pop.style.animationDelay = j * 0.5 + 's';
          pop.textContent = `${h.label} +${fmt(h.win)}`;
          el.appendChild(pop);
          setTimeout(() => pop.remove(), 3200 + j * 500);
        });
      }

      const ins = el.querySelector('.ins-chip');
      ins.classList.toggle('hidden', !(p && p.insurance));
      if (p && p.insurance) ins.textContent = `ASSUR. ${fmt(p.insurance)}${p.insuranceResult === 'won' ? ' ✓' : p.insuranceResult === 'lost' ? ' ✕' : ''}`;

      // mains
      const handsBox = el.querySelector('.hands');
      const hands = p ? p.hands : [];
      handsBox.classList.toggle('multi', hands.length === 2);
      handsBox.classList.toggle('many', hands.length > 2);
      while (handsBox.children.length > hands.length) handsBox.lastElementChild.remove();
      while (handsBox.children.length < hands.length) {
        const w = document.createElement('div');
        w.className = 'hand-wrap';
        w.innerHTML = '<span class="badge"></span><div class="hand"></div><span class="hand-bet"></span><div class="result hidden"></div>';
        handsBox.appendChild(w);
      }
      hands.forEach((h, hi) => {
        const w = handsBox.children[hi];
        syncHand(w.querySelector('.hand'), h.cards);
        const tl = totalLabel(h);
        const b = w.querySelector('.badge');
        b.className = 'badge ' + tl.cls;
        b.textContent = tl.text + (h.doubled ? ' ×2' : '');
        b.style.visibility = h.cards.length ? 'visible' : 'hidden';
        const hb = w.querySelector('.hand-bet');
        hb.textContent = hands.length > 1 ? fmt(h.bet) : '';
        hb.style.display = hands.length > 1 ? '' : 'none';
        const active = turn && st.turn.hand === hi;
        w.classList.toggle('active', !!active);
        w.classList.toggle('dim', !!(turn && hands.length > 1 && !active));
        const res = w.querySelector('.result');
        const showRes = st.phase === 'settle' && h.result;
        if (showRes) {
          const labels = { win: 'GAGNÉ', blackjack: 'BLACKJACK', lose: 'PERDU', bust: 'BUST', push: 'ÉGALITÉ', surrender: 'ABANDON' };
          const net = h.payout - h.bet;
          const k = h.result + net;
          if (res.dataset.k !== k) {
            res.className = 'result ' + h.result;
            res.innerHTML = `${labels[h.result]}${h.result !== 'push' ? `<small>${signed(net)}</small>` : ''}`;
            res.dataset.k = k;
          }
        } else if (h.surrendered) {
          res.className = 'result surrender';
          res.innerHTML = 'ABANDON';
          res.dataset.k = 'sur';
        } else {
          res.className = 'result hidden';
          res.dataset.k = '';
        }
      });

      // gain flottant
      if (p && st.phase === 'settle' && p.lastNet != null && p.lastNet !== 0 && el.dataset.netRound !== String(st.round) && !S.noAnim) {
        el.dataset.netRound = String(st.round);
        const pop = document.createElement('div');
        pop.className = 'net-pop ' + (p.lastNet > 0 ? 'pos' : 'neg');
        pop.textContent = signed(p.lastNet);
        el.appendChild(pop);
        setTimeout(() => pop.remove(), 2500);
      }
    }
  }

  // ---------------------------------------------------------------- dock
  function availableDenoms(st) {
    const s = st.settings;
    let list = DENOMS.filter((d) => d <= s.maxBet && d * 20 >= s.minBet);
    if (list.length > 6) list = list.slice(list.length - 6);
    return list;
  }

  function computeHint(st) {
    const me = S.me;
    if (!isMyTurn(st)) return null;
    const hand = me.hands[st.turn.hand];
    const a = st.actions;
    return BJStrategy.advise(hand.cards, st.dealer.cards[0].rank, {
      canDouble: a.double, canSplit: a.split, canSurrender: a.surrender,
      h17: st.settings.dealerHitsSoft17, das: st.settings.doubleAfterSplit
    });
  }

  /** Solde et bénéfice dans le dock (jeux autres que le blackjack). */
  function renderBank(st) {
    const me = S.me;
    if (!me) return;
    $('#bankValue').textContent = fmt(me.chips);
    const delta = $('#bankDelta');
    const settled = UI().settledPhase === st.phase && me.lastNet != null;
    if (settled) {
      delta.textContent = me.lastNet === 0 ? '± 0' : signed(me.lastNet);
      delta.className = me.lastNet > 0 ? 'pos' : me.lastNet < 0 ? 'neg' : '';
    } else if (me.wagered) {
      delta.textContent = `misé ${fmt(me.wagered)}`;
      delta.className = '';
    } else {
      delta.textContent = me.profit ? `bénéfice ${signed(me.profit)}${me.rebuys ? ` · ${me.rebuys} recave${me.rebuys > 1 ? 's' : ''}` : ''}` : (me.rebuys ? `${me.rebuys} recave${me.rebuys > 1 ? 's' : ''}` : '');
      delta.className = me.profit > 0 ? 'pos' : me.profit < 0 ? 'neg' : '';
    }
  }

  function renderDock(st) {
    const me = S.me;
    const bankV = $('#bankValue');
    const delta = $('#bankDelta');
    if (me) {
      if (st.phase === 'betting') fixTarget(st);
      const shown = st.phase === 'betting' && !me.betConfirmed ? me.chips - draftTotal() : me.chips;
      bankV.textContent = fmt(shown);
      if (st.phase === 'settle' && me.inRound && me.lastNet != null) {
        delta.textContent = me.lastNet === 0 ? '± 0' : signed(me.lastNet);
        delta.className = me.lastNet > 0 ? 'pos' : me.lastNet < 0 ? 'neg' : '';
      } else if (st.phase === 'betting' && !me.betConfirmed && draftTotal() > 0) {
        delta.textContent = `mise ${fmt(draftTotal())}`;
        delta.className = '';
      } else {
        delta.textContent = me.profit ? `bénéfice ${signed(me.profit)}${me.rebuys ? ` · ${me.rebuys} recave${me.rebuys > 1 ? 's' : ''}` : ''}` : (me.rebuys ? `${me.rebuys} recave${me.rebuys > 1 ? 's' : ''}` : '');
        delta.className = me.profit > 0 ? 'pos' : me.profit < 0 ? 'neg' : '';
      }
    }

    S.hint = computeHint(st);
    const a = st.actions || {};
    const turnP = st.turn ? st.players.find((p) => p.id === st.turn.playerId) : null;
    const key = JSON.stringify([st.phase, me && [me.seat, me.chips, me.betConfirmed, me.bet, me.inRound, me.insuranceDecided, me.lastNet], a, S.last, st.turn, turnP && turnP.name, S.showHint, S.hint && S.hint.action, st.hostId === st.you, st.settings.minBet, st.settings.maxBet, st.settings.sidePerfectPairs, st.settings.side21p3, st.settings.sideMax, st.round]);
    if (key === S.dockKey) { updateBetControls(st); return; }
    S.dockKey = key;

    const c = $('#dockCenter');
    const right = $('#dockRight');
    right.innerHTML = '';
    const msg = (t, sub = '', countdown = false) => `<div class="dock-msg">${esc(t)}${sub || countdown ? `<small>${esc(sub)}${countdown ? ' <span data-countdown></span>' : ''}</small>` : ''}</div>`;

    if (!me) { c.innerHTML = ''; return; }

    if (me.seat === null) {
      const free = st.players.filter((p) => p.seat !== null).length < st.settings.maxSeats;
      c.innerHTML = msg('Vous êtes spectateur', free ? 'Une place est libre à la table.' : 'Toutes les places sont prises.') + (free ? '<button class="btn btn-gold" data-do="sit">Prendre une place</button>' : '');
      return;
    }

    switch (st.phase) {
      case 'lobby':
        c.innerHTML = msg('Salon de la table', st.hostId === st.you ? 'Réglez la table puis lancez la partie.' : 'En attente du lancement par l\'hôte…') + (st.hostId === st.you ? '<button class="btn btn-gold" data-do="open-lobby">Ouvrir le salon</button>' : '');
        break;

      case 'betting': {
        if (a.rebuy) {
          c.innerHTML = msg('Plus assez de jetons', `Mise minimale : ${fmt(st.settings.minBet)}`) + `<button class="btn btn-gold" data-do="rebuy">Se recaver (+${fmt(st.settings.startingChips)})</button>`;
          break;
        }
        if (me.chips < st.settings.minBet) {
          c.innerHTML = msg('Jetons insuffisants', 'La recave est désactivée sur cette table.');
          break;
        }
        if (!me.betConfirmed) {
          const denoms = availableDenoms(st);
          const anySide = st.settings.sidePerfectPairs || st.settings.side21p3;
          const tBtn = (k, label, odds) => `<button class="bt" data-target="${k}" title="Les jetons iront sur : ${label}"><span>${label}${odds ? ` <i>${odds}</i>` : ''}</span><b data-amt="${k}">0</b></button>`;
          const targets = anySide
            ? `<div class="bet-targets">${tBtn('main', 'Main', '')}${st.settings.sidePerfectPairs ? tBtn('pp', 'Paires', 'jusqu\'à 25:1') : ''}${st.settings.side21p3 ? tBtn('t3', '21+3', 'jusqu\'à 100:1') : ''}</div>`
            : `<div class="bet-box"><small>MISE</small><b data-amt="main">0</b></div>`;
          c.innerHTML = `
            <div class="chip-row">${denoms.map((d, i) => `<button class="chip-btn" data-chip="${d}" title="Ajouter ${d} (touche ${i + 1})">${chipHTML(d)}</button>`).join('')}</div>
            ${targets}
            <div class="btn-col">
              <button class="btn btn-ghost btn-sm" data-do="clear">Effacer</button>
              <button class="btn btn-ghost btn-sm" data-do="x2">×2</button>
            </div>
            <div class="btn-col">
              <button class="btn btn-ghost btn-sm" data-do="rebet">Rejouer</button>
              <button class="btn btn-ghost btn-sm" data-do="max">Max</button>
            </div>
            <button class="btn btn-gold btn-lg" data-do="bet">Miser <kbd>⏎</kbd></button>`;
        } else {
          const sd = me.sides.pp + me.sides.t3;
          c.innerHTML = msg(`Mise validée : ${fmt(me.bet)}${sd ? ` + ${fmt(sd)} side` : ''}`, 'En attente des autres joueurs…', true) + '<button class="btn btn-ghost btn-sm" data-do="cancel-bet">Modifier</button>';
        }
        break;
      }

      case 'dealing':
        c.innerHTML = msg(me.inRound ? 'Distribution…' : 'Manche en cours', me.inRound ? 'Bonne chance.' : 'Vous jouerez à la prochaine manche.');
        break;

      case 'insurance':
        if (a.insurance) {
          c.innerHTML = msg('Le croupier montre un As', `Assurance pour ${fmt(a.insuranceCost)} ? (paie 2 pour 1)`, true) +
            '<button class="btn btn-gold" data-do="ins-yes">Assurer <kbd>O</kbd></button><button class="btn btn-ghost" data-do="ins-no">Non merci <kbd>N</kbd></button>';
        } else c.innerHTML = msg('Assurance', 'Les joueurs décident…', true);
        break;

      case 'playing':
        if (isMyTurn(st)) {
          const sug = S.showHint && S.hint ? S.hint.action : null;
          const b = (k, label, kb) => `<button class="btn act ${k} ${sug === k ? 'suggested' : ''}" data-act="${k}" ${a[k] ? '' : 'disabled'}>${label}<kbd>${kb}</kbd></button>`;
          c.innerHTML = b('hit', 'Tirer', 'H') + b('stand', 'Rester', 'S') + b('double', 'Doubler', 'D') + b('split', 'Séparer', 'P') + (st.settings.surrender ? b('surrender', 'Abandonner', 'R') : '');
          right.innerHTML = (S.showHint && S.hint
            ? `<div class="hint-box"><b>AXIOM conseille : ${esc(S.hint.label)}</b><br>${esc(S.hint.reason)}</div>`
            : '<button class="btn btn-sm hint-btn" data-do="hint">✦ Conseil AXIOM <kbd>A</kbd></button>') +
            `<label class="switch-line"><span class="sw"><input type="checkbox" data-do="autohint" ${prefs.autoHint ? 'checked' : ''}><i></i></span>Conseil auto</label>`;
        } else if (turnP) {
          const multi = turnP.hands.length > 1 ? ` (main ${st.turn.hand + 1}/${turnP.hands.length})` : '';
          c.innerHTML = msg(`Au tour de ${turnP.name}${multi}`, me.inRound ? '' : 'Vous jouerez à la prochaine manche.', !turnP.isBot);
        } else c.innerHTML = msg('Jeu en cours…');
        break;

      case 'dealer':
        c.innerHTML = msg('Le croupier joue', 'AXIOM tire jusqu\'à 17.');
        break;

      case 'settle': {
        let t = 'Manche terminée';
        let sub = 'Prochaine manche dans';
        if (me.inRound && me.lastNet != null) t = me.lastNet > 0 ? `Gain ${signed(me.lastNet)}` : me.lastNet < 0 ? `Perte ${signed(me.lastNet)}` : 'Égalité — mise rendue';
        c.innerHTML = msg(t, sub, true) + (st.hostId === st.you ? '<button class="btn btn-ghost btn-sm" data-do="to-lobby">Pause / salon</button>' : '') + (a.rebuy ? `<button class="btn btn-gold btn-sm" data-do="rebuy">Se recaver</button>` : '');
        break;
      }
      default:
        c.innerHTML = '';
    }

    if (!right.innerHTML) {
      const s = me.stats;
      right.innerHTML = `<div class="hint-box muted">Victoires <b>${s.wins}</b> · Défaites <b>${s.losses}</b> · BJ <b>${s.blackjacks}</b><br>Meilleur gain <b>${s.biggestWin ? '+' + fmt(s.biggestWin) : '—'}</b>${me.rebuys ? ` · Recaves <b>${me.rebuys}</b>` : ''}</div>`;
    }
    updateBetControls(st);
  }

  /** Met à jour les contrôles de mise sans reconstruire le dock. */
  function updateBetControls(st) {
    const me = S.me;
    if (!me || !$('#dockCenter [data-do="bet"]')) return;
    fixTarget(st);
    for (const k of TARGETS) {
      const b = $(`#dockCenter [data-amt="${k}"]`);
      if (b) b.textContent = fmt(getDraft(k));
      const t = $(`#dockCenter [data-target="${k}"]`);
      if (t) t.classList.toggle('on', S.target === k);
    }
    const full = getDraft(S.target) >= limitFor(st, S.target);
    $$('#dockCenter [data-chip]').forEach((b) => { b.disabled = full; });
    const set = (sel, on) => { const el = $(sel); if (el) el.disabled = !on; };
    const tot = draftTotal();
    set('#dockCenter [data-do="clear"]', tot > 0);
    set('#dockCenter [data-do="x2"]', tot > 0);
    set('#dockCenter [data-do="max"]', !full);
    set('#dockCenter [data-do="bet"]', S.draft >= st.settings.minBet);
    const lastTot = S.last.main + S.last.pp + S.last.t3;
    const rb = $('#dockCenter [data-do="rebet"]');
    if (rb) { rb.disabled = !S.last.main; rb.textContent = S.last.main ? 'Rejouer ' + fmt(lastTot) : 'Rejouer'; }
  }

  function rebet(st) {
    S.draft = 0;
    S.side = { pp: 0, t3: 0 };
    setDraft('main', Math.min(limitFor(st, 'main'), S.last.main));
    for (const k of ['pp', 't3']) if (sideOn(st, k)) setDraft(k, Math.min(limitFor(st, k), S.last[k]));
  }

  async function dockAction(what, el) {
    const st = S.st;
    const me = S.me;
    if (!st || !me) return;
    Sound.unlock();
    switch (what) {
      case 'sit': await call('seat:take'); break;
      case 'open-lobby': S.settingsOpen = true; renderLobby(st); break;
      case 'clear': S.draft = 0; S.side = { pp: 0, t3: 0 }; Sound.play('click'); break;
      case 'x2': for (const k of TARGETS) if (sideOn(st, k)) setDraft(k, Math.min(limitFor(st, k), getDraft(k) * 2)); Sound.play('chip'); break;
      case 'rebet': rebet(st); Sound.play('chip'); break;
      case 'max': setDraft(S.target, limitFor(st, S.target)); Sound.play('chip'); break;
      case 'bet': {
        if (S.draft < st.settings.minBet) { toast(`Mise minimale sur la main : ${fmt(st.settings.minBet)}`, 'err'); return; }
        const amount = Math.floor(S.draft);
        const sides = { pp: sideOn(st, 'pp') ? S.side.pp : 0, t3: sideOn(st, 't3') ? S.side.t3 : 0 };
        const r = await call('bet:place', { amount, sides });
        if (r.ok) S.last = { main: amount, pp: sides.pp, t3: sides.t3 };
        break;
      }
      case 'cancel-bet': {
        const prev = { bet: me.bet, sides: { ...me.sides } };
        const r = await call('bet:cancel');
        if (r.ok) { S.draft = prev.bet; S.side = prev.sides; }
        break;
      }
      case 'rebuy': await call('rebuy'); break;
      case 'ins-yes': await call('insurance', { take: true }); break;
      case 'ins-no': await call('insurance', { take: false }); break;
      case 'hint': S.showHint = true; Sound.play('click'); break;
      case 'autohint': prefs.autoHint = !!(el && el.checked); savePrefs(); S.showHint = prefs.autoHint || S.showHint; break;
      case 'to-lobby': await call('room:lobby'); break;
    }
    S.dockKey = '';
    render();
  }

  async function playAction(type) {
    if (!isMyTurn(S.st) || !S.st.actions[type]) return;
    Sound.play('click');
    $$('#dockCenter .act').forEach((b) => { b.disabled = true; });
    await call('action', { type });
    S.dockKey = '';
  }

  function addChip(d) {
    const st = S.st;
    const me = S.me;
    if (!st || !me || st.phase !== 'betting' || me.betConfirmed) return;
    fixTarget(st);
    const k = S.target;
    const lim = limitFor(st, k);
    if (getDraft(k) >= lim) { toast(k === 'main' ? 'Mise maximale atteinte.' : `Side bet au maximum (${fmt(lim)}).`, 'err'); return; }
    setDraft(k, Math.min(lim, getDraft(k) + d));
    Sound.play('chip');
    render();
  }

  // ---------------------------------------------------------------- salon & paramètres
  const FIELDS = [
    { k: 'decks', label: 'Nombre de jeux dans le sabot', type: 'select', num: true, opts: [[1, '1 jeu'], [2, '2 jeux'], [4, '4 jeux'], [6, '6 jeux'], [8, '8 jeux']] },
    { k: 'dealerSpeed', label: 'Vitesse du croupier', type: 'select', opts: [['slow', 'Posée'], ['normal', 'Normale'], ['fast', 'Rapide']] },
    { k: 'minBet', label: 'Mise minimale', type: 'number', min: 1 },
    { k: 'maxBet', label: 'Mise maximale', type: 'number', min: 1 },
    { k: 'startingChips', label: 'Cave de départ (jetons)', type: 'number', min: 10 },
    { k: 'bjPayout', label: 'Paiement du blackjack', type: 'select', opts: [['3:2', '3 pour 2 (classique)'], ['6:5', '6 pour 5 (Vegas radin)']] },
    { k: 'turnTime', label: 'Temps par décision (s)', type: 'number', min: 5, max: 120 },
    { k: 'betTime', label: 'Temps pour miser (s)', type: 'number', min: 5, max: 60 },
    { k: 'maxSeats', label: 'Places à la table', type: 'select', num: true, opts: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => [n, n + (n > 1 ? ' places' : ' place')]) },
    { k: 'sideMax', label: 'Mise max par side bet', type: 'number', min: 1 },
    { k: 'maxHands', label: 'Séparations', type: 'select', num: true, opts: [[1, 'Interdites'], [2, 'Jusqu\'à 2 mains'], [3, 'Jusqu\'à 3 mains'], [4, 'Jusqu\'à 4 mains']] },
    { k: 'dealerHitsSoft17', label: 'Croupier tire sur soft 17', type: 'toggle' },
    { k: 'doubleAfterSplit', label: 'Doubler après séparation', type: 'toggle' },
    { k: 'surrender', label: 'Abandon autorisé', type: 'toggle' },
    { k: 'insurance', label: 'Assurance proposée', type: 'toggle' },
    { k: 'allowRebuy', label: 'Recave autorisée', type: 'toggle' },
    { k: 'showCount', label: 'Comptage Hi-Lo visible', type: 'toggle' },
    { k: 'sidePerfectPairs', label: 'Side bet Paires parfaites', type: 'toggle' },
    { k: 'side21p3', label: 'Side bet 21+3', type: 'toggle' },
    { k: 'roast', label: 'Croupier insolent (langage grossier, 18+)', type: 'toggle' },
    { k: 'roastHard', label: 'Sans filtre : encore plus cru + commente tout (18+)', type: 'toggle' },
    { k: 'isPrivate', label: 'Table privée (cachée de la liste des tables)', type: 'toggle' }
  ];

  const fieldsFor = () => (UI() ? UI().fields : FIELDS);
  let settingsBound = false;

  function buildSettingsForm() {
    const f = $('#settingsForm');
    f.innerHTML = fieldsFor().map((fd) => {
      if (fd.type === 'toggle') return `<label class="set-row toggle"><span>${fd.label}</span><span class="sw"><input type="checkbox" name="${fd.k}"><i></i></span></label>`;
      if (fd.type === 'select') return `<label class="set-row"><span>${fd.label}</span><select name="${fd.k}">${fd.opts.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label>`;
      return `<label class="set-row"><span>${fd.label}</span><input type="number" name="${fd.k}" inputmode="numeric" ${fd.min ? `min="${fd.min}"` : ''} ${fd.max ? `max="${fd.max}"` : ''} step="1"></label>`;
    }).join('');
    if (settingsBound) return;
    settingsBound = true;
    f.addEventListener('change', async () => {
      if (!S.st || S.st.hostId !== S.st.you || S.st.phase !== 'lobby') return;
      const out = {};
      for (const fd of fieldsFor()) {
        const el = f.elements[fd.k];
        if (fd.type === 'toggle') out[fd.k] = el.checked;
        else if (fd.type === 'number' || fd.num) out[fd.k] = Number(el.value);
        else out[fd.k] = el.value;
      }
      const r = await call('room:settings', { settings: out });
      S.settingsFormKey = '';
      if (r.ok) Sound.play('click');
      renderLobby(S.st);
    });
    f.addEventListener('submit', (e) => e.preventDefault());
  }

  function renderLobby(st) {
    const modal = $('#lobby');
    const open = st.phase === 'lobby' || S.settingsOpen;
    modal.classList.toggle('hidden', !open);
    if (!open) return;
    const isHost = st.hostId === st.you;
    const editable = isHost && st.phase === 'lobby';
    $('#lobbyCode').textContent = st.code;
    $('#lobbyTitle').textContent = st.phase === 'lobby' ? `Table de ${GAME_INFO[st.game || 'blackjack'].label}` : 'Paramètres de la table';
    $('#lobbyClose').classList.toggle('hidden', st.phase === 'lobby');
    $('#btnStart').classList.toggle('hidden', st.phase !== 'lobby');
    const pausable = UI() ? UI().pausable : ['betting', 'settle'];
    $('#btnBackLobby').classList.toggle('hidden', !(isHost && pausable.includes(st.phase)));
    const seated = st.players.filter((p) => p.seat !== null);
    $('#lobbyCount').textContent = `${seated.length}/${st.settings.maxSeats}`;
    $('#btnStart').disabled = seated.length === 0;
    $('#btnAddBot').disabled = seated.length >= st.settings.maxSeats;
    const host = st.players.find((p) => p.id === st.hostId);
    $('#lobbyHint').textContent = st.phase !== 'lobby'
      ? (isHost ? 'Les paramètres se modifient depuis le salon : utilisez « Revenir au salon » entre deux manches.' : 'Seul l\'hôte peut modifier les paramètres.')
      : isHost ? 'Partagez le code, ajoutez des bots si besoin, puis lancez.' : `En attente de l'hôte${host ? ' (' + host.name + ')' : ''}…`;
    $('#settingsNote').textContent = editable ? '' : isHost ? '· verrouillés pendant la partie' : '· réglés par l\'hôte';

    $('#lobbyPlayers').innerHTML = st.players.map((p) => {
      const tags = [p.id === st.hostId ? 'Hôte' : '', p.id === st.you ? 'Vous' : '', p.isBot ? 'Bot IA' : '', p.seat === null ? 'Spectateur' : `Place ${p.seat + 1}`, !p.connected ? 'Hors ligne' : ''].filter(Boolean).join(' · ');
      return `<li><div class="avatar" style="--c:${p.color}">${p.isBot ? '🤖' : esc(p.name.charAt(0).toUpperCase())}</div>
        <div class="grow"><b>${esc(p.name)}</b><small>${tags} · ${fmt(p.chips)} jetons</small></div>
        ${isHost && p.id !== st.you ? `<button class="kick" data-kick="${p.id}" title="Exclure">✕</button>` : ''}</li>`;
    }).join('');

    const f = $('#settingsForm');
    const k = JSON.stringify(st.settings) + editable;
    const typingIn = f.contains(document.activeElement) && /^(INPUT|SELECT)$/.test(document.activeElement.tagName) && document.activeElement.type !== 'checkbox';
    if (S.settingsFormKey !== k && !typingIn) {
      for (const fd of fieldsFor()) {
        const el = f.elements[fd.k];
        if (!el) continue;
        if (fd.type === 'toggle') el.checked = !!st.settings[fd.k];
        else el.value = String(st.settings[fd.k]);
        el.disabled = !editable;
      }
      S.settingsFormKey = k;
    }
  }

  // ---------------------------------------------------------------- panneau latéral
  function renderSide(st) {
    // Classement au bénéfice réel : jetons − (cave de départ + recaves). Une recave ne fait pas monter au classement.
    const sorted = st.players.slice().sort((a, b) => b.profit - a.profit || a.rebuys - b.rebuys || b.chips - a.chips);
    $('#board').innerHTML = '<p class="board-note">Classé au bénéfice : jetons − (cave + recaves).</p>' + sorted.map((p, i) => `<div class="board-row ${p.id === st.you ? 'me' : ''}">
      <span class="rank">${i + 1}</span>
      <span>${esc(p.name)}<span class="meta">${fmt(p.chips)} jetons${p.rebuys ? ` · <b class="rb">${p.rebuys} recave${p.rebuys > 1 ? 's' : ''} (−${fmt(p.buyIn - st.settings.startingChips)})</b>` : ''}</span><span class="meta">V ${p.stats.wins} · D ${p.stats.losses} · N ${p.stats.pushes}${st.game === 'blackjack' ? ' · BJ ' + p.stats.blackjacks : ''}</span></span>
      <span class="val" style="color:${p.profit > 0 ? 'var(--green)' : p.profit < 0 ? 'var(--red)' : 'var(--gold-hi)'}">${p.profit ? signed(p.profit) : '±0'}<small style="color:var(--muted)">bénéfice</small></span>
    </div>`).join('');
    if (UI()) {
      $('#historyTitle').textContent = UI().historyTitle;
      $('#history').innerHTML = UI().historyHTML(st);
      const rk2 = st.game + JSON.stringify(st.settings);
      if (S.rulesKey !== rk2) { S.rulesKey = rk2; $('#rulesBox').innerHTML = UI().rulesHTML(st); }
      return;
    }
    $('#historyTitle').textContent = 'Historique du croupier';
    $('#history').innerHTML = st.history.length
      ? st.history.slice().reverse().map((h) => `<span class="${h.bust ? 'bust' : h.blackjack ? 'bj' : ''}" title="Manche ${h.round}">${h.blackjack ? 'BJ' : h.total}</span>`).join('')
      : '<span class="muted" style="background:none">Aucune manche jouée.</span>';

    const s = st.settings;
    const rk = 'blackjack' + JSON.stringify(s);
    if (S.rulesKey !== rk) {
      S.rulesKey = rk;
      $('#rulesBox').innerHTML = `
        <h4>Objectif</h4>
        <p>Battre le croupier en s'approchant de 21 sans le dépasser. Figures = 10, As = 1 ou 11.</p>
        <h4>Règles de cette table</h4>
        <ul>
          <li>${s.decks} jeu${s.decks > 1 ? 'x' : ''} de 52 cartes, mélange cryptographique côté serveur</li>
          <li>Blackjack payé ${s.bjPayout === '6:5' ? '6 pour 5' : '3 pour 2'}</li>
          <li>Le croupier ${s.dealerHitsSoft17 ? 'tire sur soft 17 (H17)' : 'reste sur tous les 17 (S17)'} et vérifie son blackjack</li>
          <li>Doubler sur les 2 premières cartes${s.doubleAfterSplit ? ', y compris après séparation' : ''}</li>
          <li>${s.maxHands > 1 ? `Séparation jusqu'à ${s.maxHands} mains (As séparés : une carte chacun)` : 'Séparation interdite'}</li>
          <li>Abandon ${s.surrender ? 'tardif autorisé (moitié de la mise rendue)' : 'interdit'}</li>
          <li>Assurance ${s.insurance ? 'proposée sur As visible (paie 2 pour 1)' : 'désactivée'}</li>
          <li>Mises de ${fmt(s.minBet)} à ${fmt(s.maxBet)} · cave ${fmt(s.startingChips)}${s.allowRebuy ? ' · recave autorisée' : ''}</li>
          <li>${s.turnTime} s par décision, ${s.betTime} s pour miser</li>
        </ul>
        <h4>Side bets</h4>
        ${s.sidePerfectPairs || s.side21p3 ? `<p>Facultatifs, de 1 à ${fmt(s.sideMax)} jetons chacun, résolus dès la donne (même si le croupier a blackjack). Choisissez où vont vos jetons avec les boutons Main / Paires / 21+3, la touche <kbd>T</kbd>, ou en cliquant sur les cercles de votre place.</p>` : '<p>Désactivés sur cette table.</p>'}
        ${s.sidePerfectPairs ? `<p><b>Paires parfaites</b> — vos 2 premières cartes font une paire (même rang exact) :</p>
        <table class="pay"><tr><td>Paire parfaite (même couleur et enseigne)</td><td>25:1</td></tr><tr><td>Paire de couleur (même couleur, enseigne différente)</td><td>12:1</td></tr><tr><td>Paire mixte (rouge + noir)</td><td>6:1</td></tr></table>` : ''}
        ${s.side21p3 ? `<p><b>21+3</b> — vos 2 cartes + la carte visible du croupier, comme une main de poker :</p>
        <table class="pay"><tr><td>Brelan assorti (3 cartes identiques)</td><td>100:1</td></tr><tr><td>Quinte flush</td><td>40:1</td></tr><tr><td>Brelan</td><td>30:1</td></tr><tr><td>Suite (As haut ou bas)</td><td>10:1</td></tr><tr><td>Couleur (même enseigne)</td><td>5:1</td></tr></table>` : ''}
        <h4>Raccourcis</h4>
        <ul>
          <li><kbd>1</kbd>…<kbd>6</kbd> jetons · <kbd>T</kbd> main / side bets · <kbd>⏎</kbd> miser · <kbd>⌫</kbd> effacer</li>
          <li><kbd>H</kbd> tirer · <kbd>S</kbd> rester · <kbd>D</kbd> doubler · <kbd>P</kbd> séparer · <kbd>R</kbd> abandonner</li>
          <li><kbd>A</kbd> conseil AXIOM · <kbd>O</kbd>/<kbd>N</kbd> assurance · <kbd>C</kbd> chat</li>
        </ul>`;
    }
  }

  function addLine(list, html, cls = '') {
    const li = document.createElement('li');
    if (cls) li.className = cls;
    li.innerHTML = html;
    list.appendChild(li);
    while (list.children.length > 120) list.firstElementChild.remove();
    list.scrollTop = list.scrollHeight;
  }

  function onChat(m) {
    addLine($('#chatList'), `<b style="color:${esc(m.color)}">${esc(m.name)}</b>${esc(m.text)}`);
    const side = $('#side');
    const chatActive = $('.tab[data-tab="chat"]').classList.contains('active');
    if (side.classList.contains('closed') || !chatActive) {
      $('#chatDot').classList.remove('hidden');
      if (m.id !== (S.st && S.st.you)) toast(`${m.name} : ${m.text}`);
    }
  }

  // ---------------------------------------------------------------- croupier IA : parole
  const CHAT_KEYS = new Set(['welcome', 'leave', 'hostChange', 'playerBJ', 'dealerBJ', 'streak', 'rebuy', 'botJoin', 'broke']);
  let frVoice = null;
  function pickVoice() {
    if (!('speechSynthesis' in window)) return;
    const vs = speechSynthesis.getVoices().filter((v) => /^fr/i.test(v.lang));
    frVoice = vs.find((v) => /google|thomas|amelie|daniel|paul/i.test(v.name)) || vs[0] || null;
  }
  if ('speechSynthesis' in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }

  // ---- File d'attente des répliques : chaque phrase reste affichée le temps d'être lue.
  // Priorité 2 = résultat important (jamais jeté), 1 = normal, 0 = commentaire/pique (jeté si embouteillage).
  const SAY_HIGH = new Set(['dealerBJ', 'playerBJ', 'bust', 'dealerBust', 'tableWins', 'houseWins', 'mixed', 'streak', 'broke',
    'sideWin', 'sideJackpot', 'pkWin', 'pkWinFold', 'pkSplit', 'pkAllIn', 'pkBust', 'rlResult', 'rlZero', 'rlBigWin', 'bcResult', 'bcTie', 'bcNatural']);
  const SAY_LOW = new Set(['jab', 'hit', 'stand', 'pkCheck', 'pkCall', 'pkFold', 'betsOpen', 'noMoreBets', 'rlBets', 'rlNoMore', 'bcBets', 'bcThird',
    'pkFlop', 'pkTurn', 'pkRiver', 'pkNewHand', 'pkBet', 'pkRaise', 'double', 'twentyOne', 'dealerStands', 'dealerReveal', 'noDealerBJ', 'timeout']);
  const sayQueue = [];
  let saying = null;
  let sayQuietUntil = 0; // pause obligatoire entre deux répliques

  function onSay(m) {
    // le journal reçoit tout, immédiatement
    const time = new Date(m.ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    addLine($('#logList'), `<time>${time}</time>${esc(m.text)}`);
    if (CHAT_KEYS.has(m.key)) addLine($('#chatList'), `<b>AXIOM</b>${esc(m.text)}`, 'from-ai');
    m.prio = SAY_HIGH.has(m.key) ? 2 : SAY_LOW.has(m.key) ? 0 : 1;
    const busy = !!saying || Date.now() < sayQuietUntil;
    // s'il parle déjà (ou fait sa pause), les piques et commentaires passent à la trappe
    if (busy && m.prio === 0) return;
    sayQueue.push(m);
    // au plus UNE réplique en attente : on garde la plus importante (la plus récente à égalité)
    if (sayQueue.length > 1) {
      sayQueue.sort((a, b) => b.prio - a.prio || b.ts - a.ts);
      sayQueue.length = 1;
    }
    // une réplique importante écourte une simple pique en cours
    if (saying && saying.prio === 0 && m.prio === 2 && Date.now() - saying.at > 900) { clearTimeout(onSay.next); sayQuietUntil = 0; showNextSay(); return; }
    if (!saying) {
      const wait = Math.max(0, sayQuietUntil - Date.now());
      clearTimeout(onSay.next);
      onSay.next = setTimeout(showNextSay, wait);
    }
  }

  function showNextSay() {
    const ai = $('#ai');
    const bubble = $('#speech');
    const m = sayQueue.shift();
    if (!m) { saying = null; return; }
    saying = { prio: m.prio, at: Date.now() };
    $('#speechText').textContent = m.text;
    bubble.classList.add('show');
    ai.classList.add('talking');
    clearTimeout(onSay.t1);
    onSay.t1 = setTimeout(() => ai.classList.remove('talking'), Math.min(3200, 400 + m.text.length * 45));
    ai.classList.remove('mood-happy', 'mood-alert');
    if (['dealerBJ', 'houseWins', 'bust'].includes(m.key)) ai.classList.add('mood-alert');
    else if (['playerBJ', 'tableWins', 'dealerBust', 'welcome', 'twentyOne'].includes(m.key)) ai.classList.add('mood-happy');
    // temps de lecture : ~1,8 s + 45 ms par caractère, entre 2,4 et 4,8 s
    const ms = Math.max(2400, Math.min(4800, 1800 + m.text.length * 45));
    let spoken = false;
    if (prefs.voice && 'speechSynthesis' in window) {
      try {
        speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(m.text);
        u.lang = 'fr-FR';
        if (frVoice) u.voice = frVoice;
        u.rate = 1.1;
        u.pitch = 0.8;
        u.onend = () => { if (spoken) endSay(); };
        spoken = true;
        speechSynthesis.speak(u);
      } catch (_) { spoken = false; }
    }
    clearTimeout(onSay.next);
    onSay.next = setTimeout(endSay, spoken ? 9000 : ms); // avec la voix, c'est la fin de la phrase qui décide (sécurité 9 s)
  }

  /** Fin d'une réplique : la bulle disparaît, puis vraie pause de silence avant la suivante. */
  function endSay() {
    clearTimeout(onSay.next);
    $('#speech').classList.remove('show');
    $('#ai').classList.remove('talking');
    saying = null;
    const pause = 2500 + Math.random() * 2500;
    sayQuietUntil = Date.now() + pause;
    if (sayQueue.length) onSay.next = setTimeout(showNextSay, pause);
  }

  function onFx(f) {
    const me = S.st && S.st.you;
    if (UI() && UI().onFx && UI().onFx(f)) return;
    switch (f.type) {
      case 'deal': Sound.play('deal'); break;
      case 'flip': Sound.play('flip'); break;
      case 'chip': Sound.play('chip'); break;
      case 'shuffle': Sound.play('shuffle'); break;
      case 'turn':
        if (f.playerId === me) { Sound.play('turn'); if (navigator.vibrate) navigator.vibrate(60); }
        break;
      case 'bust': if (f.playerId === me) Sound.play('bust'); break;
      case 'blackjack': if (f.playerId !== me) Sound.play('chip'); break;
    }
  }

  // ================================================================ minuteries (boucle d'animation)
  function tick() {
    const st = S.st;
    const bar = $('#timebarFill');
    if (st && UI() && UI().tick) { try { UI().tick(Date.now() + S.offset, st); } catch (err) { console.error(err); } }
    if (st && st.timer) {
      const now = Date.now() + S.offset;
      const left = Math.max(0, st.timer.endsAt - now);
      const frac = Math.max(0, Math.min(1, left / st.timer.duration));
      const urgent = left < 5000 && st.phase !== 'settle';
      bar.style.width = (frac * 100).toFixed(2) + '%';
      bar.classList.toggle('urgent', urgent);
      $$('[data-countdown]').forEach((el) => { el.textContent = Math.ceil(left / 1000) + ' s'; });
      if (st.phase === 'playing' && st.turn) {
        const av = $(`#seats .seat[data-seat="${st.turn.seat}"] .avatar`);
        if (av) { av.style.setProperty('--p', frac.toFixed(3)); av.classList.toggle('urgent', urgent); }
      }
    } else {
      bar.style.width = '0%';
      $$('[data-countdown]').forEach((el) => { el.textContent = ''; });
    }
    requestAnimationFrame(tick);
  }

  // ================================================================ événements globaux
  function bindGame() {
    $('#dock').addEventListener('click', (e) => {
      if (UI()) { UI().onDockClick(e); return; }
      const tg = e.target.closest('[data-target]');
      if (tg) { S.target = tg.dataset.target; Sound.play('click'); return updateBetControls(S.st); }
      const chip = e.target.closest('[data-chip]');
      if (chip && !chip.disabled) return addChip(Number(chip.dataset.chip));
      const act = e.target.closest('[data-act]');
      if (act && !act.disabled) return playAction(act.dataset.act);
      const d = e.target.closest('[data-do]');
      if (d && !d.disabled && d.tagName !== 'INPUT') dockAction(d.dataset.do, d);
    });
    $('#dock').addEventListener('input', (e) => { if (UI() && UI().onDockInput) UI().onDockInput(e); });
    $('#dock').addEventListener('change', (e) => {
      if (UI()) return;
      if (e.target.matches('input[data-do="autohint"]')) dockAction('autohint', e.target);
    });

    $('#codeChip').addEventListener('click', copyLink);
    $('#copyLink').addEventListener('click', copyLink);
    $('#btnSound').addEventListener('click', () => { prefs.sound = !prefs.sound; Sound.enabled = prefs.sound; savePrefs(); Sound.unlock(); Sound.play('chip'); renderTop(S.st); });
    $('#btnVoice').addEventListener('click', () => {
      if (!('speechSynthesis' in window)) return toast('Synthèse vocale non disponible sur ce navigateur.', 'err');
      prefs.voice = !prefs.voice; savePrefs(); if (!prefs.voice) speechSynthesis.cancel();
      toast(prefs.voice ? 'Voix du croupier activée.' : 'Voix du croupier coupée.', 'ok'); renderTop(S.st);
    });
    $('#btnSettings').addEventListener('click', () => { S.settingsOpen = true; S.settingsFormKey = ''; renderLobby(S.st); });
    $('#lobbyClose').addEventListener('click', () => { S.settingsOpen = false; renderLobby(S.st); });
    $('#lobby').addEventListener('click', (e) => { if (e.target.id === 'lobby' && S.st.phase !== 'lobby') { S.settingsOpen = false; renderLobby(S.st); } });
    $('#btnBackLobby').addEventListener('click', async () => { const r = await call('room:lobby'); if (r.ok) S.settingsOpen = false; });
    $('#btnStart').addEventListener('click', () => { Sound.unlock(); call('room:start'); });
    $('#btnAddBot').addEventListener('click', () => call('bot:add'));
    $('#lobbyPlayers').addEventListener('click', (e) => {
      const k = e.target.closest('[data-kick]');
      if (k) call('player:kick', { id: k.dataset.kick });
    });
    $('#btnLeave').addEventListener('click', async () => {
      if (Date.now() - S.leaveArmed > 3000) {
        S.leaveArmed = Date.now();
        toast('Cliquez à nouveau pour quitter la table.');
        return;
      }
      await emit('room:leave');
      clearSession();
      showHome();
    });
    $('#btnPanel').addEventListener('click', () => toggleSide());
    $('#closeSide').addEventListener('click', () => toggleSide(false));
    $$('.tab[data-tab]').forEach((t) => t.addEventListener('click', () => selectTab(t.dataset.tab)));
    $('#chatForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const i = $('#chatInput');
      const text = i.value.trim();
      if (!text) return;
      i.value = '';
      await call('chat', { text });
    });

    document.addEventListener('keydown', (e) => {
      if (!S.st || $('#game').classList.contains('hidden')) return;
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement && document.activeElement.tagName);
      if (e.key === 'Escape') {
        if (S.settingsOpen) { S.settingsOpen = false; renderLobby(S.st); }
        else if (innerWidth < 1100) toggleSide(false);
        if (typing) document.activeElement.blur();
        return;
      }
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
      const st = S.st;
      const key = e.key.toLowerCase();
      if (UI()) {
        // les raccourcis du jeu passent avant celui du chat
        if (UI().onKey && UI().onKey(e, key)) return;
        if (key === 'c') { e.preventDefault(); toggleSide(true); selectTab('chat'); $('#chatInput').focus(); }
        return;
      }
      if (st.phase === 'betting' && S.me && !S.me.betConfirmed) {
        const denoms = availableDenoms(st);
        const n = Number(e.key);
        if (n >= 1 && n <= denoms.length) { e.preventDefault(); return addChip(denoms[n - 1]); }
        if (e.key === 'Enter') {
          e.preventDefault();
          if (!draftTotal() && S.last.main) rebet(st);
          return dockAction('bet');
        }
        if (e.key === 'Backspace') { e.preventDefault(); return dockAction('clear'); }
        if (key === 't') {
          const avail = TARGETS.filter((k) => sideOn(st, k));
          S.target = avail[(avail.indexOf(S.target) + 1) % avail.length];
          Sound.play('click');
          return render();
        }
      }
      if (st.phase === 'insurance' && st.actions && st.actions.insurance) {
        if (key === 'o' || key === 'y') return dockAction('ins-yes');
        if (key === 'n') return dockAction('ins-no');
      }
      if (isMyTurn(st)) {
        const map = { h: 'hit', s: 'stand', d: 'double', p: 'split', r: 'surrender' };
        if (map[key]) { e.preventDefault(); return playAction(map[key]); }
        if (key === 'a') return dockAction('hint');
      }
      if (key === 'c') { e.preventDefault(); toggleSide(true); selectTab('chat'); $('#chatInput').focus(); }
    });

    addEventListener('resize', fit);
    if ('ResizeObserver' in window) new ResizeObserver(fit).observe($('#stageWrap'));
    document.addEventListener('pointerdown', () => Sound.unlock(), { once: true });
  }

  function toggleSide(force) {
    const side = $('#side');
    const open = force === undefined ? side.classList.contains('closed') : force;
    side.classList.toggle('closed', !open);
    if (open && $('.tab[data-tab="chat"]').classList.contains('active')) $('#chatDot').classList.add('hidden');
    setTimeout(fit, 320);
  }

  function selectTab(name) {
    $$('.tab[data-tab]').forEach((t) => t.classList.toggle('active', t.dataset.tab === name));
    $$('.tab-body').forEach((b) => b.classList.toggle('active', b.dataset.body === name));
    if (name === 'chat') $('#chatDot').classList.add('hidden');
    const list = name === 'chat' ? $('#chatList') : name === 'log' ? $('#logList') : null;
    if (list) list.scrollTop = list.scrollHeight;
  }

  async function copyLink() {
    if (!S.st) return;
    const url = new URL(location.href);
    url.search = '';
    url.hash = '';
    url.searchParams.set('room', S.st.code);
    const text = url.toString();
    try {
      await navigator.clipboard.writeText(text);
      toast('Lien d\'invitation copié : ' + S.st.code, 'ok');
    } catch (_) {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); toast('Lien copié.', 'ok'); } catch (__) { toast(text); }
      ta.remove();
    }
  }

  // ================================================================ démarrage
  /** Boîte à outils exposée aux modules de jeu (poker, roulette, baccara). */
  function exposeApi() {
    window.AX = {
      $, $$, esc, fmt, signed, toast, centerMsg, confetti, chipHTML, chipStack, DENOMS,
      syncHand, makeCard, updateCard,
      call, act: (payload) => call('game:action', payload),
      get st() { return S.st; }, get me() { return S.me; }, get portrait() { return !!S.portrait; },
      get scale() { return S.scale; }, get offset() { return S.offset; }, get noAnim() { return S.noAnim; },
      prefs, savePrefs, fit, render: () => render(),
      setPortraitHeight(h) { if (S.portraitH !== h) { S.portraitH = h; requestAnimationFrame(fit); } },
      dockKey(key) { if (S.dockKey === key) return false; S.dockKey = key; return true; },
      resetDock() { S.dockKey = ''; }
    };
  }

  /** Le croupier AXIOM (avatar + bulle) suit le jeu affiché. */
  function placeDealer() {
    const host = gameOf() === 'blackjack' ? $('#stage .dealer-zone') : activeStage();
    if (host && $('#ai').parentElement !== host) { host.appendChild($('#ai')); host.appendChild($('#speech')); }
  }

  function boot() {
    exposeApi();
    Cards.installDefs();
    for (const g of Object.values(window.GameUI || {})) if (g.mount) g.mount();
    buildHome();
    buildSettingsForm();
    renderShoeStack();
    bindGame();
    requestAnimationFrame(tick);
    if (window.__ioReady || window.__ioFailed) connect();
    else document.addEventListener('io-ready', connect, { once: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
