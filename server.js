const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: "*", methods: ["GET", "POST"] }
});

// ===== LOGGING SYSTEM =====
const COLORS = {
  RESET: '\x1b[0m',
  BRIGHT: '\x1b[1m',
  DIM: '\x1b[2m',
  RED: '\x1b[31m',
  GREEN: '\x1b[32m',
  YELLOW: '\x1b[33m',
  BLUE: '\x1b[34m',
  MAGENTA: '\x1b[35m',
  CYAN: '\x1b[36m',
  WHITE: '\x1b[37m',
  BG_RED: '\x1b[41m',
};

function log(type, message, data = null) {
  const timestamp = new Date().toLocaleTimeString('fr-FR', { hour12: false });
  const date = new Date().toLocaleDateString('fr-FR');
  
  const typeColors = {
    '🌐 CONNECTION': COLORS.CYAN,
    '❌ DISCONNECT': COLORS.RED,
    '🎮 GAME': COLORS.GREEN,
    '👥 PLAYER': COLORS.BLUE,
    '🎲 START': COLORS.MAGENTA,
    '🎭 ROLE': COLORS.MAGENTA,
    '⚔️ ACTION': COLORS.CYAN,
    '⚖️ VOTE': COLORS.YELLOW,
    '💀 DEATH': COLORS.RED,
    '🏆 END': COLORS.GREEN + COLORS.BRIGHT,
    '💬 CHAT': COLORS.WHITE,
    '⚙️ CONFIG': COLORS.CYAN,
    '🎤 VOICE': COLORS.BLUE,
    '⚠️ WARNING': COLORS.YELLOW + COLORS.BRIGHT,
    '❗ ERROR': COLORS.BG_RED + COLORS.WHITE + COLORS.BRIGHT,
    'ℹ️ INFO': COLORS.CYAN,
  };
  
  const color = typeColors[type] || COLORS.WHITE;
  console.log(`${COLORS.DIM}[${date} ${timestamp}]${COLORS.RESET} ${color}${type}${COLORS.RESET} ${message}`);
  
  if (data) {
    console.log(COLORS.DIM + '  └─ ' + JSON.stringify(data, null, 2) + COLORS.RESET);
  }
}

// ===== STORAGE =====
const games = new Map();
const playerSockets = new Map();

// ===== CONSTANTS =====
const PHASES = {
  LOBBY: 'lobby',
  NIGHT: 'night',
  MAYOR_ELECTION: 'mayor_election',
  DEBATE: 'debate',
  VOTE: 'vote',
  END: 'end'
};

const ROLES = {
  VILLAGER: 'villager',
  WEREWOLF: 'werewolf',
  SEER: 'seer',
  WITCH: 'witch',
  HUNTER: 'hunter',
  CUPID: 'cupid',
  LITTLE_GIRL: 'little_girl',
  SAVIOR: 'savior',
  ELDER: 'elder',
  THIEF: 'thief'
};

const TEAMS = {
  VILLAGE: 'village',
  WEREWOLVES: 'werewolves',
  LOVERS: 'lovers'
};

