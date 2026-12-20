const socket = io();

let gameState = null;
let renderedState = null;
let selectedCard = null;
let isAnimating = false;
let animPositions = {};
let hopPlayerId = null;
let flashTileIndex = null;
let toastTimer = null;
let soundEnabled = true;
let audioCtx = null;

// Coordonnées des 24 cases autour d'une grille 7x7 (indexées à partir de 1)
function getTileGridPos(index) {
  if (index <= 6) return { row: 1, col: index + 1 };
  if (index <= 12) return { row: index - 5, col: 7 };
  if (index <= 18) return { row: 7, col: 19 - index };
  return { row: 25 - index, col: 1 };
}

// Disposition des points (pips) sur un dé 3x3
const PIP_MAP = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8]
};

// DOM
const homeScreen = document.getElementById('home-screen');
const lobbyScreen = document.getElementById('lobby-screen');
const gameScreen = document.getElementById('game-screen');

const playerNameInput = document.getElementById('player-name');
const roomCodeInput = document.getElementById('room-code-input');
const btnCreate = document.getElementById('btn-create');
const btnJoin = document.getElementById('btn-join');
const homeError = document.getElementById('home-error');

const lobbyCodeEl = document.getElementById('lobby-code');
const lobbyPlayersEl = document.getElementById('lobby-players');
const btnStartGame = document.getElementById('btn-start-game');
const lobbyWaitMsg = document.getElementById('lobby-wait-msg');
const lobbyError = document.getElementById('lobby-error');

const gameRoomCodeEl = document.getElementById('game-room-code');
const roundIndicatorEl = document.getElementById('round-indicator');
const jackpotValueEl = document.getElementById('jackpot-value');
const btnMute = document.getElementById('btn-mute');
const playersHudEl = document.getElementById('players-hud');

const boardEl = document.getElementById('board');
const boardCenterEl = boardEl.querySelector('.board-center');
const turnPillEl = document.getElementById('turn-pill');
const deckPillEl = document.getElementById('deck-pill');
const diceTrayEl = document.getElementById('dice-tray');
const diceResultEl = document.getElementById('dice-result');

const decisionPanelEl = document.getElementById('decision-panel');
const decisionTitleEl = document.getElementById('decision-title');
const decisionSubEl = document.getElementById('decision-sub');
const btnDecisionYes = document.getElementById('btn-decision-yes');
const btnDecisionNo = document.getElementById('btn-decision-no');

const pipePanelEl = document.getElementById('pipe-panel');
const pipeButtonsEl = document.getElementById('pipe-buttons');
const btnPipeCancel = document.getElementById('btn-pipe-cancel');

const btnPayBail = document.getElementById('btn-pay-bail');
const btnRoll = document.getElementById('btn-roll');
const btnEndTurn = document.getElementById('btn-end-turn');
const btnCancelCard = document.getElementById('btn-cancel-card');
const actionHintEl = document.getElementById('action-hint');

const logsContainerEl = document.getElementById('logs-container');
const chatForm = document.getElementById('chat-form');
const chatInput = document.getElementById('chat-input');
const handContainerEl = document.getElementById('hand-container');
const toastEl = document.getElementById('toast');

const gameoverModal = document.getElementById('gameover-modal');
const winnerHeadlineEl = document.getElementById('winner-headline');
const winnerReasonEl = document.getElementById('winner-reason');
const finalRankingEl = document.getElementById('final-ranking');
const btnReplay = document.getElementById('btn-replay');
const replayWaitMsg = document.getElementById('replay-wait-msg');

