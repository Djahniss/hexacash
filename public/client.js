const socket = io();

let gameState = null;
let selectedCard = null;
let toastTimer = null;

// Éléments DOM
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
const deckCountEl = document.getElementById('deck-count');
const playersHudEl = document.getElementById('players-hud');
const actionBannerEl = document.getElementById('action-banner');
const actionTextEl = document.getElementById('action-text');
const btnCancelAction = document.getElementById('btn-cancel-action');
const boardEl = document.getElementById('board');
const handContainerEl = document.getElementById('hand-container');
const btnEndTurn = document.getElementById('btn-end-turn');
const logsContainerEl = document.getElementById('logs-container');
const chatForm = document.getElementById('chat-form');
const chatInput = document.getElementById('chat-input');
const toastEl = document.getElementById('toast');

const gameoverModal = document.getElementById('gameover-modal');
const winnerHeadlineEl = document.getElementById('winner-headline');
const winnerReasonEl = document.getElementById('winner-reason');
const finalRankingEl = document.getElementById('final-ranking');
const btnReplay = document.getElementById('btn-replay');
const replayWaitMsg = document.getElementById('replay-wait-msg');

// Helpers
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

function getMe() {
  if (!gameState) return null;
  return gameState.players.find((p) => p.id === gameState.myId) || null;
}

function isMyTurn() {
  return Boolean(
    gameState &&
      gameState.status === 'playing' &&
      gameState.currentTurnPlayerId === gameState.myId
  );
}

function getTileIcon(type) {
  switch (type) {
    case 'start':
      return '🚩';
    case 'mine':
      return '💎';
    case 'sanctuary':
      return '⛩️';
    case 'teleporter':
      return '🌀';
    default:
      return '';
  }
}

function getPlayerAt(row, col) {
  return gameState.players.find((p) => p.row === row && p.col === col) || null;
}

function getWallAt(row, col) {
  return gameState.walls.find((w) => w.row === row && w.col === col) || null;
}

function isOpponentTargetable(opponent) {
  if (!selectedCard || !isMyTurn()) return false;
  const me = getMe();
  if (!me || opponent.id === me.id) return false;

  if (selectedCard.target === 'any_opponent') return true;
  if (selectedCard.target === 'adjacent_player') {
    const dist = Math.abs(me.row - opponent.row) + Math.abs(me.col - opponent.col);
    return dist === 1;
  }
  return false;
}

// Actions UI
btnCreate.addEventListener('click', () => {
  homeError.classList.add('hidden');
  socket.emit('create_room', { name: playerNameInput.value });
});

btnJoin.addEventListener('click', () => {
  homeError.classList.add('hidden');
  socket.emit('join_room', {
    name: playerNameInput.value,
    code: roomCodeInput.value
  });
});

btnStartGame.addEventListener('click', () => {
  lobbyError.classList.add('hidden');
  socket.emit('start_game');
});

btnReplay.addEventListener('click', () => {
  socket.emit('restart_game');
});

btnCancelAction.addEventListener('click', () => {
  selectedCard = null;
  renderGame();
});

btnEndTurn.addEventListener('click', () => {
  selectedCard = null;
  socket.emit('end_turn');
});

chatForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const text = chatInput.value.trim();
  if (!text) return;
  socket.emit('chat_message', { text });
  chatInput.value = '';
});

function handleCardClick(card) {
  if (!isMyTurn()) return;
  const me = getMe();
  if (!me || me.crystals < card.cost) {
    showToast('Pas assez de cristaux !');
    return;
  }

  // Cartes à effet immédiat
  if (card.target === 'none') {
    selectedCard = null;
    socket.emit('play_card', { cardId: card.id });
    return;
  }

  // Désélection si on reclique dessus
  if (selectedCard && selectedCard.id === card.id) {
    selectedCard = null;
    renderGame();
    return;
  }

  // Vérification rapide pour Poussée
  if (card.target === 'adjacent_player') {
    const hasAdjacent = gameState.players.some(
      (p) => p.id !== me.id && Math.abs(p.row - me.row) + Math.abs(p.col - me.col) === 1
    );
    if (!hasAdjacent) {
      showToast('Aucun adversaire adjacent à repousser.');
      return;
    }
  }

  selectedCard = card;
  renderGame();
}

function handleTargetPlayer(playerId) {
  if (!selectedCard) return;
  socket.emit('play_card', {
    cardId: selectedCard.id,
    targetPlayerId: playerId
  });
  selectedCard = null;
}

