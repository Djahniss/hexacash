const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));

const PORT = process.env.PORT || 3000;
const BOARD_SIZE = 5;
const WIN_POINTS = 15;
const MAX_ROUNDS = 12;
const HAND_SIZE = 4;

const PLAYER_COLORS = ['#ef4444', '#3b82f6', '#10b981', '#f59e0b'];
const START_POSITIONS = [
  { row: 0, col: 0 },
  { row: 0, col: 4 },
  { row: 4, col: 4 },
  { row: 4, col: 0 }
];

const TELEPORTERS = [
  { row: 2, col: 0 },
  { row: 2, col: 4 }
];

// Définition des 6 cartes (deck commun de 40 cartes)
const CARD_DEFINITIONS = {
  sprint: {
    type: 'sprint',
    name: 'Sprint',
    cost: 1,
    target: 'none',
    description: '+2 déplacements orthogonaux ce tour.',
    count: 12
  },
  push: {
    type: 'push',
    name: 'Poussée',
    cost: 1,
    target: 'adjacent_player',
    description: 'Repousse un joueur adjacent de 2 cases.',
    count: 8
  },
  sabotage: {
    type: 'sabotage',
    name: 'Sabotage',
    cost: 2,
    target: 'any_opponent',
    description: 'Vole jusqu’à 2 cristaux à un adversaire.',
    count: 6
  },
  wall: {
    type: 'wall',
    name: 'Mur',
    cost: 2,
    target: 'empty_tile',
    description: 'Bloque une case vide pendant 2 tours.',
    count: 6
  },
  swap: {
    type: 'swap',
    name: 'Échange',
    cost: 3,
    target: 'any_opponent',
    description: 'Échange ta position avec un adversaire.',
    count: 4
  },
  prestige: {
    type: 'prestige',
    name: 'Prestige',
    cost: 4,
    target: 'none',
    description: 'Gagne immédiatement +3 Points de Prestige.',
    count: 4
  }
};

const rooms = new Map();

function generateRoomCode() {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let code = '';
  do {
    code = '';
    for (let i = 0; i < 4; i++) {
      code += letters[Math.floor(Math.random() * letters.length)];
    }
  } while (rooms.has(code));
  return code;
}

function createBoard() {
  const board = Array.from({ length: BOARD_SIZE }, () =>
    Array.from({ length: BOARD_SIZE }, () => 'neutral')
  );

  // 4 cases de départ (coins)
  for (const pos of START_POSITIONS) {
    board[pos.row][pos.col] = 'start';
  }

  // 4 Mines de Cristaux (+2 cristaux au début du tour)
  board[1][1] = 'mine';
  board[1][3] = 'mine';
  board[3][1] = 'mine';
  board[3][3] = 'mine';

  // 2 Sanctuaires (+2 PP à la fin du tour)
  board[0][2] = 'sanctuary';
  board[4][2] = 'sanctuary';

  // 2 Téléporteurs
  board[2][0] = 'teleporter';
  board[2][4] = 'teleporter';

  return board;
}

function shuffle(array) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}

function createDeck() {
  const deck = [];
  let uid = 1;
  for (const def of Object.values(CARD_DEFINITIONS)) {
    for (let i = 0; i < def.count; i++) {
      deck.push({
        id: `c_${uid++}_${Math.random().toString(36).slice(2, 6)}`,
        type: def.type,
        name: def.name,
        cost: def.cost,
        target: def.target,
        description: def.description
      });
    }
  }
  return shuffle(deck);
}

function drawUpTo(room, player, limit = HAND_SIZE) {
  while (player.hand.length < limit) {
    if (room.deck.length === 0) {
      if (room.discard.length === 0) break;
      room.deck = shuffle(room.discard.splice(0));
      addLog(room, 'La défausse a été mélangée pour former un nouveau deck.');
    }
    player.hand.push(room.deck.pop());
  }
}

function addLog(room, message, type = 'system') {
  room.logs.push({
    id: Date.now() + Math.random(),
    type,
    message,
    time: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
  });
  if (room.logs.length > 60) {
    room.logs.shift();
  }
}

function isInBounds(row, col) {
  return row >= 0 && row < BOARD_SIZE && col >= 0 && col < BOARD_SIZE;
}