// Synthétiseur Web Audio API (aucun fichier externe requis)
function ensureAudio() {
  if (!soundEnabled) return null;
  if (!audioCtx) {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return null;
    audioCtx = new AudioContext();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(freq, duration = 0.1, type = 'sine', volume = 0.08, delay = 0) {
  const ctx = ensureAudio();
  if (!ctx) return;
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration);
}

function playSound(name) {
  if (!soundEnabled) return;
  switch (name) {
    case 'dice':
      playTone(300, 0.05, 'triangle', 0.07, 0);
      playTone(420, 0.05, 'triangle', 0.07, 0.08);
      playTone(350, 0.05, 'triangle', 0.07, 0.16);
      break;
    case 'step':
      playTone(480, 0.055, 'sine', 0.06, 0);
      break;
    case 'cash':
      playTone(587, 0.09, 'sine', 0.08, 0);
      playTone(880, 0.14, 'sine', 0.08, 0.08);
      break;
    case 'buy':
      playTone(523, 0.08, 'triangle', 0.09, 0);
      playTone(659, 0.08, 'triangle', 0.09, 0.08);
      playTone(784, 0.16, 'triangle', 0.09, 0.16);
      break;
    case 'jackpot':
      playTone(523, 0.1, 'triangle', 0.1, 0);
      playTone(659, 0.1, 'triangle', 0.1, 0.09);
      playTone(784, 0.1, 'triangle', 0.1, 0.18);
      playTone(1046, 0.25, 'triangle', 0.1, 0.27);
      break;
    case 'trap':
      playTone(220, 0.12, 'sawtooth', 0.06, 0);
      playTone(160, 0.18, 'sawtooth', 0.06, 0.1);
      break;
    case 'teleport':
      playTone(320, 0.12, 'sine', 0.07, 0);
      playTone(640, 0.12, 'sine', 0.07, 0.07);
      playTone(960, 0.15, 'sine', 0.07, 0.14);
      break;
    case 'shield':
      playTone(440, 0.1, 'sine', 0.07, 0);
      playTone(660, 0.15, 'sine', 0.07, 0.08);
      break;
    case 'win':
      [523, 659, 784, 659, 1046].forEach((f, idx) =>
        playTone(f, idx === 4 ? 0.35 : 0.12, 'triangle', 0.1, idx * 0.11)
      );
      break;
  }
}

// Helpers
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function showScreen(screen) {
  [homeScreen, lobbyScreen, gameScreen].forEach((s) => s.classList.remove('active'));
  screen.classList.add('active');
}

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.add('hidden'), 3000);
}

function getMe(state = renderedState) {
  if (!state) return null;
  return state.players.find((p) => p.id === state.myId) || null;
}

function isMyTurn(state = renderedState) {
  return Boolean(
    state &&
      state.status === 'playing' &&
      state.currentTurnPlayerId === state.myId
  );
}

function renderDieElement(value, rolling = false) {
  const die = document.createElement('div');
  die.className = 'die' + (rolling ? ' rolling' : '');
  const activePips = PIP_MAP[value] || [];
  for (let i = 0; i < 9; i++) {
    const cell = document.createElement('span');
    if (activePips.includes(i)) {
      cell.className = 'pip';
    }
    die.appendChild(cell);
  }
  return die;
}

function renderDiceTray(values, rolling = false) {
  diceTrayEl.innerHTML = '';
  const list = values && values.length ? values : [1, 1];
  list.forEach((v) => diceTrayEl.appendChild(renderDieElement(v, rolling)));
}

// Boutons Dé Pipé (1 à 6)
for (let val = 1; val <= 6; val++) {
  const b = document.createElement('button');
  b.className = 'pipe-btn';
  b.textContent = String(val);
  b.addEventListener('click', () => {
    if (!selectedCard || selectedCard.type !== 'pipe') return;
    socket.emit('play_card', { cardId: selectedCard.id, chosenValue: val });
    selectedCard = null;
    renderGame();
  });
  pipeButtonsEl.appendChild(b);
}

// Actions UI
btnMute.addEventListener('click', () => {
  soundEnabled = !soundEnabled;
  btnMute.textContent = soundEnabled ? '🔊' : '🔇';
});

btnCreate.addEventListener('click', () => {
  ensureAudio();
  homeError.classList.add('hidden');
  socket.emit('create_room', { name: playerNameInput.value });
});

btnJoin.addEventListener('click', () => {
  ensureAudio();
  homeError.classList.add('hidden');
  socket.emit('join_room', {
    name: playerNameInput.value,
    code: roomCodeInput.value
  });
});

