const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));

const PORT = process.env.PORT || 3000;
const BOARD_LENGTH = 24;
const WIN_POINTS = 15;
const MAX_ROUNDS = 12;
const HAND_LIMIT = 3;
const START_CASH = 350;
const LAP_CASH = 200;
const LAP_PP = 1;
const LAND_START_BONUS = 100;
const PRESTIGE_PRICE = 220;
const PRESTIGE_GAIN = 3;
const JAIL_BAIL = 80;
const INITIAL_JACKPOT = 150;
const LEVEL_MULTIPLIERS = [1, 1.8, 3];

const PLAYER_COLORS = ['#ef4444', '#3b82f6', '#10b981', '#f59e0b'];

const GROUP_COLORS = {
  bronze: '#d97706',
  emerald: '#10b981',
  sapphire: '#3b82f6',
  ruby: '#ef4444',
  diamond: '#a855f7'
};

// Définition du plateau en boucle (24 cases, sens horaire depuis le coin haut-gauche)
const BOARD_TEMPLATE = [
  { index: 0, type: 'start', name: 'DÉPART', icon: '🏁' },
  { index: 1, type: 'property', name: 'Rue Basse', group: 'bronze', price: 100, rent: 45, upg: 70 },
  { index: 2, type: 'bonus', name: 'Prime', icon: '💰', min: 80, max: 140 },
  { index: 3, type: 'property', name: 'Marché', group: 'bronze', price: 110, rent: 50, upg: 80 },
  { index: 4, type: 'card', name: 'Carte', icon: '🃏' },
  { index: 5, type: 'trap', name: 'Piège', icon: '💥', penalty: 50, back: 2 },

  { index: 6, type: 'jackpot', name: 'Cagnotte', icon: '🏆' },
  { index: 7, type: 'property', name: 'Jardin', group: 'emerald', price: 150, rent: 65, upg: 100 },
  { index: 8, type: 'teleporter', name: 'Portail A', icon: '🌀', to: 20 },
  { index: 9, type: 'property', name: 'Lagune', group: 'emerald', price: 160, rent: 70, upg: 110 },
  { index: 10, type: 'prestige_shop', name: 'Couronne', icon: '👑' },
  { index: 11, type: 'event', name: 'Roulette', icon: '🎲' },

  { index: 12, type: 'jail', name: 'Prison', icon: '⛓️' },
  { index: 13, type: 'property', name: 'Port', group: 'sapphire', price: 190, rent: 85, upg: 130 },
  { index: 14, type: 'trap', name: 'Piège', icon: '💥', penalty: 50, back: 2 },
  { index: 15, type: 'property', name: 'Casino', group: 'sapphire', price: 200, rent: 90, upg: 140 },
  { index: 16, type: 'card', name: 'Carte', icon: '🃏' },
  { index: 17, type: 'property', name: 'Théâtre', group: 'ruby', price: 230, rent: 105, upg: 160 },

  { index: 18, type: 'tax', name: 'Impôt', icon: '💸', amount: 100 },
  { index: 19, type: 'property', name: 'Opéra', group: 'ruby', price: 240, rent: 110, upg: 170 },
  { index: 20, type: 'teleporter', name: 'Portail B', icon: '🌀', to: 8 },
  { index: 21, type: 'prestige_shop', name: 'Couronne', icon: '👑' },
  { index: 22, type: 'property', name: 'Palais', group: 'diamond', price: 280, rent: 130, upg: 190 },
  { index: 23, type: 'bonus', name: 'Trésor', icon: '💎', min: 110, max: 160 }
];