const DEFAULT_ROLE_DISTRIBUTION = {
  6: { werewolf: 2, seer: 1, cupid: 0, witch: 0, hunter: 1, little_girl: 0, savior: 0, elder: 0, villager: 2, thief: 0 },
  7: { werewolf: 2, seer: 1, cupid: 0, witch: 0, hunter: 1, little_girl: 0, savior: 0, elder: 0, villager: 3, thief: 0 },
  8: { werewolf: 2, seer: 1, cupid: 0, witch: 1, hunter: 1, little_girl: 0, savior: 0, elder: 0, villager: 3, thief: 0 },
  9: { werewolf: 2, seer: 1, cupid: 1, witch: 1, hunter: 0, little_girl: 0, savior: 0, elder: 0, villager: 4, thief: 0 },
  10: { werewolf: 2, seer: 1, cupid: 1, witch: 1, hunter: 0, little_girl: 0, savior: 0, elder: 0, villager: 5, thief: 0 },
  11: { werewolf: 2, seer: 1, cupid: 1, witch: 1, hunter: 1, little_girl: 0, savior: 0, elder: 0, villager: 5, thief: 0 },
  12: { werewolf: 3, seer: 1, cupid: 1, witch: 1, hunter: 0, little_girl: 0, savior: 0, elder: 0, villager: 5, thief: 0 },
  13: { werewolf: 3, seer: 1, cupid: 1, witch: 1, hunter: 1, little_girl: 0, savior: 0, elder: 0, villager: 5, thief: 0 },
  14: { werewolf: 3, seer: 1, cupid: 1, witch: 1, hunter: 0, little_girl: 1, savior: 0, elder: 0, villager: 6, thief: 0 },
  15: { werewolf: 3, seer: 1, cupid: 1, witch: 1, hunter: 1, little_girl: 0, savior: 1, elder: 0, villager: 6, thief: 0 },
  16: { werewolf: 3, seer: 1, cupid: 1, witch: 1, hunter: 1, little_girl: 1, savior: 0, elder: 1, villager: 6, thief: 0 },
  17: { werewolf: 4, seer: 1, cupid: 1, witch: 1, hunter: 1, little_girl: 0, savior: 0, elder: 0, villager: 8, thief: 0 },
  18: { werewolf: 4, seer: 1, cupid: 1, witch: 1, hunter: 1, little_girl: 1, savior: 0, elder: 1, villager: 8, thief: 0 }
};

// ===== UTILITY =====
function generateGameCode() {
  return Math.random().toString(36).substring(2, 8).toUpperCase();
}

function generatePlayerId() {
  return Math.random().toString(36).substring(2, 15);
}

function createPlayer(pseudo, socketId) {
  return {
    id: generatePlayerId(),
    pseudo,
    socketId,
    role: null,
    originalRole: null,
    team: TEAMS.VILLAGE,
    alive: true,
    lover: null,
    potions: { life: true, death: true },
    hunterCanShoot: true,
    canVote: true,
    hasActed: false,
    isMayor: false,
    elderImmune: true,
    protected: false,
    caughtByWolves: false
  };
}

function createGame(hostId) {
  return {
    id: generateGameCode(),
    hostId,
    gameMasterId: null,
    players: [],
    phase: PHASES.LOBBY,
    nightCount: 0,
    dayCount: 0,
    nightActions: {},
    dayVotes: {},
    mayorVotes: {},
    lobbyMessages: [],
    chatMessages: [],
    werewolfChat: [],
    deathsThisNight: [],
    winner: null,
    currentNightRole: null,
    nightRolesOrder: [],
    nightRoleIndex: 0,
    thiefCards: [],
    mayorElected: false,
    roleConfig: {
      werewolf: true,
      seer: true,
      witch: true,
      hunter: true,
      cupid: true,
      little_girl: true,
      savior: true,
      elder: true,
      thief: true
    },
    manualGameMaster: false
  };
}