btnStartGame.addEventListener('click', () => {
  ensureAudio();
  lobbyError.classList.add('hidden');
  socket.emit('start_game');
});

btnReplay.addEventListener('click', () => socket.emit('restart_game'));
btnRoll.addEventListener('click', () => {
  if (isAnimating) return;
  ensureAudio();
  selectedCard = null;
  socket.emit('roll_dice');
});
btnPayBail.addEventListener('click', () => {
  if (isAnimating) return;
  socket.emit('pay_bail');
});
btnEndTurn.addEventListener('click', () => {
  if (isAnimating) return;
  selectedCard = null;
  socket.emit('end_turn');
});
btnDecisionYes.addEventListener('click', () => socket.emit('resolve_prompt', { accept: true }));
btnDecisionNo.addEventListener('click', () => socket.emit('resolve_prompt', { accept: false }));
btnCancelCard.addEventListener('click', () => {
  selectedCard = null;
  renderGame();
});
btnPipeCancel.addEventListener('click', () => {
  selectedCard = null;
  renderGame();
});

chatForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const text = chatInput.value.trim();
  if (!text) return;
  socket.emit('chat_message', { text });
  chatInput.value = '';
});

function handleCardClick(card) {
  if (isAnimating || !isMyTurn(renderedState) || renderedState.pendingAction) return;
  const me = getMe(renderedState);
  if (!me) return;

  if (card.timing === 'roll' && renderedState.turnPhase !== 'roll') {
    showToast('À jouer avant de lancer les dés !');
    return;
  }
  if (card.timing === 'roll' && me.jailed) {
    showToast('Impossible en Prison.');
    return;
  }

  if (card.target === 'none') {
    selectedCard = null;
    socket.emit('play_card', { cardId: card.id });
    return;
  }

  if (selectedCard && selectedCard.id === card.id) {
    selectedCard = null;
    renderGame();
    return;
  }

  selectedCard = card;
  renderGame();
}

function handleTargetOpponent(opponentId) {
  if (!selectedCard || selectedCard.target !== 'opponent') return;
  socket.emit('play_card', {
    cardId: selectedCard.id,
    targetPlayerId: opponentId
  });
  selectedCard = null;
}

// Rendu
function renderLobby(state) {
  showScreen(lobbyScreen);
  lobbyCodeEl.textContent = state.code;
  lobbyPlayersEl.innerHTML = '';

  state.players.forEach((p) => {
    const li = document.createElement('li');
    li.style.borderLeftColor = p.color;

    const nameSpan = document.createElement('span');
    nameSpan.textContent = p.name + (p.id === state.myId ? ' (Vous)' : '');

    const roleSpan = document.createElement('span');
    roleSpan.className = 'muted';
    roleSpan.textContent = p.id === state.hostId ? '👑 Hôte' : 'Prêt';

    li.appendChild(nameSpan);
    li.appendChild(roleSpan);
    lobbyPlayersEl.appendChild(li);
  });

  const amHost = state.hostId === state.myId;
  if (amHost) {
    btnStartGame.classList.remove('hidden');
    btnStartGame.disabled = state.players.length < 2;
    lobbyWaitMsg.textContent =
      state.players.length < 2
        ? 'En attente d’au moins un autre joueur...'
        : 'Vous pouvez lancer la partie !';
  } else {
    btnStartGame.classList.add('hidden');
    lobbyWaitMsg.textContent = 'En attente que l’hôte lance la partie...';
  }
}

function renderLogs(state) {
  logsContainerEl.innerHTML = '';
  state.logs.forEach((entry) => {
    const div = document.createElement('div');
    div.className = `log-entry ${entry.type}`;

    const time = document.createElement('span');
    time.className = 'log-time';
    time.textContent = entry.time;

    const msg = document.createElement('span');
    msg.textContent = entry.message;

    div.appendChild(time);
    div.appendChild(msg);
    logsContainerEl.appendChild(div);
  });
  logsContainerEl.scrollTop = logsContainerEl.scrollHeight;
}

