/* AXIOM 21 — interface Poker Texas Hold'em */
(function () {
  'use strict';
  let A;
  let root;
  let raiseTo = 0;
  let hint = null;
  let hintKey = '';
  let wonShown = -1;
  // Cacher ses propres cartes sur son écran (anti-regard par-dessus l'épaule). Mémorisé dans le navigateur.
  const hidden = () => !!(A && A.prefs.pkHideCards);
  /** Cartes masquées seulement pendant la main : à l'abattage, elles sont publiques de toute façon. */
  const masking = (st) => hidden() && st.phase !== 'handover';
  function toggleHide() {
    A.prefs.pkHideCards = !hidden();
    A.savePrefs();
    window.Sound.play('flip');
    A.resetDock();
    A.render();
  }
  const PE = window.PokerEval;

  const L = {
    land: { W: 1280, H: 720, cx: 640, cy: 362, frx: 470, fry: 222, srx: 548, sry: 292, board: { y: 345, w: 72, h: 101 } },
    port: { W: 800, H: 1120, cx: 400, cy: 560, frx: 290, fry: 420, srx: 330, sry: 470, board: { y: 548, w: 66, h: 92 } }
  };
  const geo = () => (A.portrait ? L.port : L.land);

  function mount() {
    A = window.AX;
    root = A.$('#stage-poker');
    root.innerHTML = `
      <div class="pk-felt"><div class="pk-felt-in"></div><div class="pk-logo">AXIOM <span>HOLD'EM</span></div></div>
      <div class="pk-deck" data-shoe></div>
      <div class="pk-pot" id="pkPot"></div>
      <div class="pk-board" id="pkBoard"></div>
      <div class="pk-pots" id="pkPots"></div>
      <div id="pkSeats"></div>`;
  }

  // ------------------------------------------------------------ disposition des places
  function seatLayout(st) {
    const g = geo();
    const seated = st.players.filter((p) => p.seat !== null);
    const k = seated.length;
    const meIdx = Math.max(0, seated.findIndex((p) => p.id === st.you));
    const pos = {};
    seated.forEach((p, i) => {
      const a = ((90 + ((i - meIdx) * 360) / Math.max(1, k)) * Math.PI) / 180;
      const x = g.cx + g.srx * Math.cos(a);
      const y = g.cy + g.sry * Math.sin(a);
      pos[p.id] = { x, y, dx: g.cx - x, dy: g.cy - y };
    });
    return pos;
  }

  function render(st) {
    const g = geo();
    Object.assign(A.$('.pk-felt', root).style, { left: g.cx - g.frx + 'px', top: g.cy - g.fry + 'px', width: g.frx * 2 + 'px', height: g.fry * 2 + 'px' });
    const board = A.$('#pkBoard', root);
    Object.assign(board.style, { left: g.cx + 'px', top: g.board.y + 'px' });
    A.syncHand(board, st.board || []);
    renderPot(st);
    renderSeats(st);
    highlightBest(st);
    const me = A.me;
    if (liveHintOn() && me && me.inHand && !me.folded && !masking(st) && st.phase !== 'handover') computeHint(st);
    renderDock(st);
  }

  function renderPot(st) {
    const g = geo();
    const pot = A.$('#pkPot', root);
    Object.assign(pot.style, { left: g.cx + 'px', top: g.board.y - 92 + 'px' });
    const committedBefore = st.pot - st.streetBets; // pot déjà ramassé
    pot.classList.toggle('hidden', !st.pot);
    const k = st.pot + '|' + committedBefore;
    if (pot.dataset.k !== k) {
      pot.dataset.k = k;
      pot.innerHTML = `<div class="stack">${A.chipStack(committedBefore).slice(-6).map((v, j) => A.chipHTML(v, `style="top:${-j * 3}px"`)).join('')}</div><b>Pot ${A.fmt(st.pot)}</b>`;
    }
    const pots = A.$('#pkPots', root);
    Object.assign(pots.style, { left: g.cx + 'px', top: g.board.y + 70 + 'px' });
    if (st.phase === 'handover' && st.pots.length) {
      pots.innerHTML = st.pots.map((pt, i) => {
        const names = pt.winners.map((id) => (st.players.find((p) => p.id === id) || {}).name).filter(Boolean).join(' & ');
        return `<div class="pk-potres"><span>${st.pots.length > 1 ? (i === 0 ? 'Pot principal' : 'Pot secondaire ' + i) : 'Pot'} ${A.fmt(pt.amount)}</span><b>${A.esc(names)}</b>${pt.hand ? `<em>${A.esc(pt.hand)}</em>` : ''}</div>`;
      }).join('');
    } else pots.innerHTML = '';
  }

  function renderSeats(st) {
    const box = A.$('#pkSeats', root);
    const pos = seatLayout(st);
    const present = new Set(Object.keys(pos));
    A.$$('.pk-seat', box).forEach((el) => { if (!present.has(el.dataset.id)) el.remove(); });
    for (const p of st.players) {
      if (!pos[p.id]) continue;
      let el = box.querySelector(`.pk-seat[data-id="${p.id}"]`);
      if (!el) {
        el = document.createElement('div');
        el.className = 'pk-seat';
        el.dataset.id = p.id;
        el.innerHTML = `<div class="pk-cards hand"></div><div class="pk-bet"></div><div class="pk-btn hidden">D</div>
          <div class="plate"><div class="avatar"></div><div class="plate-txt"><div class="plate-name"></div><div class="plate-chips"></div></div></div>
          <div class="pk-tag hidden"></div><div class="pk-hand hidden"></div><div class="pk-eq hidden"><b></b><i><s></s></i></div>`;
        el.querySelector('.pk-cards').addEventListener('click', () => { if (el.classList.contains('me')) toggleHide(); });
        box.appendChild(el);
      }
      const ps = pos[p.id];
      el.style.left = ps.x.toFixed(1) + 'px';
      el.style.top = ps.y.toFixed(1) + 'px';
      const isMe = p.id === st.you;
      const turn = st.turn && st.turn.playerId === p.id;
      el.classList.toggle('me', isMe);
      el.classList.toggle('upper', ps.dy > 60); // places du haut : étiquettes à côté du nom, pas au-dessus
      el.classList.toggle('turn', !!turn);
      el.classList.toggle('folded', !!p.folded);
      el.classList.toggle('out', !p.inHand && ['preflop', 'flop', 'turn', 'river'].includes(st.phase));
      el.classList.toggle('winner', st.phase === 'handover' && p.won > 0);
      el.classList.toggle('away', !p.connected || p.left);
      // cartes vers le centre
      const cards = A.$('.pk-cards', el);
      const f = isMe ? 0.2 : 0.27;
      Object.assign(cards.style, { left: (ps.dx * f).toFixed(1) + 'px', top: (ps.dy * f - (isMe ? 64 : 34)).toFixed(1) + 'px' });
      const hole = p.hole || [];
      A.syncHand(cards, isMe && masking(st) ? hole.map((c) => ({ id: c.id, hidden: true })) : hole);
      cards.classList.toggle('masked', isMe && masking(st) && hole.length > 0);
      cards.title = isMe && hole.length ? (masking(st) ? 'Cliquez pour voir vos cartes (V)' : 'Cliquez pour cacher vos cartes (V)') : '';
      // mise devant le joueur
      const bet = A.$('.pk-bet', el);
      // ma mise à droite de mes cartes (jamais dessus) ; les autres entre leur place et le centre
      if (isMe) Object.assign(bet.style, { left: (ps.dx * 0.5 + (A.portrait ? 150 : 128)).toFixed(1) + 'px', top: (ps.dy * 0.42).toFixed(1) + 'px' });
      else Object.assign(bet.style, { left: (ps.dx * 0.5).toFixed(1) + 'px', top: (ps.dy * 0.5).toFixed(1) + 'px' });
      const bk = String(p.bet);
      if (bet.dataset.k !== bk) {
        bet.dataset.k = bk;
        bet.innerHTML = p.bet ? `<div class="stack">${A.chipStack(p.bet).slice(-5).map((v, j) => A.chipHTML(v, `style="top:${-j * 3}px"`)).join('')}</div><b>${A.fmt(p.bet)}</b>` : '';
      }
      // bouton du donneur
      const btn = A.$('.pk-btn', el);
      btn.classList.toggle('hidden', st.button !== p.seat || st.phase === 'waiting' || st.phase === 'lobby');
      const len = Math.hypot(ps.dx, ps.dy) || 1;
      const side = { x: -ps.dy / len, y: ps.dx / len }; // perpendiculaire à l'axe place → centre
      if (isMe) Object.assign(btn.style, { left: (ps.dx * 0.5 - (A.portrait ? 128 : 112)).toFixed(1) + 'px', top: (ps.dy * 0.42).toFixed(1) + 'px' });
      else Object.assign(btn.style, { left: (ps.dx * 0.5 + side.x * 74).toFixed(1) + 'px', top: (ps.dy * 0.5 + side.y * 74).toFixed(1) + 'px' });
      // plaque
      const av = A.$('.avatar', el);
      av.style.setProperty('--c', p.color);
      av.textContent = p.isBot ? '🤖' : p.name.charAt(0).toUpperCase();
      av.classList.toggle('ring', !!turn);
      const tags = [st.sbSeat === p.seat && p.inHand ? '<span class="plate-tag">SB</span>' : '', st.bbSeat === p.seat && p.inHand ? '<span class="plate-tag">BB</span>' : '', p.id === st.hostId ? '<span class="plate-tag host">HÔTE</span>' : ''].join('');
      A.$('.plate-name', el).innerHTML = `${p.isBot ? '' : `<i class="status-dot ${p.connected && !p.left ? '' : 'off'}"></i>`}${A.esc(p.name.replace(/^🤖\s*/, ''))} ${tags}`;
      A.$('.plate-chips', el).textContent = p.allIn && p.inHand ? 'TAPIS' : A.fmt(p.chips);
      // étiquette d'action
      const tag = A.$('.pk-tag', el);
      const label = st.phase === 'handover' && p.won > 0 ? '+' + A.fmt(p.won) : p.lastAction;
      tag.classList.toggle('hidden', !label);
      tag.className = 'pk-tag' + (label ? '' : ' hidden') + (p.won > 0 && st.phase === 'handover' ? ' win' : p.folded ? ' fold' : p.allIn ? ' allin' : '');
      tag.textContent = label || '';
      // % de victoire façon Winamax (uniquement quand les mains sont retournées)
      const eqEl = A.$('.pk-eq', el);
      const eq = p.equity;
      eqEl.classList.toggle('hidden', !eq);
      if (eq) {
        const lead = st.players.filter((x) => x.equity).every((x) => x.equity.equity <= eq.equity + 1e-9);
        const pct = Math.round(eq.equity * 1000) / 10;
        eqEl.classList.toggle('lead', lead && eq.equity > 0);
        eqEl.classList.toggle('dead', eq.equity === 0);
        eqEl.classList.toggle('pending', !!eq.pending);
        const txt = eq.pending ? '… %' : (pct % 1 ? pct.toFixed(1) : pct) + ' %' + (eq.tie >= 0.015 && eq.win < 0.995 ? ` · égalité ${Math.round(eq.tie * 100)} %` : '');
        if (eqEl.dataset.k !== txt) { eqEl.dataset.k = txt; A.$('b', eqEl).textContent = txt; eqEl.classList.remove('bump'); void eqEl.offsetWidth; eqEl.classList.add('bump'); }
        A.$('s', eqEl).style.width = (eq.equity * 100).toFixed(1) + '%';
      }
      const hn = A.$('.pk-hand', el);
      hn.classList.toggle('hidden', !p.handName);
      hn.textContent = p.handName || '';
    }
  }

  function highlightBest(st) {
    A.$$('.card.glow', root).forEach((c) => c.classList.remove('glow'));
    if (st.phase !== 'handover') return;
    for (const p of st.players) {
      if (!(p.won > 0) || !p.bestIds) continue;
      for (const id of p.bestIds) {
        const c = root.querySelector(`.card[data-id="${CSS.escape(id)}"]`);
        if (c) c.classList.add('glow');
      }
    }
  }

  // ------------------------------------------------------------ dock
  function myTurn(st) { return !!(st.actions && st.turn && st.turn.playerId === st.you); }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function preset(st, frac) {
    const a = st.actions;
    const toCall = a.callAmount || 0;
    const potAfter = st.pot + toCall;
    const to = st.currentBet + Math.round(potAfter * frac);
    return clamp(to, a.minRaiseTo, a.maxRaiseTo);
  }

  function myHandName(st) {
    const me = A.me;
    if (masking(st)) return null;
    if (!me || !me.hole || me.hole.length < 2 || me.hole[0].hidden) return null;
    const cards = me.hole.concat(st.board || []);
    if (cards.length < 5) {
      const [a, b] = me.hole;
      if (a.rank === b.rank) return 'Paire servie de ' + a.rank;
      return `${a.rank}-${b.rank}${a.suit === b.suit ? ' assorties' : ''}`;
    }
    return PE.best(cards).name;
  }

  /** Le conseil se recalcule tout seul (cartes, mises, joueurs couchés) une fois activé. */
  const liveHintOn = () => !!(A && A.prefs.pkLiveHint);
  let eqCache = { key: '', eq: null, prev: null };
  function computeHint(st) {
    const me = A.me;
    if (!me || !me.hole || me.hole.length < 2 || me.hole[0].hidden) return;
    const nb = (st.board || []).length;
    if (nb === 1 || nb === 2) return; // flop en cours de distribution : on attend les 3 cartes
    const a0 = st.actions || {};
    const live = st.players.filter((p) => p.inHand && !p.folded).length;
    const opp = Math.max(1, live - 1);
    // l'équité ne dépend que des cartes et du nombre d'adversaires ; le conseil dépend aussi des mises
    const eqKey = JSON.stringify([st.round, (st.board || []).map((c) => c.id), me.hole.map((c) => c.id), opp]);
    const key = JSON.stringify([eqKey, st.currentBet, st.pot, a0.callAmount || 0, !!st.actions]);
    if (hintKey === key) return;
    hintKey = key;
    const fresh = eqCache.key !== eqKey;
    if (hint && fresh) hint.pending = true;
    clearTimeout(computeHint.t);
    computeHint.t = setTimeout(() => {
      if (hintKey !== key) return;
      if (fresh) {
        const sameHand = eqCache.key && JSON.parse(eqCache.key)[0] === st.round;
        eqCache = { key: eqKey, eq: PE.equity(me.hole, st.board || [], opp, 4000), prev: sameHand ? eqCache.eq : null };
      }
      const eq = eqCache.eq;
      const a = st.actions || {};
      const toCall = a.callAmount || 0;
      const odds = toCall ? toCall / (st.pot + toCall) : 0;
      let advice;
      if (!st.actions) advice = eq * (opp + 1) > 1.6 ? 'Main forte. Attendez votre tour pour mettre la pression.' : eq * (opp + 1) < 0.7 ? 'Main faible : ne mettez pas trop de jetons si on relance.' : 'Main moyenne : voyez venir.';
      else if (!toCall) advice = eq * (opp + 1) > 1.5 ? 'Main forte : misez pour faire grossir le pot.' : 'Checkez, rien ne presse.';
      else if (eq < odds * 0.9) advice = `Couchez-vous : il faut ${Math.round(odds * 100)} % de chances pour suivre, vous en avez ~${Math.round(eq * 100)} %.`;
      else if (eq * (opp + 1) > 1.8) advice = 'Main très forte : relancez.';
      else advice = `Suivre est rentable (cote du pot ${Math.round(odds * 100)} %).`;
      const d = eqCache.prev != null ? eq - eqCache.prev : 0;
      hint = { eq, opp, advice, delta: Math.abs(d) >= 0.02 ? d : 0 };
      A.resetDock();
      A.render();
    }, 40);
  }

  function renderDock(st) {
    const me = A.me;
    const c = A.$('#dockCenter');
    const right = A.$('#dockRight');
    if (!me) return;
    const turn = myTurn(st);
    const a = st.actions;
    if (turn && (!raiseTo || raiseTo < a.minRaiseTo || raiseTo > a.maxRaiseTo)) raiseTo = a.minRaiseTo;
    const handName = myHandName(st);
    const turnP = st.turn ? st.players.find((p) => p.id === st.turn.playerId) : null;
    const key = JSON.stringify([st.phase, turn, a, raiseTo, me.seat, me.chips, me.inHand, me.folded, handName, turnP && turnP.id, st.canRebuy, hint && [hint.advice, hint.eq, hint.pending], st.round, me.won, hidden(), liveHintOn()]);
    if (!A.dockKey(key)) return;

    if (me.seat === null) {
      c.innerHTML = `<div class="dock-msg">Vous êtes spectateur<small>Vous jouerez dès la prochaine main.</small></div><button class="btn btn-gold" data-pk="sit">Prendre une place</button>`;
      right.innerHTML = '';
      return;
    }
    if (st.canRebuy && !me.inHand) {
      c.innerHTML = `<div class="dock-msg">Plus de jetons<small>Recave pour revenir à la prochaine main.</small></div><button class="btn btn-gold" data-pk="rebuy">Se recaver (+${A.fmt(st.settings.startingChips)})</button>`;
      right.innerHTML = '';
      return;
    }
    if (!me.inHand && me.chips <= 0 && !st.settings.allowRebuy) {
      c.innerHTML = '<div class="dock-msg">Vous êtes à sec<small>La recave est désactivée sur cette table : vous pouvez regarder la partie.</small></div>';
      right.innerHTML = '';
      return;
    }
    const hasCards = me.inHand && me.hole && me.hole.length > 0 && st.phase !== 'handover';
    const eyeBtn = hasCards ? `<button class="btn btn-sm btn-ghost pk-eye" data-pk="eye">${masking(st) ? '👁 Voir mes cartes' : '🙈 Cacher mes cartes'} <kbd>V</kbd></button>` : '';
    const showHint = liveHintOn() && hint && hint.advice && me.inHand && !me.folded && st.phase !== 'handover';
    const hintBox = masking(st) ? '' : showHint
      ? `<div class="hint-box pk-live ${hint.pending ? 'pending' : ''}"><button class="pk-hint-x" data-pk="hintoff" title="Masquer le conseil">✕</button><b>Équité ≈ ${Math.round(hint.eq * 100)} %</b>${hint.delta ? ` <em class="${hint.delta > 0 ? 'up' : 'down'}">${hint.delta > 0 ? '▲' : '▼'} ${Math.abs(Math.round(hint.delta * 100))}</em>` : ''} contre ${hint.opp} adversaire${hint.opp > 1 ? 's' : ''}<br>${A.esc(hint.advice)}</div>`
      : me.inHand && !me.folded && handName ? '<button class="btn btn-sm hint-btn" data-pk="hint">✦ Conseil AXIOM <kbd>H</kbd></button>' : '';

    if (turn) {
      const callLabel = a.check ? 'Checker' : `Suivre ${A.fmt(a.callAmount)}`;
      const raiseLabel = a.isBet ? 'Miser' : 'Relancer à';
      c.innerHTML = `
        <button class="btn act stand" data-pk="fold">Se coucher<kbd>F</kbd></button>
        <button class="btn act hit" data-pk="${a.check ? 'check' : 'call'}">${callLabel}<kbd>C</kbd></button>
        ${a.raise ? `<div class="pk-raise">
          <div class="pk-presets">
            <button class="btn btn-ghost btn-sm" data-pkset="min">Min</button>
            <button class="btn btn-ghost btn-sm" data-pkset="0.5">½ pot</button>
            <button class="btn btn-ghost btn-sm" data-pkset="0.75">¾ pot</button>
            <button class="btn btn-ghost btn-sm" data-pkset="1">Pot</button>
          </div>
          <input type="range" id="pkSlider" min="${a.minRaiseTo}" max="${a.maxRaiseTo}" step="1" value="${raiseTo}">
        </div>
        <button class="btn act double" data-pk="raise">${raiseLabel} <b id="pkRaiseVal">${A.fmt(raiseTo)}</b><kbd>R</kbd></button>` : ''}
        <button class="btn act split" data-pk="allin">Tapis ${A.fmt(me.chips + me.bet)}<kbd>A</kbd></button>`;
      right.innerHTML = eyeBtn + (handName ? `<div class="hint-box"><b>${A.esc(handName)}</b></div>` : '') + hintBox;
      return;
    }
    let msg = '';
    let sub = '';
    switch (st.phase) {
      case 'lobby': msg = 'Salon de la table'; sub = st.hostId === st.you ? 'Réglez la table puis lancez.' : 'En attente de l\'hôte…'; break;
      case 'waiting': msg = 'En attente de joueurs'; sub = 'Il faut au moins 2 joueurs avec des jetons (ajoutez un bot dans le salon).'; break;
      case 'handover': {
        msg = me.won > 0 ? `Vous gagnez ${A.fmt(me.won)}` : me.inHand ? (me.lastNet < 0 ? `Main perdue (${A.signed(me.lastNet)})` : 'Main terminée') : 'Main terminée';
        sub = 'Main suivante dans';
        break;
      }
      default:
        if (!me.inHand) { msg = 'Vous jouerez la prochaine main'; sub = turnP ? `Au tour de ${turnP.name}` : ''; }
        else if (me.folded) { msg = 'Vous vous êtes couché'; sub = turnP ? `Au tour de ${turnP.name}` : ''; }
        else { msg = turnP ? `Au tour de ${turnP.name}` : 'Distribution…'; sub = handName ? 'Votre main : ' + handName : ''; }
    }
    c.innerHTML = `<div class="dock-msg">${A.esc(msg)}<small>${A.esc(sub)}${st.phase === 'handover' || (turnP && !turnP.isBot) ? ' <span data-countdown></span>' : ''}</small></div>` + (st.phase === 'handover' && st.hostId === st.you ? '<button class="btn btn-ghost btn-sm" data-pk="lobby">Pause / salon</button>' : '');
    right.innerHTML = eyeBtn + (hintBox || `<div class="hint-box muted">Blindes <b>${A.fmt(st.blinds.sb)}/${A.fmt(st.blinds.bb)}</b>${st.settings.blindsEvery ? `<br>Elles doublent toutes les ${st.settings.blindsEvery} mains` : ''}</div>`);
  }

  async function doAction(action) {
    const st = A.st;
    if (!myTurn(st)) return;
    const payload = { kind: 'poker', action };
    if (action === 'raise') payload.amount = raiseTo;
    A.$$('#dockCenter .act').forEach((b) => { b.disabled = true; });
    window.Sound.play('click');
    await A.act(payload);
    A.resetDock();
  }

  function onDockClick(e) {
    const st = A.st;
    const pre = e.target.closest('[data-pkset]');
    if (pre && myTurn(st)) {
      const v = pre.dataset.pkset;
      raiseTo = v === 'min' ? st.actions.minRaiseTo : preset(st, Number(v));
      window.Sound.play('click');
      A.resetDock();
      A.render();
      return;
    }
    const b = e.target.closest('[data-pk]');
    if (!b || b.disabled) return;
    const w = b.dataset.pk;
    if (w === 'sit') return A.call('seat:take');
    if (w === 'rebuy') return A.call('rebuy');
    if (w === 'lobby') return A.call('room:lobby');
    if (w === 'hint') { A.prefs.pkLiveHint = true; A.savePrefs(); hintKey = ''; computeHint(st); return; }
    if (w === 'hintoff') { A.prefs.pkLiveHint = false; A.savePrefs(); A.resetDock(); A.render(); return; }
    if (w === 'eye') { toggleHide(); return; }
    doAction(w);
  }

  function onDockInput(e) {
    if (e.target.id !== 'pkSlider') return;
    raiseTo = Number(e.target.value);
    const v = A.$('#pkRaiseVal');
    if (v) v.textContent = A.fmt(raiseTo);
  }

  /** Renvoie true si la touche est un raccourci poker (même hors de son tour, pour ne pas ouvrir le chat par erreur). */
  function onKey(e, key) {
    const st = A.st;
    if (!['f', 'c', 'r', 'a', 'h', 'v'].includes(key)) return false;
    e.preventDefault();
    if (key === 'v') { toggleHide(); return true; }
    if (key === 'h') { A.prefs.pkLiveHint = !liveHintOn(); A.savePrefs(); hintKey = ''; if (liveHintOn()) computeHint(st); A.resetDock(); A.render(); return true; }
    if (!myTurn(st)) return true;
    const a = st.actions;
    if (key === 'f') doAction('fold');
    else if (key === 'c') doAction(a.check ? 'check' : 'call');
    else if (key === 'r' && a.raise) doAction('raise');
    else if (key === 'a') doAction('allin');
    return true;
  }

  function onState(prev, st, noAnim) {
    if (prev && prev.round !== st.round) { hint = null; hintKey = ''; raiseTo = 0; }
    if (st.phase === 'handover' && wonShown !== st.round && !noAnim) {
      wonShown = st.round;
      const me = st.players.find((p) => p.id === st.you);
      if (me && me.won > 0) {
        const pot = st.pots[0];
        A.centerMsg('+' + A.fmt(me.won), pot && pot.hand ? pot.hand : 'Pot remporté', 'pos');
        window.Sound.play(me.won >= st.blinds.bb * 30 ? 'blackjack' : 'win');
        if (me.won >= st.blinds.bb * 30) A.confetti(160);
      }
    }
  }

  function onFx(f) {
    if (f.type === 'fold' || f.type === 'check') { window.Sound.play('click'); return true; }
    return false;
  }

  function tick(now, st) {
    if (!st.timer || !st.turn) return;
    const left = Math.max(0, st.timer.endsAt - now);
    const frac = Math.max(0, Math.min(1, left / st.timer.duration));
    const av = root && root.querySelector(`.pk-seat[data-id="${st.turn.playerId}"] .avatar`);
    if (av) { av.style.setProperty('--p', frac.toFixed(3)); av.classList.toggle('urgent', left < 5000); }
  }

  window.GameUI = window.GameUI || {};
  window.GameUI.poker = {
    mount,
    render,
    tick,
    onState,
    onFx,
    onKey,
    onDockClick,
    onDockInput,
    settledPhase: 'handover',
    pausable: ['handover', 'waiting'],
    historyTitle: 'Dernières mains',
    size(portrait) { const g = portrait ? L.port : L.land; return { W: g.W, H: g.H }; },
    liveCards(st) {
      const ids = (st.board || []).map((c) => c.id);
      st.players.forEach((p) => (p.hole || []).forEach((c) => ids.push(c.id)));
      return ids;
    },
    topInfo(st) {
      const labels = { lobby: 'Salon', waiting: 'En attente', preflop: 'Préflop', flop: 'Flop', turn: 'Turn', river: 'River', handover: 'Résultat' };
      return `<span>Blindes <b>${A.fmt(st.blinds.sb)}/${A.fmt(st.blinds.bb)}</b></span><span>Phase <b>${labels[st.phase] || st.phase}</b></span>`;
    },
    historyHTML(st) {
      if (!st.history.length) return '<span class="muted" style="background:none">Aucune main jouée.</span>';
      return '<div class="pk-hist">' + st.history.slice().reverse().map((h) => `<div><small>#${h.round}</small><b>${A.esc(h.winner)}</b><span>${A.fmt(h.amount)}</span>${h.hand ? `<em>${A.esc(h.hand)}</em>` : '<em>sans abattage</em>'}</div>`).join('') + '</div>';
    },
    rulesHTML(st) {
      const s = st.settings;
      return `<h4>Texas Hold'em No-Limit</h4>
        <p>2 cartes fermées par joueur, 5 cartes communes (flop, turn, river). La meilleure combinaison de 5 cartes parmi les 7 gagne. Mise maximale : tout votre tapis.</p>
        <h4>Combinaisons (de la plus forte)</h4>
        <ol style="margin:0;padding-left:20px"><li>Quinte flush</li><li>Carré</li><li>Full</li><li>Couleur</li><li>Suite</li><li>Brelan</li><li>Double paire</li><li>Paire</li><li>Carte haute</li></ol>
        <h4>Cette table</h4>
        <ul><li>Blindes ${A.fmt(s.smallBlind)}/${A.fmt(s.bigBlind)}${s.blindsEvery ? `, doublées toutes les ${s.blindsEvery} mains` : ''}</li>
        <li>Tapis de départ ${A.fmt(s.startingChips)}${s.allowRebuy ? ' · recave quand vous êtes à sec' : ''}</li>
        <li>${s.turnTime} s pour jouer (sinon check, ou couché s'il faut payer)</li>
        <li>Relance minimale = dernière relance ; un tapis incomplet ne rouvre pas les relances. Pots secondaires gérés automatiquement.</li></ul>
        <h4>Raccourcis</h4><ul><li><kbd>F</kbd> se coucher · <kbd>C</kbd> checker/suivre · <kbd>R</kbd> relancer · <kbd>A</kbd> tapis · <kbd>H</kbd> conseil · <kbd>V</kbd> cacher/voir mes cartes</li></ul>`;
    },
    fields: [
      { k: 'smallBlind', label: 'Petite blinde', type: 'number', min: 1 },
      { k: 'bigBlind', label: 'Grosse blinde', type: 'number', min: 2 },
      { k: 'startingChips', label: 'Tapis de départ', type: 'number', min: 20 },
      { k: 'maxSeats', label: 'Places', type: 'select', num: true, opts: [2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => [n, n + ' places']) },
      { k: 'turnTime', label: 'Temps par décision (s)', type: 'number', min: 5, max: 120 },
      { k: 'blindsEvery', label: 'Montée des blindes', type: 'select', num: true, opts: [[0, 'Jamais (cash game)'], [5, 'Toutes les 5 mains'], [10, 'Toutes les 10 mains'], [15, 'Toutes les 15 mains'], [20, 'Toutes les 20 mains']] },
      { k: 'showdownTime', label: 'Pause entre les mains (s)', type: 'number', min: 3, max: 20 },
      { k: 'dealerSpeed', label: 'Vitesse', type: 'select', opts: [['slow', 'Posée'], ['normal', 'Normale'], ['fast', 'Rapide']] },
      { k: 'allowRebuy', label: 'Recave autorisée', type: 'toggle' },
      { k: 'roast', label: 'Croupier insolent (langage grossier, 18+)', type: 'toggle' },
      { k: 'roastHard', label: 'Sans filtre : encore plus cru + commente tout (18+)', type: 'toggle' },
      { k: 'isPrivate', label: 'Table privée (cachée de la liste des tables)', type: 'toggle' }
    ]
  };
})();