// ===== ROLE ASSIGNMENT =====
function assignRoles(game) {
  const playerCount = game.players.length;
  
  log('🎭 ROLE', `Attribution des rôles pour ${playerCount} joueurs`, { gameId: game.id });
  
  let distribution = DEFAULT_ROLE_DISTRIBUTION[playerCount];
  
  if (!distribution) {
    const nbWolves = Math.max(2, Math.floor(playerCount / 4));
    distribution = {
      werewolf: nbWolves,
      seer: 1, witch: 1, hunter: 1, cupid: 1,
      little_girl: 0, savior: 0, elder: 0, thief: 0,
      villager: playerCount - nbWolves - 4
    };
  }
  
  const roles = [];
  
  // Loups-garous (toujours présents)
  for (let i = 0; i < distribution.werewolf; i++) roles.push(ROLES.WEREWOLF);
  
  // Autres rôles selon configuration
  if (game.roleConfig.seer && distribution.seer > 0) {
    for (let i = 0; i < distribution.seer; i++) roles.push(ROLES.SEER);
  }
  if (game.roleConfig.witch && distribution.witch > 0) {
    for (let i = 0; i < distribution.witch; i++) roles.push(ROLES.WITCH);
  }
  if (game.roleConfig.hunter && distribution.hunter > 0) {
    for (let i = 0; i < distribution.hunter; i++) roles.push(ROLES.HUNTER);
  }
  if (game.roleConfig.cupid && distribution.cupid > 0) {
    for (let i = 0; i < distribution.cupid; i++) roles.push(ROLES.CUPID);
  }
  if (game.roleConfig.little_girl && distribution.little_girl > 0) {
    for (let i = 0; i < distribution.little_girl; i++) roles.push(ROLES.LITTLE_GIRL);
  }
  if (game.roleConfig.savior && distribution.savior > 0) {
    for (let i = 0; i < distribution.savior; i++) roles.push(ROLES.SAVIOR);
  }
  if (game.roleConfig.elder && distribution.elder > 0) {
    for (let i = 0; i < distribution.elder; i++) roles.push(ROLES.ELDER);
  }
  if (game.roleConfig.thief && distribution.thief > 0) {
    for (let i = 0; i < distribution.thief; i++) roles.push(ROLES.THIEF);
  }
  
  // Compléter avec des villageois
  for (let i = 0; i < distribution.villager; i++) roles.push(ROLES.VILLAGER);
  
  while (roles.length < playerCount) {
    roles.push(ROLES.VILLAGER);
  }
  
  // Cartes pour le voleur
  if (game.roleConfig.thief && distribution.thief > 0) {
    roles.push(ROLES.VILLAGER);
    roles.push(ROLES.VILLAGER);
    game.thiefCards = [];
  }
  
  // Mélanger les rôles
  for (let i = roles.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [roles[i], roles[j]] = [roles[j], roles[i]];
  }
  
  // Mettre de côté les cartes du voleur
  if (game.roleConfig.thief && distribution.thief > 0) {
    game.thiefCards.push(roles.pop());
    game.thiefCards.push(roles.pop());
    log('🎭 ROLE', 'Cartes voleur mises de côté', { cards: game.thiefCards });
  }
  
  // Attribuer les rôles aux joueurs
  game.players.forEach((player, index) => {
    player.role = roles[index];
    player.originalRole = roles[index];
    player.team = player.role === ROLES.WEREWOLF ? TEAMS.WEREWOLVES : TEAMS.VILLAGE;
    
    log('🎭 ROLE', `${player.pseudo} → ${player.role}`, { playerId: player.id });
  });
}

// ===== GAME FLOW =====
function startGame(game) {
  log('🎲 START', `Démarrage de la partie ${game.id}`, { playerCount: game.players.length });
  
  assignRoles(game);
  
  // Envoyer les rôles à chaque joueur
  game.players.forEach(player => {
    io.to(player.socketId).emit('role_assigned', {
      role: player.role,
      team: player.team
    });
  });
  
  game.phase = PHASES.NIGHT;
  game.nightCount = 1;
  
  // Déterminer l'ordre des rôles de nuit
  setupNightRoles(game);
  
  // Envoyer l'état de jeu à tous
  broadcastGameState(game);
  
  // Commencer la première nuit
  if (game.manualGameMaster && game.gameMasterId) {
    startManualNight(game);
  } else {
    startNight(game);
  }
}

function setupNightRoles(game) {
  game.nightRolesOrder = [];
  
  // Ordre des rôles de nuit
  const nightRoleOrder = [
    ROLES.THIEF,
    ROLES.CUPID,
    ROLES.SEER,
    ROLES.WEREWOLF,
    ROLES.WITCH,
    ROLES.SAVIOR
  ];
  
  nightRoleOrder.forEach(role => {
    const hasRole = game.players.some(p => p.alive && p.role === role);
    if (hasRole) {
      game.nightRolesOrder.push(role);
    }
  });
  
  log('🎭 ROLE', 'Ordre de nuit établi', { order: game.nightRolesOrder });
}