// Deck commun des cartes "Coup Fourré"
const CARD_DEFINITIONS = {
  pipe: {
    type: 'pipe',
    name: 'Dé Pipé',
    icon: '🎯',
    timing: 'roll',
    target: 'pick_number',
    description: 'Avant de lancer : avance exactement de 1 à 6 cases.',
    count: 5
  },
  turbo: {
    type: 'turbo',
    name: 'Sprint 3 Dés',
    icon: '🚀',
    timing: 'roll',
    target: 'none',
    description: 'Avant de lancer : ton prochain lancer utilise 3 dés !',
    count: 5
  },
  steal: {
    type: 'steal',
    name: 'Hold-Up',
    icon: '🕵️',
    timing: 'any',
    target: 'opponent',
    description: 'Vole jusqu’à 120🪙 à un adversaire ciblé.',
    count: 5
  },
  shield: {
    type: 'shield',
    name: 'Bouclier',
    icon: '🛡️',
    timing: 'any',
    target: 'none',
    description: 'Bloque le prochain loyer, impôt, piège ou coup fourré.',
    count: 5
  },
  push_back: {
    type: 'push_back',
    name: 'Recul',
    icon: '⏪',
    timing: 'any',
    target: 'opponent',
    description: 'Fait reculer un adversaire de 3 cases.',
    count: 5
  },
  cash_boost: {
    type: 'cash_boost',
    name: 'Prêt Express',
    icon: '💵',
    timing: 'any',
    target: 'none',
    description: 'Gagne immédiatement +150🪙 de la Banque.',
    count: 5
  },
  swap: {
    type: 'swap',
    name: 'Télé-Échange',
    icon: '🔄',
    timing: 'any',
    target: 'opponent',
    description: 'Échange ta position avec un adversaire.',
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

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function createBoard() {
  return BOARD_TEMPLATE.map((tile) => ({
    ...tile,
    groupColor: tile.group ? GROUP_COLORS[tile.group] : null,
    ownerId: null,
    level: 0
  }));
}

function createDeck() {
  const deck = [];
  let seq = 1;
  for (const def of Object.values(CARD_DEFINITIONS)) {
    for (let i = 0; i < def.count; i++) {
      deck.push({
        id: `c_${seq++}_${Math.random().toString(36).slice(2, 6)}`,
        type: def.type,
        name: def.name,
        icon: def.icon,
        timing: def.timing,
        target: def.target,
        description: def.description
      });
    }
  }
  return shuffle(deck);
}

function rollDie() {
  return Math.floor(Math.random() * 6) + 1;
}

function addLog(room, message, type = 'system') {
  room.logs.push({
    id: Date.now() + Math.random(),
    type,
    message,
    time: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
  });
  if (room.logs.length > 70) room.logs.shift();
}

function drawCard(room, player) {
  if (player.hand.length >= HAND_LIMIT) {
    addLog(room, `🃏 Main pleine pour ${player.name} (+50🪙 à la place).`);
    player.cash += 50;
    return false;
  }
  if (room.deck.length === 0) {
    if (room.discard.length === 0) return false;
    room.deck = shuffle(room.discard.splice(0));
    addLog(room, '🔄 La défausse est mélangée dans le deck.');
  }
  const card = room.deck.pop();
  player.hand.push(card);
  return card;
}

function ownsFullGroup(room, playerId, group) {
  if (!group || !playerId) return false;
  const tiles = room.board.filter((t) => t.type === 'property' && t.group === group);
  return tiles.length >= 2 && tiles.every((t) => t.ownerId === playerId);
}

function calcRent(room, tile) {
  if (tile.type !== 'property' || !tile.ownerId || tile.level <= 0) return 0;
  const lvlMult = LEVEL_MULTIPLIERS[Math.min(tile.level - 1, LEVEL_MULTIPLIERS.length - 1)];
  const monopolyMult = ownsFullGroup(room, tile.ownerId, tile.group) ? 1.5 : 1;
  return Math.round((tile.rent * lvlMult * monopolyMult) / 5) * 5;
}

function calcUpgradeCost(tile) {
  if (tile.type !== 'property') return 0;
  return tile.upg + (tile.level - 1) * 35;
}

function calcPropertyValue(room, playerId) {
  return room.board
    .filter((t) => t.type === 'property' && t.ownerId === playerId)
    .reduce((sum, t) => sum + t.price + Math.max(0, t.level - 1) * t.upg, 0);
}

function emitFx(room, sound) {
  io.to(room.code).emit('fx_event', { sound });
}

function finishGame(room, winner, reason) {
  room.status = 'finished';
  room.pendingAction = null;
  room.winner = {
    id: winner.id,
    name: winner.name,
    points: winner.points,
    cash: winner.cash,
    color: winner.color,
    reason
  };
  addLog(room, `🏆 ${winner.name} remporte la partie ! (${reason})`);
  emitFx(room, 'win');
}

function checkPointsVictory(room, player) {
  if (player.points >= WIN_POINTS) {
    finishGame(room, player, `${player.points} Points de Prestige atteints`);
    return true;
  }
  return false;
}

function advanceTurnPhase(room, player, forcedAfterRoll = false) {
  if (room.status !== 'playing') return;
  if (!forcedAfterRoll && player.pendingExtraRoll && !player.jailed) {
    player.pendingExtraRoll = false;
    room.turnPhase = 'roll';
    addLog(room, `🎲 DOUBLE ! ${player.name} peut relancer les dés !`);
  } else {
    player.pendingExtraRoll = false;
    room.turnPhase = 'after_roll';
  }
}

function consumeShield(room, player, reason) {
  if (!player.shield) return false;
  player.shield = false;
  addLog(room, `🛡️ Le Bouclier de ${player.name} bloque : ${reason} !`);
  return true;
}

function initMatch(room) {
  room.status = 'playing';
  room.board = createBoard();
  room.deck = createDeck();
  room.discard = [];
  room.jackpot = INITIAL_JACKPOT;
  room.round = 1;
  room.currentTurnIndex = 0;
  room.turnPhase = 'roll';
  room.pendingAction = null;
  room.lastDice = null;
  room.winner = null;
  room.logs = [];

  room.players.forEach((p, idx) => {
    p.color = PLAYER_COLORS[idx];
    p.position = 0;
    p.laps = 0;
    p.cash = START_CASH;
    p.points = 0;
    p.hand = [];
    p.shield = false;
    p.jailed = false;
    p.jailTurns = 0;
    p.doubleBonusUsed = false;
    p.pendingExtraRoll = false;
    p.tripleDiceActive = false;
    drawCard(room, p);
  });

  addLog(room, `🎮 Nouvelle partie ! Objectif : ${WIN_POINTS} PP ou meilleur score après ${MAX_ROUNDS} manches.`);
  addLog(room, `👉 Manche 1 — À ${room.players[0].name} de lancer les dés !`);
}

function resolveLanding(room, player, eventInfo) {
  const tile = room.board[player.position];

  if (tile.type === 'start') {
    player.cash += LAND_START_BONUS;
    addLog(room, `🏁 Arrêt pile sur le DÉPART ! ${player.name} empoche +${LAND_START_BONUS}🪙 bonus.`);
    eventInfo.sound = 'cash';
    advanceTurnPhase(room, player);
    return;
  }

  if (tile.type === 'property') {
    if (!tile.ownerId) {
      if (player.cash >= tile.price) {
        room.pendingAction = {
          type: 'buy_property',
          tileIndex: tile.index,
          tileName: tile.name,
          groupColor: tile.groupColor,
          cost: tile.price,
          ppGain: 1
        };
        addLog(room, `🏠 ${tile.name} est libre (${tile.price}🪙, +1 PP).`);
        return;
      }
      addLog(room, `🏠 ${tile.name} est libre mais ${player.name} n’a pas assez de cash (${tile.price}🪙).`);
      advanceTurnPhase(room, player);
      return;
    }

    if (tile.ownerId === player.id) {
      if (tile.level < 3) {
        const cost = calcUpgradeCost(tile);
        if (player.cash >= cost) {
          room.pendingAction = {
            type: 'upgrade_property',
            tileIndex: tile.index,
            tileName: tile.name,
            groupColor: tile.groupColor,
            newLevel: tile.level + 1,
            cost,
            ppGain: 1
          };
          addLog(room, `🔨 ${player.name} peut améliorer ${tile.name} au niv. ${tile.level + 1} (${cost}🪙, +1 PP).`);
          return;
        }
        addLog(room, `🔨 ${tile.name} t'appartient (pas assez pour améliorer : ${cost}🪙).`);
      } else {
        addLog(room, `⭐ ${tile.name} est déjà au niveau max.`);
      }
      advanceTurnPhase(room, player);
      return;
    }

    // Loyer dû à un adversaire
    const owner = room.players.find((p) => p.id === tile.ownerId);
    if (owner) {
      const rent = calcRent(room, tile);
      if (consumeShield(room, player, `loyer de ${rent}🪙 chez ${owner.name}`)) {
        eventInfo.sound = 'shield';
      } else {
        const paid = Math.min(player.cash, rent);
        player.cash -= paid;
        owner.cash += paid;
        addLog(room, `💸 ${player.name} paie ${paid}🪙 de loyer à ${owner.name} (${tile.name}).`);
        eventInfo.sound = 'trap';
      }
    }
    advanceTurnPhase(room, player);
    return;
  }

  if (tile.type === 'bonus') {
    const raw = tile.min + Math.floor(Math.random() * (tile.max - tile.min + 1));
    const amount = Math.round(raw / 10) * 10;
    player.cash += amount;
    addLog(room, `💰 ${player.name} trouve +${amount}🪙 sur ${tile.name} !`);
    eventInfo.sound = 'cash';
    advanceTurnPhase(room, player);
    return;
  }

  if (tile.type === 'card') {
    const drawn = drawCard(room, player);
    if (drawn) {
      addLog(room, `🃏 ${player.name} pioche une carte Coup Fourré !`);
    }
    eventInfo.sound = 'cash';
    advanceTurnPhase(room, player);
    return;
  }

  if (tile.type === 'trap') {
    if (consumeShield(room, player, 'le Piège')) {
      eventInfo.sound = 'shield';
      advanceTurnPhase(room, player);
      return;
    }
    const lost = Math.min(player.cash, tile.penalty);
    player.cash -= lost;
    room.jackpot += lost;

    const backPath = [];
    for (let i = 0; i < tile.back; i++) {
      player.position = (player.position - 1 + BOARD_LENGTH) % BOARD_LENGTH;
      backPath.push(player.position);
    }
    eventInfo.trapBackPath = backPath;
    eventInfo.sound = 'trap';
    addLog(room, `💥 Piège ! ${player.name} perd ${lost}🪙 (versés à la Cagnotte) et recule de ${tile.back} cases.`);
    advanceTurnPhase(room, player);
    return;
  }

  if (tile.type === 'tax') {
    if (consumeShield(room, player, 'l’Impôt Royal')) {
      eventInfo.sound = 'shield';
    } else {
      const paid = Math.min(player.cash, tile.amount);
      player.cash -= paid;
      room.jackpot += paid;
      addLog(room, `💸 Impôt Royal ! ${player.name} verse ${paid}🪙 dans la Cagnotte.`);
      eventInfo.sound = 'trap';
    }
    advanceTurnPhase(room, player);
    return;
  }

  if (tile.type === 'jackpot') {
    const won = room.jackpot;
    player.cash += won;
    room.jackpot = 100;
    addLog(room, `🏆 JACKPOT ! ${player.name} rafle la Cagnotte de ${won}🪙 !`);
    eventInfo.sound = 'jackpot';
    advanceTurnPhase(room, player);
    return;
  }

  if (tile.type === 'jail') {
    player.jailed = true;
    player.jailTurns = 0;
    player.pendingExtraRoll = false;
    addLog(room, `⛓️ ${player.name} file en Prison ! (Caution ${JAIL_BAIL}🪙 ou double au prochain tour)`);
    eventInfo.sound = 'trap';
    advanceTurnPhase(room, player, true);
    return;
  }

  if (tile.type === 'teleporter') {
    eventInfo.teleportTo = tile.to;
    player.position = tile.to;
    addLog(room, `🌀 ${player.name} traverse le Portail vers ${room.board[tile.to].name} !`);
    eventInfo.sound = 'teleport';
    advanceTurnPhase(room, player);
    return;
  }

  if (tile.type === 'prestige_shop') {
    if (player.cash >= PRESTIGE_PRICE) {
      room.pendingAction = {
        type: 'buy_prestige',
        cost: PRESTIGE_PRICE,
        ppGain: PRESTIGE_GAIN
      };
      addLog(room, `👑 ${player.name} atteint la Couronne ! (+${PRESTIGE_GAIN} PP pour ${PRESTIGE_PRICE}🪙)`);
      return;
    }
    addLog(room, `👑 Couronne atteinte, mais il manque du cash (${PRESTIGE_PRICE}🪙 requis).`);
    advanceTurnPhase(room, player);
    return;
  }

  if (tile.type === 'event') {
    const roll = Math.floor(Math.random() * 5);
    if (roll === 0) {
      let total = 0;
      room.players.forEach((op) => {
        if (op.id !== player.id) {
          if (consumeShield(room, op, 'la Roulette de ' + player.name)) return;
          const gift = Math.min(op.cash, 40);
          op.cash -= gift;
          player.cash += gift;
          total += gift;
        }
      });
      addLog(room, `🎲 Roulette : Hold-up général ! ${player.name} encaisse ${total}🪙 des adversaires.`);
      eventInfo.sound = 'cash';
    } else if (roll === 1) {
      room.players.forEach((p) => { p.cash += 70; });
      addLog(room, `🎲 Roulette : Pluie de pièces ! Tout le monde gagne +70🪙.`);
      eventInfo.sound = 'cash';
    } else if (roll === 2) {
      player.points += 1;
      player.cash += 60;
      addLog(room, `🎲 Roulette : Coup de chance ! ${player.name} gagne +1 PP et +60🪙.`);
      eventInfo.sound = 'jackpot';
      if (checkPointsVictory(room, player)) return;
    } else if (roll === 3) {
      if (!consumeShield(room, player, 'le contrôle fiscal')) {
        const fine = Math.min(player.cash, 60);
        player.cash -= fine;
        room.jackpot += fine;
        addLog(room, `🎲 Roulette : Contrôle fiscal ! ${player.name} verse ${fine}🪙 dans la Cagnotte.`);
        eventInfo.sound = 'trap';
      } else {
        eventInfo.sound = 'shield';
      }
    } else {
      player.cash += 60;
      drawCard(room, player);
      addLog(room, `🎲 Roulette : Cadeau surprise ! ${player.name} gagne +60🪙 et pioche une carte.`);
      eventInfo.sound = 'cash';
    }
    advanceTurnPhase(room, player);
  }
}

function executeMovement(room, player, dice, forced = false) {
  const total = dice.reduce((a, b) => a + b, 0);
  const path = [];
  let passedStart = false;

  for (let i = 0; i < total; i++) {
    player.position = (player.position + 1) % BOARD_LENGTH;
    path.push(player.position);
    if (player.position === 0) {
      passedStart = true;
    }
  }

  const eventInfo = {
    playerId: player.id,
    dice,
    total,
    isPipe: forced,
    isDouble: !forced && dice.length === 2 && dice[0] === dice[1],
    path,
    teleportTo: null,
    trapBackPath: null,
    sound: 'cash'
  };

  room.lastDice = dice;

  if (passedStart) {
    player.laps += 1;
    player.cash += LAP_CASH;
    player.points += LAP_PP;
    drawCard(room, player);
    addLog(room, `🔁 Tour ${player.laps} complété ! ${player.name} gagne +${LAP_CASH}🪙, +${LAP_PP} PP et pioche 1 carte.`);
    if (checkPointsVictory(room, player)) {
      io.to(room.code).emit('dice_event', eventInfo);
      return;
    }
  }

  if (eventInfo.isDouble && !player.doubleBonusUsed) {
    player.doubleBonusUsed = true;
    player.pendingExtraRoll = true;
  }

  resolveLanding(room, player, eventInfo);
  io.to(room.code).emit('dice_event', eventInfo);
}

function broadcastRoomState(room) {
  const currentPlayer = room.players[room.currentTurnIndex] || null;
  const serializedBoard = room.board.map((tile) => {
    const owner = tile.ownerId ? room.players.find((p) => p.id === tile.ownerId) : null;
    return {
      index: tile.index,
      type: tile.type,
      name: tile.name,
      icon: tile.icon || null,
      group: tile.group || null,
      groupColor: tile.groupColor || null,
      price: tile.price || 0,
      ownerId: tile.ownerId || null,
      ownerColor: owner ? owner.color : null,
      level: tile.level || 0,
      currentRent: tile.type === 'property' ? calcRent(room, tile) : 0,
      monopoly: tile.type === 'property' ? ownsFullGroup(room, tile.ownerId, tile.group) : false
    };
  });

  for (const recipient of room.players) {
    const payload = {
      code: room.code,
      hostId: room.hostId,
      status: room.status,
      round: room.round,
      maxRounds: MAX_ROUNDS,
      winPoints: WIN_POINTS,
      jackpot: room.jackpot,
      prestigePrice: PRESTIGE_PRICE,
      jailBail: JAIL_BAIL,
      deckCount: room.deck.length,
      board: serializedBoard,
      currentTurnPlayerId: currentPlayer ? currentPlayer.id : null,
      turnPhase: room.turnPhase,
      pendingAction:
        currentPlayer && currentPlayer.id === recipient.id ? room.pendingAction : null,
      waitingForDecision: Boolean(room.pendingAction),
      lastDice: room.lastDice,
      winner: room.winner,
      logs: room.logs,
      myId: recipient.id,
      myHand: recipient.hand,
      players: room.players.map((p) => ({
        id: p.id,
        name: p.name,
        color: p.color,
        position: p.position,
        laps: p.laps,
        cash: p.cash,
        points: p.points,
        handCount: p.hand.length,
        shield: p.shield,
        jailed: p.jailed,
        jailTurns: p.jailTurns,
        tripleDiceActive: p.tripleDiceActive,
        pendingExtraRoll: p.pendingExtraRoll,
        propertyValue: calcPropertyValue(room, p.id)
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

function getActivePlayer(room, socketId) {
  if (!room || room.status !== 'playing') return null;
  const current = room.players[room.currentTurnIndex];
  if (!current || current.id !== socketId) return null;
  return current;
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
      jackpot: INITIAL_JACKPOT,
      round: 1,
      currentTurnIndex: 0,
      turnPhase: 'roll',
      pendingAction: null,
      lastDice: null,
      winner: null,
      logs: [],
      players: [
        {
          id: socket.id,
          name: cleanName,
          color: PLAYER_COLORS[0],
          position: 0,
          laps: 0,
          cash: START_CASH,
          points: 0,
          hand: [],
          shield: false,
          jailed: false,
          jailTurns: 0,
          doubleBonusUsed: false,
          pendingExtraRoll: false,
          tripleDiceActive: false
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
      position: 0,
      laps: 0,
      cash: START_CASH,
      points: 0,
      hand: [],
      shield: false,
      jailed: false,
      jailTurns: 0,
      doubleBonusUsed: false,
      pendingExtraRoll: false,
      tripleDiceActive: false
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

  socket.on('pay_bail', () => {
    const room = getRoomForSocket(socket);
    const player = getActivePlayer(room, socket.id);
    if (!player || room.turnPhase !== 'roll' || !player.jailed) return;

    if (player.cash < JAIL_BAIL) {
      socket.emit('error_msg', `Pas assez de cash (caution : ${JAIL_BAIL}🪙).`);
      return;
    }
    player.cash -= JAIL_BAIL;
    room.jackpot += JAIL_BAIL;
    player.jailed = false;
    player.jailTurns = 0;
    addLog(room, `🔓 ${player.name} paie la caution (${JAIL_BAIL}🪙 → Cagnotte) et sort de Prison !`);
    emitFx(room, 'cash');
    broadcastRoomState(room);
  });

  socket.on('roll_dice', () => {
    const room = getRoomForSocket(socket);
    const player = getActivePlayer(room, socket.id);
    if (!player || room.turnPhase !== 'roll' || room.pendingAction) return;

    // Gestion de la prison
    if (player.jailed) {
      const dice = [rollDie(), rollDie()];
      room.lastDice = dice;
      const isDouble = dice[0] === dice[1];

      if (isDouble) {
        player.jailed = false;
        player.jailTurns = 0;
        player.doubleBonusUsed = true;
        addLog(room, `🎲 ${player.name} fait un double (${dice[0]} + ${dice[1]}) et s’évade de Prison !`);
        executeMovement(room, player, dice, false);
        broadcastRoomState(room);
        return;
      }

      if (player.jailTurns >= 1) {
        player.jailed = false;
        player.jailTurns = 0;
        addLog(room, `🔓 ${player.name} purge sa peine, fait ${dice[0]} + ${dice[1]} et sort de Prison !`);
        executeMovement(room, player, dice, false);
        broadcastRoomState(room);
        return;
      }

      player.jailTurns += 1;
      room.turnPhase = 'after_roll';
      addLog(room, `⛓️ ${player.name} lance ${dice[0]} + ${dice[1]} : pas de double, reste en Prison ce tour.`);
      io.to(room.code).emit('dice_event', {
        playerId: player.id,
        dice,
        total: dice[0] + dice[1],
        isPipe: false,
        isDouble: false,
        jailStay: true,
        path: [],
        sound: 'trap'
      });
      broadcastRoomState(room);
      return;
    }

    // Lancer normal (2 dés ou 3 dés avec Sprint 3 Dés)
    const count = player.tripleDiceActive ? 3 : 2;
    player.tripleDiceActive = false;
    const dice = Array.from({ length: count }, () => rollDie());
    const total = dice.reduce((a, b) => a + b, 0);

    addLog(
      room,
      `🎲 ${player.name} lance ${dice.join(' + ')} = ${total}${count === 3 ? ' (Sprint 3 Dés !)' : ''}.`
    );
    executeMovement(room, player, dice, false);
    broadcastRoomState(room);
  });

  socket.on('resolve_prompt', ({ accept }) => {
    const room = getRoomForSocket(socket);
    const player = getActivePlayer(room, socket.id);
    if (!player || !room.pendingAction) return;

    const action = room.pendingAction;
    room.pendingAction = null;

    if (accept) {
      if (action.type === 'buy_property') {
        const tile = room.board[action.tileIndex];
        if (tile && !tile.ownerId && player.cash >= tile.price) {
          player.cash -= tile.price;
          tile.ownerId = player.id;
          tile.level = 1;
          player.points += 1;
          addLog(room, `🏠 ${player.name} achète ${tile.name} (${tile.price}🪙, +1 PP) !`);
          if (ownsFullGroup(room, player.id, tile.group)) {
            addLog(room, `✨ Monopole ! ${player.name} possède tout le quartier (${tile.group}) : loyers ×1,5 !`);
          }
          emitFx(room, 'buy');
          if (checkPointsVictory(room, player)) {
            broadcastRoomState(room);
            return;
          }
        }
      } else if (action.type === 'upgrade_property') {
        const tile = room.board[action.tileIndex];
        const cost = calcUpgradeCost(tile);
        if (tile && tile.ownerId === player.id && tile.level < 3 && player.cash >= cost) {
          player.cash -= cost;
          tile.level += 1;
          player.points += 1;
          addLog(room, `🔨 ${player.name} améliore ${tile.name} au niveau ${tile.level} (+1 PP) !`);
          emitFx(room, 'buy');
          if (checkPointsVictory(room, player)) {
            broadcastRoomState(room);
            return;
          }
        }
      } else if (action.type === 'buy_prestige') {
        if (player.cash >= PRESTIGE_PRICE) {
          player.cash -= PRESTIGE_PRICE;
          player.points += PRESTIGE_GAIN;
          addLog(room, `👑 ${player.name} achète +${PRESTIGE_GAIN} PP à la Couronne !`);
          emitFx(room, 'jackpot');
          if (checkPointsVictory(room, player)) {
            broadcastRoomState(room);
            return;
          }
        }
      }
    } else {
      addLog(room, `${player.name} passe son tour d'achat.`);
    }

    advanceTurnPhase(room, player);
    broadcastRoomState(room);
  });

  socket.on('play_card', ({ cardId, targetPlayerId, chosenValue }) => {
    const room = getRoomForSocket(socket);
    const player = getActivePlayer(room, socket.id);
    if (!player || room.pendingAction) return;

    const cardIdx = player.hand.findIndex((c) => c.id === cardId);
    if (cardIdx === -1) {
      socket.emit('error_msg', 'Carte introuvable.');
      return;
    }

    const card = player.hand[cardIdx];

    if (card.timing === 'roll' && room.turnPhase !== 'roll') {
      socket.emit('error_msg', 'Cette carte se joue uniquement avant de lancer les dés.');
      return;
    }
    if (card.timing === 'roll' && player.jailed) {
      socket.emit('error_msg', 'Impossible d’utiliser cette carte en Prison.');
      return;
    }

    if (card.type === 'pipe') {
      const steps = Number(chosenValue);
      if (!Number.isInteger(steps) || steps < 1 || steps > 6) {
        socket.emit('error_msg', 'Choisissez un chiffre entre 1 et 6.');
        return;
      }
      player.hand.splice(cardIdx, 1);
      room.discard.push(card);
      addLog(room, `🎯 ${player.name} joue Dé Pipé et avance de ${steps} case${steps > 1 ? 's' : ''} !`);
      executeMovement(room, player, [steps], true);
      broadcastRoomState(room);
      return;
    }

    if (card.type === 'turbo') {
      player.hand.splice(cardIdx, 1);
      room.discard.push(card);
      player.tripleDiceActive = true;
      addLog(room, `🚀 ${player.name} active Sprint 3 Dés pour son prochain lancer !`);
      emitFx(room, 'cash');
      broadcastRoomState(room);
      return;
    }

    if (card.type === 'shield') {
      player.hand.splice(cardIdx, 1);
      room.discard.push(card);
      player.shield = true;
      addLog(room, `🛡️ ${player.name} active un Bouclier !`);
      emitFx(room, 'shield');
      broadcastRoomState(room);
      return;
    }

    if (card.type === 'cash_boost') {
      player.hand.splice(cardIdx, 1);
      room.discard.push(card);
      player.cash += 150;
      addLog(room, `💵 ${player.name} joue Prêt Express (+150🪙) !`);
      emitFx(room, 'cash');
      broadcastRoomState(room);
      return;
    }

    // Cartes ciblées sur un adversaire
    const target = room.players.find((p) => p.id === targetPlayerId && p.id !== player.id);
    if (!target) {
      socket.emit('error_msg', 'Sélectionnez un adversaire valide.');
      return;
    }

    player.hand.splice(cardIdx, 1);
    room.discard.push(card);

    if (card.type === 'steal') {
      if (consumeShield(room, target, `Hold-Up de ${player.name}`)) {
        emitFx(room, 'shield');
      } else {
        const stolen = Math.min(target.cash, 120);
        target.cash -= stolen;
        player.cash += stolen;
        addLog(room, `🕵️ ${player.name} vole ${stolen}🪙 à ${target.name} !`);
        emitFx(room, 'trap');
      }
    } else if (card.type === 'push_back') {
      if (consumeShield(room, target, `Recul de ${player.name}`)) {
        emitFx(room, 'shield');
      } else {
        for (let i = 0; i < 3; i++) {
          target.position = (target.position - 1 + BOARD_LENGTH) % BOARD_LENGTH;
        }
        addLog(room, `⏪ ${player.name} fait reculer ${target.name} de 3 cases !`);
        emitFx(room, 'trap');
      }
    } else if (card.type === 'swap') {
      if (consumeShield(room, target, `Télé-Échange de ${player.name}`)) {
        emitFx(room, 'shield');
      } else {
        const tmp = player.position;
        player.position = target.position;
        target.position = tmp;
        addLog(room, `🔄 ${player.name} échange sa position avec ${target.name} !`);
        emitFx(room, 'teleport');
      }
    }

    broadcastRoomState(room);
  });

  socket.on('end_turn', () => {
    const room = getRoomForSocket(socket);
    const player = getActivePlayer(room, socket.id);
    if (!player || room.turnPhase !== 'after_roll' || room.pendingAction) return;

    player.doubleBonusUsed = false;
    player.pendingExtraRoll = false;
    player.tripleDiceActive = false;

    room.currentTurnIndex = (room.currentTurnIndex + 1) % room.players.length;
    if (room.currentTurnIndex === 0) {
      room.round += 1;
      if (room.round > MAX_ROUNDS) {
        const sorted = [...room.players].sort(
          (a, b) =>
            b.points - a.points ||
            b.cash - a.cash ||
            calcPropertyValue(room, b.id) - calcPropertyValue(room, a.id)
        );
        finishGame(room, sorted[0], `Meilleur score à la fin de la manche ${MAX_ROUNDS}`);
        broadcastRoomState(room);
        return;
      }
    }

    room.turnPhase = 'roll';
    const nextPlayer = room.players[room.currentTurnIndex];
    addLog(room, `👉 Manche ${room.round} — C'est au tour de ${nextPlayer.name} !`);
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

    // Libération des terrains possédés par le joueur parti
    room.board.forEach((tile) => {
      if (tile.ownerId === leaving.id) {
        tile.ownerId = null;
        tile.level = 0;
      }
    });

    if (room.players.length === 0) {
      rooms.delete(room.code);
      return;
    }

    if (room.hostId === socket.id) {
      room.hostId = room.players[0].id;
      addLog(room, `👑 ${room.players[0].name} devient l'hôte.`);
    }

    if (room.status === 'playing') {
      if (room.players.length === 1) {
        finishGame(room, room.players[0], 'Victoire par forfait');
      } else if (idx < room.currentTurnIndex) {
        room.currentTurnIndex -= 1;
      } else if (idx === room.currentTurnIndex) {
        room.currentTurnIndex = room.currentTurnIndex % room.players.length;
        room.pendingAction = null;
        room.turnPhase = 'roll';
        const nextPlayer = room.players[room.currentTurnIndex];
        nextPlayer.doubleBonusUsed = false;
        nextPlayer.pendingExtraRoll = false;
        nextPlayer.tripleDiceActive = false;
        addLog(room, `👉 Tour repris par ${nextPlayer.name}.`);
      }
    }

    broadcastRoomState(room);
  });
});

server.listen(PORT, () => {
  console.log(`HexaCash démarré sur http://localhost:${PORT}`);
});