function renderBoard(state) {
  // Retire les anciennes cases périphériques en gardant .board-center
  Array.from(boardEl.querySelectorAll('.tile')).forEach((el) => el.remove());

  state.board.forEach((tile) => {
    const el = document.createElement('div');
    el.className = `tile type-${tile.type}`;
    const pos = getTileGridPos(tile.index);
    el.style.gridRow = pos.row;
    el.style.gridColumn = pos.col;

    if (tile.ownerColor) {
      el.classList.add('owned');
      el.style.borderColor = tile.ownerColor;
    }
    if (flashTileIndex === tile.index) {
      el.classList.add('flash-land');
    }

    if (tile.type === 'property') {
      const band = document.createElement('div');
      band.className = 'tile-band';
      band.style.backgroundColor = tile.groupColor;
      band.textContent = tile.level > 0 ? '★'.repeat(tile.level) : '';
      el.appendChild(band);

      const name = document.createElement('div');
      name.className = 'tile-name';
      name.textContent = tile.name;
      el.appendChild(name);

      const meta = document.createElement('div');
      meta.className = 'tile-meta';
      if (tile.ownerId) {
        meta.textContent = `Loy. ${tile.currentRent}${tile.monopoly ? '×' : ''}`;
      } else {
        meta.textContent = `${tile.price}🪙`;
      }
      el.appendChild(meta);
    } else {
      const icon = document.createElement('div');
      icon.className = 'tile-icon';
      icon.textContent = tile.icon || '';
      el.appendChild(icon);

      const name = document.createElement('div');
      name.className = 'tile-name';
      name.textContent = tile.name;
      el.appendChild(name);

      if (tile.type === 'jackpot') {
        const meta = document.createElement('div');
        meta.className = 'tile-meta';
        meta.textContent = `${state.jackpot}🪙`;
        el.appendChild(meta);
      } else if (tile.type === 'prestige_shop') {
        const meta = document.createElement('div');
        meta.className = 'tile-meta';
        meta.textContent = `${state.prestigePrice}🪙`;
        el.appendChild(meta);
      } else if (tile.type === 'tax') {
        const meta = document.createElement('div');
        meta.className = 'tile-meta';
        meta.textContent = `-100🪙`;
        el.appendChild(meta);
      } else if (tile.type === 'trap') {
        const meta = document.createElement('div');
        meta.className = 'tile-meta';
        meta.textContent = `-2c/-50🪙`;
        el.appendChild(meta);
      }
    }

    // Pions présents sur cette case (utilise animPositions pendant le déplacement)
    const occupants = state.players.filter((p) => {
      const shownPos = isAnimating && p.id in animPositions ? animPositions[p.id] : p.position;
      return shownPos === tile.index;
    });

    if (occupants.length > 0) {
      const pawnsLayer = document.createElement('div');
      pawnsLayer.className = 'pawns-layer';
      occupants.forEach((p) => {
        const pawn = document.createElement('div');
        pawn.className = 'pawn';
        if (p.id === state.myId) pawn.classList.add('is-me');
        if (isAnimating && p.id === hopPlayerId) pawn.classList.add('hop');
        pawn.style.backgroundColor = p.color;
        pawn.textContent = p.name.slice(0, 2).toUpperCase();
        pawn.title = `${p.name} — ${p.points} PP, ${p.cash}🪙`;
        pawnsLayer.appendChild(pawn);
      });
      el.appendChild(pawnsLayer);
    }

    boardEl.insertBefore(el, boardCenterEl);
  });
}