function handleTileClick(row, col) {
  if (!isMyTurn()) return;
  const me = getMe();
  if (!me) return;

  // Mode ciblage de carte
  if (selectedCard) {
    if (selectedCard.target === 'empty_tile') {
      if (!getPlayerAt(row, col) && !getWallAt(row, col)) {
        socket.emit('play_card', { cardId: selectedCard.id, row, col });
        selectedCard = null;
      }
      return;
    }

    if (selectedCard.target === 'adjacent_player' || selectedCard.target === 'any_opponent') {
      const occupant = getPlayerAt(row, col);
      if (occupant && isOpponentTargetable(occupant)) {
        handleTargetPlayer(occupant.id);
      }
      return;
    }
  }

  // Mode déplacement (Sprint actif)
  if (me.movesLeft > 0) {
    const dist = Math.abs(me.row - row) + Math.abs(me.col - col);
    if (dist === 1 && !getPlayerAt(row, col) && !getWallAt(row, col)) {
      socket.emit('move_step', { row, col });
    }
  }
}

// Rendu
function renderLobby() {
  showScreen(lobbyScreen);
  lobbyCodeEl.textContent = gameState.code;
  lobbyPlayersEl.innerHTML = '';

  gameState.players.forEach((p) => {
    const li = document.createElement('li');
    li.style.borderLeftColor = p.color;

    const nameSpan = document.createElement('span');
    nameSpan.textContent = p.name + (p.id === gameState.myId ? ' (Vous)' : '');

    const roleSpan = document.createElement('span');
    roleSpan.className = 'muted';
    roleSpan.textContent = p.id === gameState.hostId ? '👑 Hôte' : 'Prêt';

    li.appendChild(nameSpan);
    li.appendChild(roleSpan);
    lobbyPlayersEl.appendChild(li);
  });

  const amHost = gameState.hostId === gameState.myId;
  if (amHost) {
    btnStartGame.classList.remove('hidden');
    btnStartGame.disabled = gameState.players.length < 2;
    lobbyWaitMsg.textContent =
      gameState.players.length < 2
        ? 'En attente d’au moins un autre joueur...'
        : 'Vous pouvez lancer la partie !';
  } else {
    btnStartGame.classList.add('hidden');
    lobbyWaitMsg.textContent = 'En attente que l’hôte lance la partie...';
  }
}