function startNight(game) {
  log('🌙 NIGHT', `Nuit ${game.nightCount} commence`, { gameId: game.id });
  
  game.phase = PHASES.NIGHT;
  game.nightActions = {};
  game.deathsThisNight = [];
  game.nightRoleIndex = 0;
  
  // Réinitialiser les protections
  game.players.forEach(p => {
    p.protected = false;
    p.hasActed = false;
  });
  
  io.to(game.id).emit('phase_change', {
    phase: PHASES.NIGHT,
    nightCount: game.nightCount,
    message: `🌙 Nuit ${game.nightCount} - Le village s'endort...`
  });
  
  // Commencer le premier rôle
  setTimeout(() => advanceNightRole(game), 3000);
}

function startManualNight(game) {
  log('🌙 NIGHT', `Nuit ${game.nightCount} (mode manuel)`, { gameId: game.id });
  
  game.phase = PHASES.NIGHT;
  game.nightActions = {};
  game.deathsThisNight = [];
  game.nightRoleIndex = 0;
  
  game.players.forEach(p => {
    p.protected = false;
    p.hasActed = false;
  });
  
  io.to(game.id).emit('phase_change', {
    phase: PHASES.NIGHT,
    nightCount: game.nightCount,
    message: `🌙 Nuit ${game.nightCount} - Le MJ contrôle la partie`
  });
  
  const gmSocket = game.players.find(p => p.id === game.gameMasterId)?.socketId;
  if (gmSocket) {
    io.to(gmSocket).emit('gm_message', {
      message: `Commence par appeler les rôles dans l'ordre`,
      currentRole: null
    });
  }
}

function advanceNightRole(game) {
  if (game.nightRoleIndex >= game.nightRolesOrder.length) {
    // Tous les rôles ont joué, résoudre la nuit
    resolveNight(game);
    return;
  }
  
  const currentRole = game.nightRolesOrder[game.nightRoleIndex];
  game.currentNightRole = currentRole;
  
  log('⚔️ ACTION', `Tour de ${currentRole}`, { gameId: game.id });
  
  // Notifier les joueurs concernés
  game.players.forEach(player => {
    if (player.alive && player.role === currentRole) {
      io.to(player.socketId).emit('your_turn', {
        role: currentRole,
        message: getRoleNightMessage(currentRole)
      });
    }
  });
  
  // Timer automatique (30 secondes par rôle)
  setTimeout(() => {
    game.nightRoleIndex++;
    advanceNightRole(game);
  }, 30000);
}

function getRoleNightMessage(role) {
  const messages = {
    [ROLES.THIEF]: '🎭 Voleur, choisis une carte ou garde ton rôle',
    [ROLES.CUPID]: '💘 Cupidon, choisis deux joueurs à lier par l\'amour',
    [ROLES.SEER]: '🔮 Voyante, désigne un joueur pour connaître son rôle',
    [ROLES.WEREWOLF]: '🐺 Loups-Garous, choisissez votre victime',
    [ROLES.WITCH]: '🧪 Sorcière, veux-tu utiliser tes potions ?',
    [ROLES.SAVIOR]: '🛡️ Salvateur, choisis un joueur à protéger'
  };
  return messages[role] || 'C\'est ton tour de jouer';
}

function resolveNight(game) {
  log('🌙 NIGHT', 'Résolution de la nuit', { gameId: game.id });
  
  // Déterminer qui meurt cette nuit
  const werewolfTarget = game.nightActions.werewolf_target;
  
  if (werewolfTarget) {
    const target = game.players.find(p => p.id === werewolfTarget);
    
    if (target && !target.protected) {
      // Vérifier si la sorcière a utilisé la potion de vie
      const savedByWitch = game.nightActions.witch_save === werewolfTarget;
      
      if (!savedByWitch) {
        // Gestion de l'ancien
        if (target.role === ROLES.ELDER && target.elderImmune) {
          target.elderImmune = false;
          log('💀 DEATH', `${target.pseudo} (Ancien) survit grâce à son immunité`);
        } else {
          target.alive = false;
          target.caughtByWolves = true;
          game.deathsThisNight.push(target);
          log('💀 DEATH', `${target.pseudo} tué par les loups`, { role: target.role });
        }
      } else {
        log('⚔️ ACTION', `${target.pseudo} sauvé par la sorcière`);
      }
    }
  }
  
  // Mort par potion de la sorcière
  const witchKill = game.nightActions.witch_kill;
  if (witchKill) {
    const target = game.players.find(p => p.id === witchKill);
    if (target && target.alive) {
      target.alive = false;
      game.deathsThisNight.push(target);
      log('💀 DEATH', `${target.pseudo} empoisonné par la sorcière`, { role: target.role });
    }
  }
  
  // Gérer les amoureux
  game.deathsThisNight.forEach(dead => {
    if (dead.lover) {
      const lover = game.players.find(p => p.id === dead.lover);
      if (lover && lover.alive) {
        lover.alive = false;
        game.deathsThisNight.push(lover);
        log('💀 DEATH', `${lover.pseudo} meurt de chagrin (amoureux)`, { role: lover.role });
      }
    }
  });
  
  // Passer au jour
  startDay(game);
}