function renderGame() {
  const state = renderedState;
  if (!state) return;

  showScreen(gameScreen);
  const me = getMe(state);
  const myTurn = isMyTurn(state);
  const activePlayer = state.players.find((p) => p.id === state.currentTurnPlayerId);

  if (!myTurn) {
    selectedCard = null;
  } else if (selectedCard && !state.myHand.some((c) => c.id === selectedCard.id)) {
    selectedCard = null;
  }

  gameRoomCodeEl.textContent = state.code;
  roundIndicatorEl.textContent = `${state.round} / ${state.maxRounds}`;
  jackpotValueEl.textContent = `${state.jackpot}🪙`;
  deckPillEl.textContent = `Deck : ${state.deckCount}`;

  // HUD joueurs
  playersHudEl.innerHTML = '';
  const targetingOpponent = Boolean(myTurn && selectedCard && selectedCard.target === 'opponent');

  state.players.forEach((p) => {
    const card = document.createElement('div');
    card.className = 'hud-player';
    if (p.id === state.currentTurnPlayerId) card.classList.add('active-turn');

    if (targetingOpponent && p.id !== state.myId) {
      card.classList.add('targetable');
      card.addEventListener('click', () => handleTargetOpponent(p.id));
    }

    const header = document.createElement('div');
    header.className = 'hud-player-header';

    const dot = document.createElement('span');
    dot.className = 'color-dot';
    dot.style.backgroundColor = p.color;

    const statusIcons = `${p.shield ? ' 🛡️' : ''}${p.jailed ? ' ⛓️' : ''}`;
    const name = document.createElement('span');
    name.textContent = `${p.name}${p.id === state.myId ? ' (Vous)' : ''}${statusIcons}`;

    header.appendChild(dot);
    header.appendChild(name);

    const stats = document.createElement('div');
    stats.className = 'hud-stats';
    stats.textContent = `👑 ${p.points}/${state.winPoints} • 🪙 ${p.cash} • 🔁 ${p.laps}`;

    card.appendChild(header);
    card.appendChild(stats);
    playersHudEl.appendChild(card);
  });

  // Plateau
  renderBoard(state);

  // Arène centrale
  turnPillEl.classList.toggle('my-turn', myTurn);
  turnPillEl.textContent = myTurn
    ? `À toi de jouer !`
    : activePlayer
      ? `Tour de ${activePlayer.name}`
      : 'Partie terminée';

  if (!isAnimating) {
    renderDiceTray(state.lastDice || [1, 1], false);
    if (state.lastDice && state.lastDice.length) {
      const total = state.lastDice.reduce((a, b) => a + b, 0);
      diceResultEl.textContent = `Dernier lancer : ${state.lastDice.join(' + ')} = ${total}`;
    } else {
      diceResultEl.textContent = 'Prêt à lancer !';
    }
  }

  // Panneaux de décision
  const pending = !isAnimating && myTurn ? state.pendingAction : null;
  decisionPanelEl.classList.toggle('hidden', !pending);
  if (pending) {
    if (pending.type === 'buy_property') {
      decisionTitleEl.textContent = `Acheter ${pending.tileName} ?`;
      decisionSubEl.textContent = `Coût : ${pending.cost}🪙 • Gain : +${pending.ppGain} PP`;
      btnDecisionYes.textContent = `Acheter (${pending.cost}🪙)`;
    } else if (pending.type === 'upgrade_property') {
      decisionTitleEl.textContent = `Améliorer ${pending.tileName} (niv. ${pending.newLevel}) ?`;
      decisionSubEl.textContent = `Coût : ${pending.cost}🪙 • Gain : +${pending.ppGain} PP`;
      btnDecisionYes.textContent = `Améliorer (${pending.cost}🪙)`;
    } else if (pending.type === 'buy_prestige') {
      decisionTitleEl.textContent = `👑 Acheter la Couronne ?`;
      decisionSubEl.textContent = `+${pending.ppGain} Points de Prestige pour ${pending.cost}🪙`;
      btnDecisionYes.textContent = `+${pending.ppGain} PP (${pending.cost}🪙)`;
    }
  }

  const showPipe = Boolean(!isAnimating && myTurn && selectedCard && selectedCard.type === 'pipe');
  pipePanelEl.classList.toggle('hidden', !showPipe);

  // Boutons centraux
  const canRoll = !isAnimating && myTurn && state.turnPhase === 'roll' && !pending && !showPipe;
  const canEnd = !isAnimating && myTurn && state.turnPhase === 'after_roll' && !pending;
  const showBail = Boolean(canRoll && me && me.jailed);

  btnRoll.classList.toggle('hidden', Boolean(pending || showPipe || canEnd));
  btnRoll.disabled = !canRoll;
  if (me && me.jailed) {
    btnRoll.textContent = me.jailTurns >= 1 ? '🎲 Sortir & lancer' : '🎲 Tenter un double';
  } else if (me && me.tripleDiceActive) {
    btnRoll.textContent = '🚀 Lancer 3 dés !';
  } else {
    btnRoll.textContent = '🎲 Lancer les dés';
  }

  btnPayBail.classList.toggle('hidden', !showBail);
  btnPayBail.disabled = !(me && me.cash >= state.jailBail);

  btnEndTurn.classList.toggle('hidden', !canEnd);
  btnCancelCard.classList.toggle('hidden', !targetingOpponent);

  if (targetingOpponent) {
    actionHintEl.textContent = `Clique sur un adversaire en haut pour jouer ${selectedCard.name}.`;
  } else if (isAnimating) {
    actionHintEl.textContent = 'Déplacement en cours...';
  } else if (myTurn && state.turnPhase === 'roll' && me && me.tripleDiceActive) {
    actionHintEl.textContent = 'Sprint 3 Dés actif !';
  } else if (myTurn && state.turnPhase === 'roll' && me && me.doubleBonusUsed) {
    actionHintEl.textContent = 'Bonus Double : tu peux relancer une fois !';
  } else if (myTurn && state.turnPhase === 'after_roll') {
    actionHintEl.textContent = 'Joue une carte ou termine ton tour.';
  } else if (!myTurn && state.waitingForDecision && activePlayer) {
    actionHintEl.textContent = `${activePlayer.name} fait un choix...`;
  } else {
    actionHintEl.textContent = '';
  }

  // Main de cartes
  handContainerEl.innerHTML = '';
  if (state.myHand.length === 0) {
    const empty = document.createElement('span');
    empty.className = 'empty-hand';
    empty.textContent = 'Aucune carte (passe par le Départ ou une case Carte pour piocher)';
    handContainerEl.appendChild(empty);
  } else {
    state.myHand.forEach((card) => {
      const playable =
        !isAnimating &&
        myTurn &&
        !state.pendingAction &&
        (card.timing === 'any' || (state.turnPhase === 'roll' && !(me && me.jailed)));

      const cardEl = document.createElement('div');
      cardEl.className = 'card';
      if (!playable) cardEl.classList.add('disabled');
      if (selectedCard && selectedCard.id === card.id) cardEl.classList.add('selected');

      const top = document.createElement('div');
      top.className = 'card-top';

      const title = document.createElement('span');
      title.className = 'card-title';
      title.textContent = `${card.icon} ${card.name}`;

      const tag = document.createElement('span');
      tag.className = 'card-tag';
      tag.textContent = card.timing === 'roll' ? 'Avant dé' : 'Tour';

      const desc = document.createElement('p');
      desc.className = 'card-desc';
      desc.textContent = card.description;

      top.appendChild(title);
      top.appendChild(tag);
      cardEl.appendChild(top);
      cardEl.appendChild(desc);

      cardEl.addEventListener('click', () => handleCardClick(card));
      handContainerEl.appendChild(cardEl);
    });
  }

  renderLogs(gameState || state);

  // Fin de partie
  if (state.status === 'finished' && state.winner && !isAnimating) {
    gameoverModal.classList.remove('hidden');
    winnerHeadlineEl.textContent = `${state.winner.name} gagne la partie !`;
    winnerReasonEl.textContent = state.winner.reason;

    const ranking = [...state.players].sort(
      (a, b) =>
        b.points - a.points ||
        b.cash - a.cash ||
        b.propertyValue - a.propertyValue
    );
    finalRankingEl.innerHTML = '';
    ranking.forEach((p, idx) => {
      const li = document.createElement('li');
      const left = document.createElement('span');
      left.textContent = `#${idx + 1} ${p.name}`;
      const right = document.createElement('span');
      right.textContent = `👑 ${p.points} PP • 🪙 ${p.cash} • 🔁 ${p.laps}`;
      li.appendChild(left);
      li.appendChild(right);
      finalRankingEl.appendChild(li);
    });

    const amHost = state.hostId === state.myId;
    btnReplay.classList.toggle('hidden', !amHost);
    replayWaitMsg.classList.toggle('hidden', amHost);
  } else {
    gameoverModal.classList.add('hidden');
  }
}