function renderGame() {
  showScreen(gameScreen);
  const me = getMe();
  const myTurn = isMyTurn();

  if (!myTurn) {
    selectedCard = null;
  } else if (selectedCard && !gameState.myHand.some((c) => c.id === selectedCard.id)) {
    selectedCard = null;
  }

  // En-tête
  gameRoomCodeEl.textContent = gameState.code;
  roundIndicatorEl.textContent = `${gameState.round} / ${gameState.maxRounds}`;
  deckCountEl.textContent = gameState.deckCount;

  // HUD Joueurs
  playersHudEl.innerHTML = '';
  gameState.players.forEach((p) => {
    const card = document.createElement('div');
    card.className = 'hud-player';
    if (p.id === gameState.currentTurnPlayerId) card.classList.add('active-turn');

    const targetable = isOpponentTargetable(p);
    if (targetable) {
      card.classList.add('targetable');
      card.addEventListener('click', () => handleTargetPlayer(p.id));
    }

    const header = document.createElement('div');
    header.className = 'hud-player-header';

    const dot = document.createElement('span');
    dot.className = 'color-dot';
    dot.style.backgroundColor = p.color;

    const name = document.createElement('span');
    name.textContent = p.name + (p.id === gameState.myId ? ' (Vous)' : '');

    header.appendChild(dot);
    header.appendChild(name);

    const stats = document.createElement('div');
    stats.className = 'hud-stats';
    stats.textContent = `🏆 ${p.points}/${gameState.winPoints}  •  💎 ${p.crystals}  •  🃏 ${p.handCount}`;

    card.appendChild(header);
    card.appendChild(stats);
    playersHudEl.appendChild(card);
  });

  // Bandeau d'instruction
  actionBannerEl.classList.toggle('my-turn', myTurn);
  btnCancelAction.classList.toggle('hidden', !selectedCard);

  const activePlayer = gameState.players.find((p) => p.id === gameState.currentTurnPlayerId);
  if (!myTurn) {
    actionTextEl.textContent = activePlayer
      ? `Tour de ${activePlayer.name}...`
      : 'Partie terminée.';
  } else if (selectedCard) {
    const prompts = {
      empty_tile: `Mur sélectionné : cliquez sur une case vide à bloquer.`,
      adjacent_player: `Poussée sélectionnée : cliquez sur un adversaire adjacent.`,
      any_opponent: `${selectedCard.name} sélectionné : cliquez sur un adversaire (plateau ou bandeau).`
    };
    actionTextEl.textContent = prompts[selectedCard.target] || 'Choisissez une cible.';
  } else if (me && me.movesLeft > 0) {
    actionTextEl.textContent = `⚡ Déplacements restants : ${me.movesLeft} — Cliquez sur une case verte adjacente.`;
  } else {
    actionTextEl.textContent = 'C’est votre tour ! Jouez des cartes ou terminez votre tour.';
  }

  // Plateau 5x5
  boardEl.innerHTML = '';
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 5; c++) {
      const tileType = gameState.board[r][c];
      const wall = getWallAt(r, c);
      const occupant = getPlayerAt(r, c);

      const tileEl = document.createElement('div');
      tileEl.className = `tile type-${tileType}`;
      if (wall) tileEl.classList.add('has-wall');

      // Surbrillance ciblage / déplacement
      if (myTurn && selectedCard) {
        if (selectedCard.target === 'empty_tile' && !wall && !occupant) {
          tileEl.classList.add('highlight-target');
        } else if (occupant && isOpponentTargetable(occupant)) {
          tileEl.classList.add('highlight-target');
        }
      } else if (myTurn && me && me.movesLeft > 0 && !wall && !occupant) {
        const dist = Math.abs(me.row - r) + Math.abs(me.col - c);
        if (dist === 1) {
          tileEl.classList.add('highlight-move');
        }
      }

      tileEl.addEventListener('click', () => handleTileClick(r, c));

      const icon = getTileIcon(tileType);
      if (icon && !wall) {
        const iconEl = document.createElement('span');
        iconEl.className = 'tile-icon';
        iconEl.textContent = icon;
        tileEl.appendChild(iconEl);
      }

      if (wall) {
        const wallEl = document.createElement('div');
        wallEl.className = 'wall-badge';
        wallEl.textContent = `🧊 ${wall.roundsLeft}t`;
        tileEl.appendChild(wallEl);
      }

      if (occupant) {
        const pawnEl = document.createElement('div');
        pawnEl.className = 'pawn';
        if (occupant.id === gameState.myId) pawnEl.classList.add('is-me');
        pawnEl.style.backgroundColor = occupant.color;
        pawnEl.textContent = occupant.name.slice(0, 2).toUpperCase();
        pawnEl.title = `${occupant.name} (${occupant.points} PP, ${occupant.crystals} Cristaux)`;
        tileEl.appendChild(pawnEl);
      }

      boardEl.appendChild(tileEl);
    }
  }

  // Main de cartes
  handContainerEl.innerHTML = '';
  gameState.myHand.forEach((card) => {
    const canPlay = myTurn && me && me.crystals >= card.cost;
    const cardEl = document.createElement('div');
    cardEl.className = 'card';
    if (!canPlay) cardEl.classList.add('disabled');
    if (selectedCard && selectedCard.id === card.id) cardEl.classList.add('selected');

    const top = document.createElement('div');
    top.className = 'card-top';

    const title = document.createElement('span');
    title.className = 'card-title';
    title.textContent = card.name;

    const cost = document.createElement('span');
    cost.className = 'card-cost';
    cost.textContent = `💎 ${card.cost}`;

    const desc = document.createElement('p');
    desc.className = 'card-desc';
    desc.textContent = card.description;

    top.appendChild(title);
    top.appendChild(cost);
    cardEl.appendChild(top);
    cardEl.appendChild(desc);

    cardEl.addEventListener('click', () => handleCardClick(card));
    handContainerEl.appendChild(cardEl);
  });

  btnEndTurn.disabled = !myTurn;

  // Journal & Chat
  logsContainerEl.innerHTML = '';
  gameState.logs.forEach((entry) => {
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

  // Modale fin de partie
  if (gameState.status === 'finished' && gameState.winner) {
    gameoverModal.classList.remove('hidden');
    winnerHeadlineEl.textContent = `${gameState.winner.name} gagne la partie !`;
    winnerReasonEl.textContent = gameState.winner.reason;

    const ranking = [...gameState.players].sort(
      (a, b) => b.points - a.points || b.crystals - a.crystals
    );
    finalRankingEl.innerHTML = '';
    ranking.forEach((p, idx) => {
      const li = document.createElement('li');
      const left = document.createElement('span');
      left.textContent = `#${idx + 1} ${p.name}`;
      const right = document.createElement('span');
      right.textContent = `🏆 ${p.points} PP • 💎 ${p.crystals}`;
      li.appendChild(left);
      li.appendChild(right);
      finalRankingEl.appendChild(li);
    });

    const amHost = gameState.hostId === gameState.myId;
    btnReplay.classList.toggle('hidden', !amHost);
    replayWaitMsg.classList.toggle('hidden', amHost);
  } else {
    gameoverModal.classList.add('hidden');
  }
}

// Événements Socket.io
socket.on('state_update', (state) => {
  gameState = state;
  if (state.status === 'lobby') {
    renderLobby();
  } else {
    renderGame();
  }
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