function startDay(game) {
  game.phase = PHASES.DEBATE;
  game.dayCount++;
  game.dayVotes = {};
  
  log('☀️ DAY', `Jour ${game.dayCount} commence`, { gameId: game.id });
  
  // Annoncer les morts
  const deathMessages = game.deathsThisNight.map(p => 
    `💀 ${p.pseudo} est mort cette nuit`
  );
  
  io.to(game.id).emit('phase_change', {
    phase: PHASES.DEBATE,
    dayCount: game.dayCount,
    deaths: game.deathsThisNight.map(p => ({ id: p.id, pseudo: p.pseudo, role: p.role })),
    message: deathMessages.length > 0 
      ? deathMessages.join(' | ') 
      : '☀️ Personne n\'est mort cette nuit !'
  });
  
  // Vérifier la victoire
  if (checkVictory(game)) {
    endGame(game);
    return;
  }
  
  // Timer pour débat puis vote
  setTimeout(() => startVote(game), 60000); // 1 minute de débat
}

function startVote(game) {
  game.phase = PHASES.VOTE;
  game.dayVotes = {};
  
  log('⚖️ VOTE', 'Vote du jour commence', { gameId: game.id });
  
  io.to(game.id).emit('phase_change', {
    phase: PHASES.VOTE,
    message: '⚖️ Votez pour éliminer un joueur suspect !'
  });
  
  // Timer pour le vote
  setTimeout(() => resolveVote(game), 45000); // 45 secondes de vote
}

function resolveVote(game) {
  log('⚖️ VOTE', 'Résolution du vote', { votes: game.dayVotes });
  
  const voteCounts = {};
  
  Object.values(game.dayVotes).forEach(targetId => {
    voteCounts[targetId] = (voteCounts[targetId] || 0) + 1;
  });
  
  let maxVotes = 0;
  let eliminatedId = null;
  
  Object.entries(voteCounts).forEach(([targetId, count]) => {
    if (count > maxVotes) {
      maxVotes = count;
      eliminatedId = targetId;
    }
  });
  
  if (eliminatedId) {
    const eliminated = game.players.find(p => p.id === eliminatedId);
    if (eliminated) {
      eliminated.alive = false;
      
      log('💀 DEATH', `${eliminated.pseudo} éliminé par vote`, { 
        role: eliminated.role,
        votes: maxVotes
      });
      
      io.to(game.id).emit('player_eliminated', {
        player: { id: eliminated.id, pseudo: eliminated.pseudo, role: eliminated.role },
        votes: maxVotes
      });
      
      // Chasseur peut tirer
      if (eliminated.role === ROLES.HUNTER && eliminated.hunterCanShoot) {
        io.to(eliminated.socketId).emit('hunter_can_shoot', {
          message: '🏹 Chasseur, tu peux tirer sur un joueur !'
        });
        
        // Attendre 10 secondes pour que le chasseur tire
        setTimeout(() => {
          if (checkVictory(game)) {
            endGame(game);
          } else {
            startNight(game);
            game.nightCount++;
          }
        }, 10000);
        return;
      }
    }
  } else {
    io.to(game.id).emit('system_message', '⚖️ Égalité ! Personne n\'est éliminé.');
  }
  
  // Vérifier la victoire
  if (checkVictory(game)) {
    endGame(game);
  } else {
    startNight(game);
    game.nightCount++;
  }
}