function getWallAt(room, row, col) {
  return room.walls.find((w) => w.row === row && w.col === col);
}

function getPlayerAt(room, row, col) {
  return room.players.find((p) => p.row === row && p.col === col);
}

function isTileBlocked(room, row, col) {
  if (!isInBounds(row, col)) return true;
  if (getWallAt(room, row, col)) return true;
  if (getPlayerAt(room, row, col)) return true;
  return false;
}

function checkTeleporter(room, player) {
  if (room.board[player.row][player.col] !== 'teleporter') return;
  const other = TELEPORTERS.find((t) => t.row !== player.row || t.col !== player.col);
  if (!other) return;

  if (!isTileBlocked(room, other.row, other.col)) {
    player.row = other.row;
    player.col = other.col;
    addLog(room, `🌀 ${player.name} emprunte le téléporteur vers (${other.row + 1}, ${other.col + 1}) !`);
  } else {
    addLog(room, `🌀 Le téléporteur de sortie est bloqué, ${player.name} reste sur place.`);
  }
}

function initMatch(room) {
  room.status = 'playing';
  room.board = createBoard();
  room.deck = createDeck();
  room.discard = [];
  room.walls = [];
  room.round = 1;
  room.currentTurnIndex = 0;
  room.winner = null;
  room.logs = [];

  room.players.forEach((player, index) => {
    const start = START_POSITIONS[index];
    player.color = PLAYER_COLORS[index];
    player.row = start.row;
    player.col = start.col;
    player.crystals = 3;
    player.points = 0;
    player.movesLeft = 0;
    player.hand = [];
    player.hasTakenFirstTurn = index === 0;
    drawUpTo(room, player, HAND_SIZE);
  });

  addLog(room, `🎮 La partie commence ! Objectif : ${WIN_POINTS} Points de Prestige (ou meilleur score au tour ${MAX_ROUNDS}).`);
  addLog(room, `👉 C'est au tour de ${room.players[0].name}.`);
}

function finishGame(room, winner, reason) {
  room.status = 'finished';
  room.winner = {
    id: winner.id,
    name: winner.name,
    points: winner.points,
    crystals: winner.crystals,
    color: winner.color,
    reason
  };
  addLog(room, `🏆 ${winner.name} remporte la partie ! (${reason})`);
}

function checkPointsVictory(room, player) {
  if (player.points >= WIN_POINTS) {
    finishGame(room, player, `${player.points} Points de Prestige atteints`);
    return true;
  }
  return false;
}

function broadcastRoomState(room) {
  const currentPlayer = room.players[room.currentTurnIndex] || null;
  const playerCount = Math.max(room.players.length, 1);

  for (const recipient of room.players) {
    const payload = {
      code: room.code,
      hostId: room.hostId,
      status: room.status,
      round: room.round,
      maxRounds: MAX_ROUNDS,
      winPoints: WIN_POINTS,
      board: room.board,
      walls: room.walls.map((w) => ({
        row: w.row,
        col: w.col,
        roundsLeft: Math.ceil(w.remainingPlayerTurns / playerCount)
      })),
      currentTurnPlayerId: currentPlayer ? currentPlayer.id : null,
      deckCount: room.deck.length,
      discardCount: room.discard.length,
      winner: room.winner,
      logs: room.logs,
      myId: recipient.id,
      myHand: recipient.hand,
      players: room.players.map((p) => ({
        id: p.id,
        name: p.name,
        color: p.color,
        row: p.row,
        col: p.col,
        crystals: p.crystals,
        points: p.points,
        movesLeft: p.movesLeft,
        handCount: p.hand.length
      }))
    };

    io.to(recipient.id).emit('state_update', payload);
  }
}

function getRoomForSocket(socket) {
  const code = socket.data.roomCode;
  if (!code) return null;
  return rooms.get(code) || null;
}