// Animation des dés + déplacement pas-à-pas
async function playDiceAnimation(evt) {
  if (!renderedState) return;
  isAnimating = true;
  hopPlayerId = evt.playerId;

  // Snapshot des positions actuelles avant de sauter
  animPositions = {};
  renderedState.players.forEach((p) => {
    animPositions[p.id] = p.position;
  });

  renderGame();

  // Animation de roulement des dés
  if (!evt.isPipe) {
    playSound('dice');
    diceResultEl.textContent = 'Les dés roulent...';
    for (let tick = 0; tick < 6; tick++) {
      const fake = evt.dice.map(() => Math.floor(Math.random() * 6) + 1);
      renderDiceTray(fake, true);
      await sleep(95);
    }
  }

  renderDiceTray(evt.dice, false);
  diceResultEl.textContent = evt.isPipe
    ? `🎯 Dé Pipé : +${evt.total}`
    : `${evt.dice.join(' + ')} = ${evt.total}${evt.isDouble ? '  (DOUBLE !)' : ''}`;

  // Sauts case par case
  if (evt.path && evt.path.length > 0) {
    await sleep(180);
    for (const tileIdx of evt.path) {
      animPositions[evt.playerId] = tileIdx;
      playSound('step');
      renderBoard(renderedState);
      await sleep(180);
    }
    flashTileIndex = evt.path[evt.path.length - 1];
    renderBoard(renderedState);
    await sleep(220);
  }

  // Effet Téléporteur
  if (evt.teleportTo !== null && evt.teleportTo !== undefined) {
    playSound('teleport');
    await sleep(260);
    animPositions[evt.playerId] = evt.teleportTo;
    flashTileIndex = evt.teleportTo;
    renderBoard(renderedState);
    await sleep(280);
  }

  // Effet Recul de Piège
  if (evt.trapBackPath && evt.trapBackPath.length > 0) {
    playSound('trap');
    await sleep(240);
    for (const tileIdx of evt.trapBackPath) {
      animPositions[evt.playerId] = tileIdx;
      renderBoard(renderedState);
      await sleep(190);
    }
    flashTileIndex = evt.trapBackPath[evt.trapBackPath.length - 1];
    renderBoard(renderedState);
    await sleep(220);
  } else if (evt.sound) {
    playSound(evt.sound);
  }

  // Synchro finale avec l'état autoritaire
  isAnimating = false;
  hopPlayerId = null;
  flashTileIndex = null;
  animPositions = {};
  renderedState = gameState;
  renderGame();
}

// Événements Socket.io
socket.on('state_update', (state) => {
  gameState = state;
  if (state.status === 'lobby') {
    isAnimating = false;
    renderedState = state;
    renderLobby(state);
    return;
  }

  if (isAnimating) {
    // Met à jour le chat/journal tout de suite sans casser l'animation en cours
    renderLogs(state);
    return;
  }

  renderedState = state;
  renderGame();
});

socket.on('dice_event', (evt) => {
  if (!isAnimating) {
    playDiceAnimation(evt);
  }
});

socket.on('fx_event', ({ sound }) => {
  playSound(sound);
});

socket.on('error_msg', (msg) => {
  if (homeScreen.classList.contains('active')) {
    homeError.textContent = msg;
    homeError.classList.remove('hidden');
  } else if (lobbyScreen.classList.contains('active')) {
    lobbyError.textContent = msg;
    lobbyError.classList.remove('hidden');
  } else {
    showToast(msg);
  }
});