function checkVictory(game) {
  const aliveWolves = game.players.filter(p => p.alive && p.team === TEAMS.WEREWOLVES).length;
  const aliveVillagers = game.players.filter(p => p.alive && p.team === TEAMS.VILLAGE).length;
  
  if (aliveWolves === 0) {
    game.winner = TEAMS.VILLAGE;
    log('🏆 END', 'Victoire du Village !');
    return true;
  }
  
  if (aliveWolves >= aliveVillagers) {
    game.winner = TEAMS.WEREWOLVES;
    log('🏆 END', 'Victoire des Loups-Garous !');
    return true;
  }
  
  return false;
}

function endGame(game) {
  game.phase = PHASES.END;
  
  log('🏆 END', `Partie ${game.id} terminée`, { winner: game.winner });
  
  io.to(game.id).emit('game_end', {
    winner: game.winner,
    players: game.players.map(p => ({
      id: p.id,
      pseudo: p.pseudo,
      role: p.role,
      alive: p.alive,
      team: p.team
    }))
  });
}

function broadcastGameState(game) {
  game.players.forEach(player => {
    const alivePlayers = game.players.filter(p => p.alive).map(p => ({
      id: p.id,
      pseudo: p.pseudo,
      alive: p.alive
    }));
    
    io.to(player.socketId).emit('game_state', {
      phase: game.phase,
      myRole: player.role,
      myTeam: player.team,
      alive: player.alive,
      players: alivePlayers,
      nightCount: game.nightCount,
      dayCount: game.dayCount
    });
  });
}