io.on('connection', (socket) => {
  socket.on('create_room', ({ name }) => {
    const cleanName = String(name || '').trim().slice(0, 16);
    if (!cleanName) {
      socket.emit('error_msg', 'Veuillez saisir un pseudo.');
      return;
    }

    const code = generateRoomCode();
    const room = {
      code,
      hostId: socket.id,
      status: 'lobby',
      board: createBoard(),
      deck: [],
      discard: [],
      walls: [],
      round: 1,
      currentTurnIndex: 0,
      winner: null,
      logs: [],
      players: [
        {
          id: socket.id,
          name: cleanName,
          color: PLAYER_COLORS[0],
          row: 0,
          col: 0,
          crystals: 3,
          points: 0,
          movesLeft: 0,
          hand: [],
          hasTakenFirstTurn: false
        }
      ]
    };

    rooms.set(code, room);
    socket.join(code);
    socket.data.roomCode = code;
    addLog(room, `${cleanName} a créé la salle ${code}.`);
    broadcastRoomState(room);
  });

  socket.on('join_room', ({ name, code }) => {
    const cleanName = String(name || '').trim().slice(0, 16);
    const cleanCode = String(code || '').trim().toUpperCase();

    if (!cleanName) {
      socket.emit('error_msg', 'Veuillez saisir un pseudo.');
      return;
    }

    const room = rooms.get(cleanCode);
    if (!room) {
      socket.emit('error_msg', `Aucune salle trouvée avec le code "${cleanCode}".`);
      return;
    }
    if (room.status !== 'lobby') {
      socket.emit('error_msg', 'Cette partie a déjà commencé.');
      return;
    }
    if (room.players.length >= 4) {
      socket.emit('error_msg', 'Cette salle est complète (4 joueurs max).');
      return;
    }

    room.players.push({
      id: socket.id,
      name: cleanName,
      color: PLAYER_COLORS[room.players.length],
      row: 0,
      col: 0,
      crystals: 3,
      points: 0,
      movesLeft: 0,
      hand: [],
      hasTakenFirstTurn: false
    });

    socket.join(cleanCode);
    socket.data.roomCode = cleanCode;
    addLog(room, `${cleanName} a rejoint la salle.`);
    broadcastRoomState(room);
  });

  socket.on('start_game', () => {
    const room = getRoomForSocket(socket);
    if (!room) return;
    if (room.hostId !== socket.id) {
      socket.emit('error_msg', 'Seul l’hôte peut lancer la partie.');
      return;
    }
    if (room.players.length < 2) {
      socket.emit('error_msg', 'Il faut au moins 2 joueurs pour démarrer.');
      return;
    }

    initMatch(room);
    broadcastRoomState(room);
  });

  socket.on('restart_game', () => {
    const room = getRoomForSocket(socket);
    if (!room || room.status !== 'finished') return;
    if (room.hostId !== socket.id) {
      socket.emit('error_msg', 'Seul l’hôte peut relancer la partie.');
      return;
    }
    if (room.players.length < 2) {
      room.status = 'lobby';
      broadcastRoomState(room);
      return;
    }

    initMatch(room);
    broadcastRoomState(room);
  });

  socket.on('play_card', ({ cardId, targetPlayerId, row, col }) => {
    const room = getRoomForSocket(socket);
    if (!room || room.status !== 'playing') return;

    const currentPlayer = room.players[room.currentTurnIndex];
    if (!currentPlayer || currentPlayer.id !== socket.id) {
      socket.emit('error_msg', 'Ce n’est pas votre tour.');
      return;
    }

    const cardIndex = currentPlayer.hand.findIndex((c) => c.id === cardId);
    if (cardIndex === -1) {
      socket.emit('error_msg', 'Carte introuvable dans votre main.');
      return;
    }

    const card = currentPlayer.hand[cardIndex];
    if (currentPlayer.crystals < card.cost) {
      socket.emit('error_msg', 'Pas assez de cristaux pour jouer cette carte.');
      return;
    }

    // Exécution selon le type de carte
    if (card.type === 'sprint') {
      currentPlayer.crystals -= card.cost;
      currentPlayer.hand.splice(cardIndex, 1);
      room.discard.push(card);
      currentPlayer.movesLeft += 2;
      addLog(room, `⚡ ${currentPlayer.name} joue Sprint (+2 déplacements).`);
    } else if (card.type === 'push') {
      const target = room.players.find((p) => p.id === targetPlayerId && p.id !== currentPlayer.id);
      if (!target) {
        socket.emit('error_msg', 'Cible invalide pour Poussée.');
        return;
      }
      const dist = Math.abs(currentPlayer.row - target.row) + Math.abs(currentPlayer.col - target.col);
      if (dist !== 1) {
        socket.emit('error_msg', 'La cible doit être adjacente (orthogonalement).');
        return;
      }

      currentPlayer.crystals -= card.cost;
      currentPlayer.hand.splice(cardIndex, 1);
      room.discard.push(card);

      const dr = target.row - currentPlayer.row;
      const dc = target.col - currentPlayer.col;
      let pushedSteps = 0;

      for (let step = 0; step < 2; step++) {
        const nr = target.row + dr;
        const nc = target.col + dc;
        if (!isTileBlocked(room, nr, nc)) {
          target.row = nr;
          target.col = nc;
          pushedSteps++;
        } else {
          break;
        }
      }

      addLog(
        room,
        `💥 ${currentPlayer.name} repousse ${target.name} de ${pushedSteps} case${pushedSteps > 1 ? 's' : ''}.`
      );
      if (pushedSteps > 0) {
        checkTeleporter(room, target);
      }
    } else if (card.type === 'sabotage') {
      const target = room.players.find((p) => p.id === targetPlayerId && p.id !== currentPlayer.id);
      if (!target) {
        socket.emit('error_msg', 'Cible invalide pour Sabotage.');
        return;
      }

      currentPlayer.crystals -= card.cost;
      currentPlayer.hand.splice(cardIndex, 1);
      room.discard.push(card);

      const stolen = Math.min(2, target.crystals);
      target.crystals -= stolen;
      currentPlayer.crystals += stolen;
      addLog(
        room,
        `🕵️ ${currentPlayer.name} sabote ${target.name} et lui vole ${stolen} cristal${stolen > 1 ? 'aux' : ''}.`
      );
    } else if (card.type === 'wall') {
      if (!Number.isInteger(row) || !Number.isInteger(col) || isTileBlocked(room, row, col)) {
        socket.emit('error_msg', 'Choisissez une case vide pour placer un Mur.');
        return;
      }

      currentPlayer.crystals -= card.cost;
      currentPlayer.hand.splice(cardIndex, 1);
      room.discard.push(card);

      room.walls.push({
        row,
        col,
        remainingPlayerTurns: room.players.length * 2
      });
      addLog(room, `🧊 ${currentPlayer.name} érige un Mur en (${row + 1}, ${col + 1}) pour 2 tours.`);
    } else if (card.type === 'swap') {
      const target = room.players.find((p) => p.id === targetPlayerId && p.id !== currentPlayer.id);
      if (!target) {
        socket.emit('error_msg', 'Cible invalide pour Échange.');
        return;
      }

      currentPlayer.crystals -= card.cost;
      currentPlayer.hand.splice(cardIndex, 1);
      room.discard.push(card);

      const tmpRow = currentPlayer.row;
      const tmpCol = currentPlayer.col;
      currentPlayer.row = target.row;
      currentPlayer.col = target.col;
      target.row = tmpRow;
      target.col = tmpCol;

      addLog(room, `🔄 ${currentPlayer.name} échange sa position avec ${target.name} !`);
    } else if (card.type === 'prestige') {
      currentPlayer.crystals -= card.cost;
      currentPlayer.hand.splice(cardIndex, 1);
      room.discard.push(card);

      currentPlayer.points += 3;
      addLog(room, `👑 ${currentPlayer.name} joue Prestige (+3 PP) !`);
      checkPointsVictory(room, currentPlayer);
    }

    broadcastRoomState(room);
  });

  socket.on('move_step', ({ row, col }) => {
    const room = getRoomForSocket(socket);
    if (!room || room.status !== 'playing') return;

    const currentPlayer = room.players[room.currentTurnIndex];
    if (!currentPlayer || currentPlayer.id !== socket.id) return;
    if (currentPlayer.movesLeft <= 0) return;

    const dist = Math.abs(currentPlayer.row - row) + Math.abs(currentPlayer.col - col);
    if (dist !== 1 || isTileBlocked(room, row, col)) {
      socket.emit('error_msg', 'Déplacement impossible sur cette case.');
      return;
    }

    currentPlayer.row = row;
    currentPlayer.col = col;
    currentPlayer.movesLeft -= 1;

    addLog(room, `👣 ${currentPlayer.name} se déplace en (${row + 1}, ${col + 1}).`);
    checkTeleporter(room, currentPlayer);
    broadcastRoomState(room);
  });

  socket.on('end_turn', () => {
    const room = getRoomForSocket(socket);
    if (!room || room.status !== 'playing') return;

    const currentPlayer = room.players[room.currentTurnIndex];
    if (!currentPlayer || currentPlayer.id !== socket.id) return;

    currentPlayer.movesLeft = 0;

    // Bonus Sanctuaire en fin de tour
    if (room.board[currentPlayer.row][currentPlayer.col] === 'sanctuary') {
      currentPlayer.points += 2;
      addLog(room, `⛩️ ${currentPlayer.name} contrôle un Sanctuaire (+2 PP) !`);
      if (checkPointsVictory(room, currentPlayer)) {
        broadcastRoomState(room);
        return;
      }
    }

    // Décrémentation des murs
    room.walls.forEach((w) => {
      w.remainingPlayerTurns -= 1;
    });
    const expiredWalls = room.walls.filter((w) => w.remainingPlayerTurns <= 0);
    if (expiredWalls.length > 0) {
      room.walls = room.walls.filter((w) => w.remainingPlayerTurns > 0);
      addLog(room, `💨 ${expiredWalls.length} Mur${expiredWalls.length > 1 ? 's ont fondu' : ' a fondu'}.`);
    }

    // Passage au joueur suivant
    room.currentTurnIndex = (room.currentTurnIndex + 1) % room.players.length;
    if (room.currentTurnIndex === 0) {
      room.round += 1;
      if (room.round > MAX_ROUNDS) {
        const sorted = [...room.players].sort((a, b) => b.points - a.points || b.crystals - a.crystals);
        finishGame(room, sorted[0], `Meilleur score à la fin du tour ${MAX_ROUNDS}`);
        broadcastRoomState(room);
        return;
      }
    }

    const nextPlayer = room.players[room.currentTurnIndex];
    if (nextPlayer.hasTakenFirstTurn) {
      let gainedCrystals = 2;
      if (room.board[nextPlayer.row][nextPlayer.col] === 'mine') {
        gainedCrystals += 2;
        addLog(room, `💎 ${nextPlayer.name} exploite une Mine (+2 cristaux bonus) !`);
      }
      nextPlayer.crystals += gainedCrystals;
      drawUpTo(room, nextPlayer, HAND_SIZE);
    } else {
      nextPlayer.hasTakenFirstTurn = true;
    }

    addLog(room, `👉 Tour ${room.round} — C'est à ${nextPlayer.name} de jouer.`);
    broadcastRoomState(room);
  });

  socket.on('chat_message', ({ text }) => {
    const room = getRoomForSocket(socket);
    if (!room) return;
    const sender = room.players.find((p) => p.id === socket.id);
    if (!sender) return;

    const cleanText = String(text || '').trim().slice(0, 140);
    if (!cleanText) return;

    addLog(room, `${sender.name} : ${cleanText}`, 'chat');
    broadcastRoomState(room);
  });

  socket.on('disconnect', () => {
    const room = getRoomForSocket(socket);
    if (!room) return;

    const idx = room.players.findIndex((p) => p.id === socket.id);
    if (idx === -1) return;

    const [leaving] = room.players.splice(idx, 1);
    addLog(room, `🚪 ${leaving.name} a quitté la salle.`);

    if (room.players.length === 0) {
      rooms.delete(room.code);
      return;
    }

    if (room.hostId === socket.id) {
      room.hostId = room.players[0].id;
      addLog(room, `👑 ${room.players[0].name} devient l'hôte de la salle.`);
    }

    if (room.status === 'playing') {
      if (room.players.length === 1) {
        finishGame(room, room.players[0], 'Victoire par forfait');
      } else {
        if (idx < room.currentTurnIndex) {
          room.currentTurnIndex -= 1;
        } else if (idx === room.currentTurnIndex) {
          room.currentTurnIndex = room.currentTurnIndex % room.players.length;
          const nextPlayer = room.players[room.currentTurnIndex];
          addLog(room, `👉 C'est maintenant au tour de ${nextPlayer.name}.`);
        }
      }
    }

    broadcastRoomState(room);
  });
});

server.listen(PORT, () => {
  console.log(`HexaCash démarré sur http://localhost:${PORT}`);
});