// ===== SOCKET HANDLERS =====
io.on('connection', (socket) => {
  log('🌐 CONNECTION', 'Nouvelle connexion', { socketId: socket.id });
  
  socket.on('create_game', (data) => {
    try {
      const playerId = generatePlayerId();
      const game = createGame(playerId);
      
      const player = createPlayer(data.pseudo, socket.id);
      player.id = playerId;
      player.isHost = true;
      
      game.players.push(player);
      games.set(game.id, game);
      
      socket.join(game.id);
      playerSockets.set(socket.id, { gameId: game.id, playerId });
      
      log('🎮 GAME', `Partie créée: ${game.id}`, { host: data.pseudo });
      
      socket.emit('game_created', {
        gameCode: game.id,
        playerId,
        isHost: true
      });
      
      io.to(game.id).emit('lobby_update', {
        players: game.players.map(p => ({
          id: p.id,
          pseudo: p.pseudo,
          isHost: p.id === game.hostId
        })),
        gameCode: game.id,
        gameMasterId: game.gameMasterId,
        roleConfig: game.roleConfig
      });
    } catch (error) {
      log('❗ ERROR', 'Erreur create_game', { error: error.message });
      socket.emit('error', { message: 'Erreur lors de la création de la partie' });
    }
  });
  
  socket.on('join_game', (data) => {
    try {
      const game = games.get(data.gameCode.toUpperCase());
      
      if (!game) {
        socket.emit('error', { message: 'Partie introuvable' });
        return;
      }
      
      if (game.phase !== PHASES.LOBBY) {
        socket.emit('error', { message: 'La partie a déjà commencé' });
        return;
      }
      
      if (game.players.length >= 18) {
        socket.emit('error', { message: 'La partie est complète (18 joueurs max)' });
        return;
      }
      
      const player = createPlayer(data.pseudo, socket.id);
      game.players.push(player);
      
      socket.join(game.id);
      playerSockets.set(socket.id, { gameId: game.id, playerId: player.id });
      
      log('👥 PLAYER', `${data.pseudo} rejoint ${game.id}`);
      
      socket.emit('game_joined', {
        gameCode: game.id,
        playerId: player.id,
        isHost: false
      });
      
      io.to(game.id).emit('lobby_update', {
        players: game.players.map(p => ({
          id: p.id,
          pseudo: p.pseudo,
          isHost: p.id === game.hostId
        })),
        gameCode: game.id,
        gameMasterId: game.gameMasterId,
        roleConfig: game.roleConfig
      });
    } catch (error) {
      log('❗ ERROR', 'Erreur join_game', { error: error.message });
      socket.emit('error', { message: 'Erreur lors de la connexion' });
    }
  });
  
  socket.on('toggle_role', (data) => {
    try {
      const playerData = playerSockets.get(socket.id);
      if (!playerData) return;
      
      const game = games.get(playerData.gameId);
      if (!game || game.hostId !== playerData.playerId) return;
      
      if (data.role in game.roleConfig) {
        game.roleConfig[data.role] = data.enabled;
        
        log('⚙️ CONFIG', `Rôle ${data.role}: ${data.enabled ? 'activé' : 'désactivé'}`);
        
        io.to(game.id).emit('lobby_update', {
          players: game.players.map(p => ({
            id: p.id,
            pseudo: p.pseudo,
            isHost: p.id === game.hostId
          })),
          gameCode: game.id,
          gameMasterId: game.gameMasterId,
          roleConfig: game.roleConfig
        });
      }
    } catch (error) {
      log('❗ ERROR', 'Erreur toggle_role', { error: error.message });
    }
  });
  
  socket.on('set_game_master', (data) => {
    try {
      const playerData = playerSockets.get(socket.id);
      if (!playerData) return;
      
      const game = games.get(playerData.gameId);
      if (!game || game.hostId !== playerData.playerId) return;
      
      game.gameMasterId = data.playerId;
      game.manualGameMaster = true;
      
      const gm = game.players.find(p => p.id === data.playerId);
      log('🎭 ROLE', `MJ désigné: ${gm?.pseudo}`, { gameId: game.id });
      
      io.to(game.id).emit('lobby_update', {
        players: game.players.map(p => ({
          id: p.id,
          pseudo: p.pseudo,
          isHost: p.id === game.hostId
        })),
        gameCode: game.id,
        gameMasterId: game.gameMasterId,
        roleConfig: game.roleConfig
      });
    } catch (error) {
      log('❗ ERROR', 'Erreur set_game_master', { error: error.message });
    }
  });
  
  socket.on('remove_game_master', () => {
    try {
      const playerData = playerSockets.get(socket.id);
      if (!playerData) return;
      
      const game = games.get(playerData.gameId);
      if (!game || game.hostId !== playerData.playerId) return;
      
      game.gameMasterId = null;
      game.manualGameMaster = false;
      
      log('🎭 ROLE', 'MJ retiré', { gameId: game.id });
      
      io.to(game.id).emit('lobby_update', {
        players: game.players.map(p => ({
          id: p.id,
          pseudo: p.pseudo,
          isHost: p.id === game.hostId
        })),
        gameCode: game.id,
        gameMasterId: game.gameMasterId,
        roleConfig: game.roleConfig
      });
    } catch (error) {
      log('❗ ERROR', 'Erreur remove_game_master', { error: error.message });
    }
  });
  
  socket.on('send_lobby_message', (data) => {
    try {
      const playerData = playerSockets.get(socket.id);
      if (!playerData) return;
      
      const game = games.get(playerData.gameId);
      if (!game) return;
      
      const player = game.players.find(p => p.id === playerData.playerId);
      
      const msg = {
        pseudo: player.pseudo,
        text: data.message,
        timestamp: Date.now()
      };
      
      log('💬 CHAT', `[LOBBY] ${player.pseudo}: ${data.message}`);
      
      game.lobbyMessages.push(msg);
      io.to(game.id).emit('new_lobby_message', msg);
    } catch (error) {
      log('❗ ERROR', 'Erreur send_lobby_message', { error: error.message });
    }
  });
  
  socket.on('start_game', () => {
    try {
      const playerData = playerSockets.get(socket.id);
      if (!playerData) return;
      
      const game = games.get(playerData.gameId);
      if (!game || game.hostId !== playerData.playerId) return;
      
      if (game.players.length < 6) {
        socket.emit('error', { message: 'Minimum 6 joueurs requis' });
        return;
      }
      
      if (game.players.length > 18) {
        socket.emit('error', { message: 'Maximum 18 joueurs' });
        return;
      }
      
      startGame(game);
    } catch (error) {
      log('❗ ERROR', 'Erreur start_game', { error: error.message });
      socket.emit('error', { message: 'Erreur lors du lancement de la partie' });
    }
  });
  
  socket.on('voice_offer', (data) => {
    log('🎤 VOICE', 'Offre WebRTC', { from: socket.id, to: data.targetSocketId });
    socket.to(data.targetSocketId).emit('voice_offer', {
      offer: data.offer,
      fromSocketId: socket.id
    });
  });
  
  socket.on('voice_answer', (data) => {
    log('🎤 VOICE', 'Réponse WebRTC', { from: socket.id, to: data.targetSocketId });
    socket.to(data.targetSocketId).emit('voice_answer', {
      answer: data.answer,
      fromSocketId: socket.id
    });
  });
  
  socket.on('voice_ice_candidate', (data) => {
    socket.to(data.targetSocketId).emit('voice_ice_candidate', {
      candidate: data.candidate,
      fromSocketId: socket.id
    });
  });
  
  socket.on('disconnect', () => {
    log('❌ DISCONNECT', 'Déconnexion', { socketId: socket.id });
    
    const playerData = playerSockets.get(socket.id);
    if (!playerData) return;
    
    const game = games.get(playerData.gameId);
    if (!game) return;
    
    const player = game.players.find(p => p.id === playerData.playerId);
    
    if (game.phase === PHASES.LOBBY) {
      game.players = game.players.filter(p => p.id !== playerData.playerId);
      
      log('👥 PLAYER', `${player?.pseudo} quitte la partie`);
      
      if (game.players.length === 0) {
        games.delete(game.id);
        log('🎮 GAME', `Partie ${game.id} supprimée (vide)`);
      } else {
        // Si l'hôte part, transférer à un autre joueur
        if (playerData.playerId === game.hostId && game.players.length > 0) {
          game.hostId = game.players[0].id;
          log('👥 PLAYER', `Nouvel hôte: ${game.players[0].pseudo}`);
        }
        
        io.to(game.id).emit('lobby_update', {
          players: game.players.map(p => ({
            id: p.id,
            pseudo: p.pseudo,
            isHost: p.id === game.hostId
          })),
          gameCode: game.id,
          gameMasterId: game.gameMasterId,
          roleConfig: game.roleConfig
        });
      }
    }
    
    playerSockets.delete(socket.id);
  });
});

// ===== HTTP ROUTES =====
app.get('/health', (req, res) => {
  res.json({ 
    status: 'ok', 
    games: games.size,
    players: playerSockets.size
  });
});

app.get('/', (req, res) => {
  res.send(`
    <h1>🐺 Serveur Loup-Garou Ultimate</h1>
    <p>Serveur actif avec ${games.size} partie(s) en cours</p>
    <p>Connecté(s): ${playerSockets.size} joueur(s)</p>
  `);
});

// ===== START SERVER =====
const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log('\n' + '='.repeat(80));
  log('ℹ️ INFO', '🐺 SERVEUR LOUP-GAROU DÉMARRÉ');
  log('ℹ️ INFO', `📡 Port: ${PORT}`);
  log('ℹ️ INFO', `🌐 Serveur accessible sur toutes les interfaces`);
  log('ℹ️ INFO', `🎮 Parties actives: ${games.size}`);
  console.log('='.repeat(80));
  console.log('\n✅ FONCTIONNALITÉS:\n');
  log('ℹ️ INFO', '  • Configuration des rôles personnalisable');
  log('ℹ️ INFO', '  • Chat lobby avant partie');
  log('ℹ️ INFO', '  • Maître du jeu manuel (optionnel)');
  log('ℹ️ INFO', '  • Chat vocal WebRTC peer-to-peer');
  log('ℹ️ INFO', '  • Système de logs détaillés');
  log('ℹ️ INFO', '  • 6-18 joueurs supportés');
  console.log('\n' + '='.repeat(80) + '\n');
});