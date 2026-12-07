/**
 * BEAUTY RACING race simulation: arcade vehicle physics, rival AI, ramming,
 * throwable TNT, traffic, pedestrians, boost pads, combo scoring and the rage meter.
 *
 * The simulation is renderer-agnostic. It owns racer state and emits gameplay
 * events; main.js maps those events onto audio, particles, camera shake and
 * the detached rider / ragdoll animations.
 */

import { TRAFFIC_TYPES } from '../data/tracks.js';

const TWO_PI = Math.PI * 2;
const COMBO_WINDOW = 5.6;
const RAGE_DURATION = 9;
const COUNTDOWN_SECONDS = 3.2;
const INVULN_AFTER_RESPAWN = 3.2;
const BOMB_FUSE = 0.92;
const BOMB_GRAVITY = 20;
const BOMB_BLAST_RADIUS = 7.4;
const BOMB_REGEN_MIN = 6.5;

const RIVAL_STATS = Object.freeze({
  brawler: { maxSpeed: 52.0, accel: 13.6, turnRate: 2.02, grip: 7.5, mass: 300, radius: 1.0 },
  speedster: { maxSpeed: 57.5, accel: 15.2, turnRate: 1.9, grip: 7.1, mass: 250, radius: 0.95 },
  heavy: { maxSpeed: 48.5, accel: 11.6, turnRate: 1.76, grip: 8.2, mass: 980, radius: 1.9 },
  wildcard: { maxSpeed: 54.0, accel: 14.0, turnRate: 1.97, grip: 7.2, mass: 280, radius: 1.0 },
});

const POSITION_BONUS = Object.freeze([6500, 4500, 3200, 2300, 1600, 1100, 800, 600]);

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

function finiteOr(v, fallback = 0) {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function wrapAngle(rad) {
  if (!Number.isFinite(rad)) return 0;
  return ((((rad + Math.PI) % TWO_PI) + TWO_PI) % TWO_PI) - Math.PI;
}

function moveToward(current, target, maxDelta) {
  if (Math.abs(target - current) <= maxDelta) return target;
  return current + Math.sign(target - current) * maxDelta;
}

function gearForSpeed(speedKmh) {
  if (speedKmh < 1) return 'N';
  if (speedKmh < 30) return 'D1';
  if (speedKmh < 60) return 'D2';
  if (speedKmh < 95) return 'D3';
  if (speedKmh < 135) return 'D4';
  if (speedKmh < 180) return 'D5';
  return 'D6';
}

/**
 * @param {object} options
 * @param {object} options.track
 * @param {object} options.path
 * @param {object} options.bike player bike definition from data/tracks.js
 * @param {object} options.trackWorld
 * @param {(type: string, payload?: object) => void} [options.onEvent]
 */
export function createRaceSim({ track, path, bike, vehicle = null, trackWorld, onEvent = null }) {
  const vehicleDef = vehicle || bike;
  const halfWidth = track.width * 0.5;
  const wallLimit = halfWidth + 0.85;
  const emit = (type, payload = {}) => {
    if (onEvent) onEvent(type, payload);
  };

  let phase = 'countdown';
  let countdown = COUNTDOWN_SECONDS;
  let raceTime = 0;
  let simTime = 0;
  let finishOrder = 0;
  let playerResult = null;
  let disposed = false;

  const bombQueue = [];
  let rageQueued = false;
  const bombs = [];
  let nextBombId = 1;
  let countdownThrottle = false;
  let perfectStart = false;
  let perfectStartAwarded = false;
  let lapStartTime = 0;
  let timeWarned = false;

  // ---------------------------------------------------------------------
  // Racer construction
  // ---------------------------------------------------------------------
  const racers = [];

  const player = {
    id: 'player',
    name: '你',
    isPlayer: true,
    kind: vehicleDef.kind,
    vehicleId: vehicleDef.id,
    vehicleName: vehicleDef.name,
    x: 0,
    z: 0,
    yaw: 0,
    vx: 0,
    vz: 0,
    radius: vehicleDef.radius || 0.95,
    mass: vehicleDef.mass,
    maxSpeed: vehicleDef.maxSpeed,
    accel: vehicleDef.accel,
    turnRate: vehicleDef.turnRate,
    grip: vehicleDef.grip,
    ram: vehicleDef.ram,
    blast: vehicleDef.blast || 92,
    color: vehicleDef.color,
    health: vehicleDef.maxHealth || 100,
    maxHealth: vehicleDef.maxHealth || 100,
    nitro: 100,
    healthFlash: 0,
    bombCd: 0,
    bombs: vehicleDef.bombs || 3,
    maxBombs: vehicleDef.bombs || 3,
    bombRegen: Math.max(BOMB_REGEN_MIN, vehicleDef.bombRegen || 8),
    bombRegenTimer: 0,
    wallCd: 0,
    invuln: 0,
    regenTimer: 0,
    stuckTimer: 0,
    stuckNotified: false,
    wipeout: false,
    wipeoutTimer: 0,
    finished: false,
    finishTime: null,
    ko: false,
    lap: 0,
    s: 0,
    prevS: 0,
    progress: 0,
    position: 1,
    wheelSpin: 0,
    lean: 0,
    steerVis: 0,
    boosting: false,
    speedKmh: 0,
    gear: 'N',
    offroad: false,
    boostPadCd: 0,
    active: true,
    proj: { x: 0, z: 0, s: 0, side: 0, rx: 0, rz: 0, tx: 0, tz: 1, heading: 0, curv: 0, dist: 0 },
  };

  const rivalCount = track.rivals.length;
  for (let i = 0; i < rivalCount; i += 1) {
    const def = track.rivals[i];
    const stats = RIVAL_STATS[def.type] || RIVAL_STATS.brawler;
    const isHeavy = def.type === 'heavy';
    racers.push({
      id: `rival_${i}`,
      name: def.name,
      isPlayer: false,
      kind: isHeavy ? 'car' : 'bike',
      type: def.type,
      x: 0,
      z: 0,
      yaw: 0,
      vx: 0,
      vz: 0,
      radius: stats.radius,
      mass: stats.mass,
      maxSpeed: stats.maxSpeed * clamp(def.skill || 1, 0.85, 1.15),
      accel: stats.accel,
      turnRate: stats.turnRate,
      grip: stats.grip,
      ram: isHeavy ? 1.5 : 1.0,
      color: def.color || '#f43f5e',
      bikeKind: def.bike,
      health: isHeavy ? 165 : 100,
      maxHealth: isHeavy ? 165 : 100,
      healthFlash: 0,
      wallCd: 0,
      invuln: 0,
      wipeout: false,
      wipeoutTimer: 0,
      finished: false,
      finishTime: null,
      ko: false,
      koByPlayer: false,
      playerHit: false,
      autoReviveTimer: 0,
      koTimer: 0,
      lap: 0,
      s: 0,
      prevS: 0,
      progress: 0,
      position: 1,
      wheelSpin: 0,
      lean: 0,
      steerVis: 0,
      boosting: false,
      speedKmh: 0,
      gear: 'N',
      offroad: false,
      boostPadCd: 0,
      active: true,
      proj: { x: 0, z: 0, s: 0, side: 0, rx: 0, rz: 0, tx: 0, tz: 1, heading: 0, curv: 0, dist: 0 },
      ai: {
        lane: (i % 2 === 0 ? 1 : -1) * halfWidth * 0.24,
        baseLane: (i % 2 === 0 ? 1 : -1) * halfWidth * 0.24,
        phase: Math.random() * TWO_PI,
        aggression: clamp(finiteOr(def.aggression, 0.6), 0, 1),
        skill: clamp(finiteOr(def.skill, 1), 0.85, 1.15),
        targetSpeed: 0,
        stuckTimer: 0,
      },
    });
  }

  // Start grid: rivals ahead, player at the back of the pack.
  // Rivals line up ahead; the player starts at the back and has to fight through.
  const grid = [...racers, player];
  const startS = path.length - 14;
  for (let i = 0; i < grid.length; i += 1) {
    const r = grid[i];
    const row = Math.floor(i / 2);
    const side = i % 2 === 0 ? -1 : 1;
    const s = startS - row * 7 - (i % 2) * 1.5;
    const p = path.getSample(s);
    const lane = side * halfWidth * 0.22;
    r.x = p.x - p.tz * lane;
    r.z = p.z + p.tx * lane;
    r.yaw = p.heading;
    r.s = p.s;
    r.prevS = p.s;
    r.progress = p.s;
    r.proj.side = lane;
    r.proj.x = p.x;
    r.proj.z = p.z;
    r.proj.tx = p.tx;
    r.proj.tz = p.tz;
    r.proj.heading = p.heading;
    r.wheelSpin = Math.random() * TWO_PI;
  }

  // ---------------------------------------------------------------------
  // Traffic
  // ---------------------------------------------------------------------
  const traffic = [];
  const trafficTarget = Math.max(9, Math.round(track.traffic * 1.5) + 4);
  let trafficSeq = 0;
  let trafficSpawnTimer = 0;

  function pickTrafficType() {
    let total = 0;
    for (let i = 0; i < TRAFFIC_TYPES.length; i += 1) total += TRAFFIC_TYPES[i].weight;
    let roll = Math.random() * total;
    for (let i = 0; i < TRAFFIC_TYPES.length; i += 1) {
      roll -= TRAFFIC_TYPES[i].weight;
      if (roll <= 0) return TRAFFIC_TYPES[i];
    }
    return TRAFFIC_TYPES[0];
  }

  function spawnTraffic(initial = false, forcedS = null) {
    const type = pickTrafficType();
    let s;
    if (forcedS !== null) {
      s = forcedS;
    } else if (initial) {
      // Seed the road ahead of the grid with a varied traffic jam.
      const spread = (traffic.length + 0.5) / trafficTarget;
      s = (player.s + 70 + spread * 300 + (Math.random() - 0.5) * 35 + path.length) % path.length;
    } else {
      // Refresh ahead of the pack so the road never empties out.
      s = (player.s + 90 + Math.random() * 260) % path.length;
    }
    if (initial) {
      const behind = (player.s - s + path.length) % path.length;
      if (behind < 55) s = (s + 85) % path.length;
    }
    const p = path.getSample(s);
    const lane = (Math.random() * 2 - 1) * halfWidth * 0.52;
    const speed = type.speedMin + Math.random() * (type.speedMax - type.speedMin);
    const t = {
      id: `traffic_${trafficSeq}`,
      typeId: type.id,
      name: type.name,
      kind: type.kind,
      mass: type.mass,
      radius: type.radius,
      maxHealth: type.health,
      health: type.health,
      x: p.x - p.tz * lane,
      z: p.z + p.tx * lane,
      yaw: p.heading,
      s,
      lane,
      speed,
      vx: Math.sin(p.heading) * speed,
      vz: Math.cos(p.heading) * speed,
      color: type.colors[Math.floor(Math.random() * type.colors.length)],
      accent: Math.random() > 0.5 ? '#f59e0b' : '#e2e8f0',
      wheelSpin: Math.random() * TWO_PI,
      hitCd: 0,
      knocked: 0,
      nearCd: 0,
      destroyed: false,
      knockVx: 0,
      knockVz: 0,
      knockSpin: 0,
      airY: 0,
      airVY: 0,
      tumble: 0,
      tumbleV: 0,
      offX: 0,
      offZ: 0,
      offVx: 0,
      offVz: 0,
      removeTimer: 0,
    };
    trafficSeq += 1;
    traffic.push(t);
    return t;
  }

  for (let i = 0; i < trafficTarget; i += 1) spawnTraffic(true);

  // ---------------------------------------------------------------------
  // Pedestrians
  // ---------------------------------------------------------------------
  const peds = [];
  const pedCount = Math.round(18 * clamp(track.pedDensity, 0.2, 1.6));
  for (let i = 0; i < pedCount; i += 1) {
    peds.push({
      id: `ped_${i}`,
      // Offset the crowd so nobody walks through the starting grid.
      // Keep the starting grid and its first 80 m clear of pedestrians.
      s: (player.s + 80 + (path.length - 160) * ((i + 0.4 + Math.random() * 0.4) / pedCount)) % path.length,
      lateral: (Math.random() * 2 - 1) * (halfWidth + 3),
      dir: Math.random() > 0.5 ? 1 : -1,
      speed: 1.1 + Math.random() * 1.1,
      walkPhase: Math.random() * TWO_PI,
      active: true,
      respawn: 0,
      ragdoll: false,
      ragdollTimer: 0,
      x: 0,
      z: 0,
      y: 0,
      vx: 0,
      vz: 0,
      vy: 0,
      rot: 0,
      rotVel: 0,
      index: i,
    });
    updatePedPosition(peds[i]);
  }

  // ---------------------------------------------------------------------
  // Scoring state
  // ---------------------------------------------------------------------
  const scoring = {
    score: 0,
    combo: 0,
    comboMult: 1,
    comboTimer: 0,
    bestCombo: 1,
    kos: 0,
    pedsHit: 0,
    rams: 0,
    bombsThrown: 0,
    bombHits: 0,
    nearMisses: 0,
    topSpeed: 0,
    feed: [],
    feedId: 1,
    cash: 0,
  };

  const rage = {
    value: 0,
    active: false,
    timer: 0,
  };

  const stats = {
    bombsThrown: 0,
    bombHits: 0,
    bombKos: 0,
    multiBombs: 0,
    rams: 0,
    peds: 0,
    traffic: 0,
    nearMisses: 0,
    wipeouts: 0,
    damageDealt: 0,
    damageTaken: 0,
    boostPads: 0,
    perfectStart: false,
    lapTimes: [],
    bestLap: null,
  };

  const hitCooldowns = new Map();

  // ---------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------
  function updatePedPosition(ped) {
    const p = path.getSample(ped.s);
    const rx = -p.tz;
    const rz = p.tx;
    ped.x = p.x + rx * ped.lateral;
    ped.z = p.z + rz * ped.lateral;
  }

  function pushFeed(text, tone = 'trick', points = 0) {
    const clean = String(text || '').trim();
    if (!clean) return;
    scoring.feed.unshift({
      id: scoring.feedId,
      text: clean,
      tone,
      points,
      age: 0,
      ttl: 4.8,
    });
    scoring.feedId += 1;
    while (scoring.feed.length > 5) scoring.feed.pop();
  }

  function addRage(amount) {
    if (rage.active) return;
    rage.value = clamp(rage.value + amount, 0, 100);
  }

  function addScore(basePoints, label, tone = 'trick', rageGain = 0) {
    if (!(basePoints > 0)) return;
    scoring.combo += 1;
    scoring.comboMult = clamp(1 + scoring.combo * 0.18, 1, 5);
    scoring.comboTimer = COMBO_WINDOW;
    scoring.bestCombo = Math.max(scoring.bestCombo, scoring.comboMult);
    const gained = Math.round(basePoints * scoring.comboMult);
    scoring.score += gained;
    if (label) pushFeed(label, tone, gained);
    if (rageGain > 0) addRage(rageGain);
    if (scoring.combo >= 3 && scoring.combo % 3 === 0) {
      const bonus = Math.round(80 * scoring.comboMult);
      scoring.score += bonus;
      pushFeed(`连击 x${scoring.combo} · 暴走 +${bonus}`, 'combo', bonus);
      addRage(4);
    }
  }

  function damagePlayer(amount, source = 'impact') {
    if (player.wipeout || player.finished) return;
    if (player.invuln > 0) return;
    const dmg = Math.max(0, finiteOr(amount, 0));
    if (dmg <= 0) return;
    player.health = Math.max(0, player.health - dmg);
    player.healthFlash = 0.45;
    player.regenTimer = 0;
    stats.damageTaken += dmg;
    emit('playerDamage', { amount: dmg, source, health: player.health });
    if (player.health <= 0) {
      startPlayerWipeout();
    }
  }

  function damageRival(rival, amount, source) {
    if (!rival || rival.ko || rival.finished) return false;
    const dmg = Math.max(0, finiteOr(amount, 0));
    rival.health = Math.max(0, rival.health - dmg);
    rival.healthFlash = 0.4;
    if (source === 'ram' || source === 'bomb') rival.playerHit = true;
    emit('rivalDamage', { rival, amount: dmg, source });
    if (rival.health <= 0) {
      knockOutRival(rival, source);
      return true;
    }
    return false;
  }

  function knockOutRival(rival, source = 'hit') {
    if (rival.ko) return;
    rival.ko = true;
    rival.koByPlayer = source === 'ram' || source === 'bomb';
    // Bikes taken out purely by random traffic / other AI, with no player
    // involvement, come back so they can be earned for the all-clear.
    rival.autoReviveTimer = (!rival.koByPlayer && !rival.playerHit && rival.kind !== 'car')
      ? 2.4 + Math.random() * 1.2
      : 0;
    rival.koTimer = 0;
    rival.health = 0;
    rival.finished = false;
    rival.vx *= 0.25;
    rival.vz *= 0.25;
    scoring.kos += 1;
    if (source === 'bomb') stats.bombKos += 1;
    const before = scoring.score;
    addScore(650, `击倒 ${rival.name}！`, 'ko', 26);
    const gained = scoring.score - before;
    emit('ko', {
      rival,
      x: rival.x,
      z: rival.z,
      vx: rival.vx,
      vz: rival.vz,
      source,
      points: gained,
    });
  }

  function reviveRival(rival) {
    if (!rival || !rival.ko) return;
    const oldS = rival.s;
    const newS = (oldS + 22 + Math.random() * 38) % path.length;
    if (newS < oldS) rival.lap += 1;
    const p = path.getSample(newS);
    const lane = (Math.random() * 2 - 1) * halfWidth * 0.3;
    rival.ko = false;
    rival.finished = false;
    rival.koByPlayer = false;
    rival.playerHit = false;
    rival.autoReviveTimer = 0;
    rival.koTimer = 0;
    rival.health = rival.maxHealth;
    rival.healthFlash = 0;
    rival.wipeout = false;
    rival.wipeoutTimer = 0;
    rival.invuln = 2.4;
    rival.s = newS;
    rival.prevS = newS;
    rival.lap = Math.max(0, rival.lap);
    rival.progress = newS;
    rival.x = p.x - p.tz * lane;
    rival.z = p.z + p.tx * lane;
    rival.yaw = p.heading;
    rival.vx = 0;
    rival.vz = 0;
    rival.speedKmh = 0;
    rival.steerVis = 0;
    rival.lean = 0;
    rival.wheelSpin = 0;
    rival.ai.stuckTimer = 0;
    emit('rivalRevive', {
      rival,
      name: rival.name,
      x: rival.x,
      z: rival.z,
    });
  }

  function startPlayerWipeout() {
    if (player.wipeout) return;
    player.wipeout = true;
    player.wipeoutTimer = 2.8;
    stats.wipeouts += 1;
    player.health = 0;
    player.invuln = 0;
    player.vx *= 0.25;
    player.vz *= 0.25;
    scoring.combo = 0;
    scoring.comboMult = 1;
    scoring.comboTimer = 0;
    emit('wipeout', {
      x: player.x,
      z: player.z,
      vx: player.vx,
      vz: player.vz,
      yaw: player.yaw,
    });
  }

  function respawnPlayer() {
    const s = player.s;
    const p = path.getSample(s);
    player.x = p.x;
    player.z = p.z;
    player.yaw = p.heading;
    player.vx = 0;
    player.vz = 0;
    player.health = Math.max(player.maxHealth * 0.55, player.health);
    player.nitro = Math.max(45, player.nitro);
    player.wipeout = false;
    player.wipeoutTimer = 0;
    player.invuln = INVULN_AFTER_RESPAWN;
    player.regenTimer = 0;
    player.prevS = p.s;
    player.s = p.s;
    player.lap = Math.max(0, player.lap);
    emit('respawn', {});
  }

  // ---------------------------------------------------------------------
  // Core driving integrator
  // ---------------------------------------------------------------------
  function stepRacer(r, dt, controls) {
    if (r.finished && !r.isPlayer) {
      // Finished rivals coast gently out of the racing line.
      r.vx *= Math.exp(-1.8 * dt);
      r.vz *= Math.exp(-1.8 * dt);
    }

    const fwdX = Math.sin(r.yaw);
    const fwdZ = Math.cos(r.yaw);
    const rightX = Math.cos(r.yaw);
    const rightZ = -Math.sin(r.yaw);
    let fwdSpeed = r.vx * fwdX + r.vz * fwdZ;
    let latSpeed = r.vx * rightX + r.vz * rightZ;

    const offroad = Math.abs(r.proj.side) > halfWidth - 0.4;
    r.offroad = offroad;
    const isRage = r.isPlayer && rage.active;
    const maxSpeed = r.maxSpeed * (isRage ? 1.14 : 1) * (offroad ? 0.52 : 1);
    const accel = r.accel * (isRage ? 1.2 : 1) * (offroad ? 0.55 : 1);
    const grip = offroad ? r.grip * 0.42 : r.grip;

    // Throttle / brake / reverse (keyboard = 1, mobile joystick = analog).
    const throttleAmount = controls.throttle === true ? 1 : clamp(finiteOr(controls.throttle, 0), 0, 1);
    const brakeAmount = controls.brake === true ? 1 : clamp(finiteOr(controls.brake, 0), 0, 1);
    const throttleActive = throttleAmount > 0.04;
    const brakeActive = brakeAmount > 0.04;
    if (throttleActive) {
      fwdSpeed += accel * dt * throttleAmount;
    }
    if (brakeActive) {
      if (fwdSpeed > 0.8) fwdSpeed -= accel * 1.55 * dt * brakeAmount;
      else fwdSpeed = Math.max(-9, fwdSpeed - accel * 0.62 * dt * brakeAmount);
    }
    if (!throttleActive && !brakeActive) {
      fwdSpeed *= Math.exp(-0.16 * dt);
    }

    // Nitro.
    if (r.isPlayer) {
      if (controls.boost && (rage.active || player.nitro > 0.6)) {
        player.boosting = true;
        fwdSpeed += accel * 1.05 * dt;
        if (!rage.active) player.nitro = Math.max(0, player.nitro - 27 * dt);
      } else {
        player.boosting = false;
        if (!rage.active) player.nitro = Math.min(100, player.nitro + 7.5 * dt);
      }
    } else if (controls.boost) {
      r.boosting = true;
      fwdSpeed += accel * 0.55 * dt;
    }

    // Lateral grip.
    const gripFactor = Math.exp(-grip * dt);
    latSpeed *= gripFactor;

    // Drag + speed limit.
    const drag = Math.exp(-(offroad ? 0.75 : 0.11) * dt);
    fwdSpeed *= drag;
    if (fwdSpeed > maxSpeed) {
      fwdSpeed = moveToward(fwdSpeed, maxSpeed, 18 * dt + (fwdSpeed - maxSpeed) * 0.5);
    }

    // Steering: stronger at speed, slightly reduced at top speed.
    const absSpeed = Math.abs(fwdSpeed);
    const speedRatio = clamp(absSpeed / Math.max(1, r.maxSpeed), 0, 1);
    const steerAuthority = (0.38 + 0.62 * clamp(absSpeed / 16, 0, 1)) * (1 - 0.38 * speedRatio);
    const steer = clamp(finiteOr(controls.steer, 0), -1, 1);
    const turn = r.turnRate * steerAuthority * (offroad ? 0.72 : 1);
    r.yaw += steer * turn * dt * (fwdSpeed < -0.5 ? -1 : 1);
    r.steerVis = moveToward(r.steerVis, steer, dt * 7);

    // Recompose the velocity in the new heading.
    const nfX = Math.sin(r.yaw);
    const nfZ = Math.cos(r.yaw);
    const nrX = Math.cos(r.yaw);
    const nrZ = -Math.sin(r.yaw);
    r.vx = nfX * fwdSpeed + nrX * latSpeed;
    r.vz = nfZ * fwdSpeed + nrZ * latSpeed;

    // Integrate.
    r.x += r.vx * dt;
    r.z += r.vz * dt;

    // Lap / progress bookkeeping BEFORE the wall clamp so respawns stay sane.
    r.proj = path.project(r.x, r.z);
    const p = r.proj;
    r.s = p.s;

    if (r.prevS > path.length * 0.75 && r.s < path.length * 0.25) {
      r.lap += 1;
      if (r.isPlayer) {
        emit('lap', { lap: Math.min(r.lap, track.laps), total: track.laps });
        const lapTime = raceTime - lapStartTime;
        lapStartTime = raceTime;
        if (r.lap > 1) {
          stats.lapTimes.push(lapTime);
          stats.bestLap = stats.bestLap === null ? lapTime : Math.min(stats.bestLap, lapTime);
        }
      }
    } else if (r.prevS < path.length * 0.25 && r.s > path.length * 0.75) {
      r.lap = Math.max(0, r.lap - 1);
    }
    r.prevS = r.s;
    r.progress = r.lap * path.length + r.s;

    // Guardrails.
    if (Math.abs(p.side) > wallLimit) {
      const sign = Math.sign(p.side) || 1;
      const rx = p.rx;
      const rz = p.rz;
      r.x = p.x + rx * sign * wallLimit;
      r.z = p.z + rz * sign * wallLimit;
      const outSpeed = r.vx * rx * sign + r.vz * rz * sign;
      if (outSpeed > 0) {
        r.vx -= rx * sign * outSpeed * 1.12;
        r.vz -= rz * sign * outSpeed * 1.12;
      }
      const impact = Math.abs(outSpeed);
      if (impact > 4 && r.wallCd <= 0) {
        r.wallCd = 0.45;
        const dmg = clamp((impact - 6) * 0.95, 2, 20);
        if (r.isPlayer) {
          damagePlayer(dmg, 'wall');
          addRage(3);
          emit('wallHit', { x: r.x, z: r.z, impact, dmg });
        } else {
          damageRival(r, dmg * 0.55, 'wall');
        }
      }
      // Scrub a little speed on contact.
      r.vx *= 0.94;
      r.vz *= 0.94;
    }

    // Wheel spin + lean for rendering.
    r.wheelSpin = (r.wheelSpin + (fwdSpeed / 0.35) * dt) % TWO_PI;
    const leanTarget = -steer * clamp(absSpeed / 18, 0.15, 1) * 0.5 - latSpeed * 0.012;
    r.lean += (leanTarget - r.lean) * Math.min(1, dt * 9);
    r.speedKmh = Math.abs(fwdSpeed) * 3.6;
    r.gear = gearForSpeed(r.speedKmh);
    if (r.isPlayer) {
      scoring.topSpeed = Math.max(scoring.topSpeed, r.speedKmh);
      // Soft speed readout clamp.
      if (r.speedKmh > 320) r.speedKmh = 320;
    }

    // Boost pads.
    if (r.boostPadCd <= 0) {
      for (let i = 0; i < trackWorld.boostPads.length; i += 1) {
        const pad = trackWorld.boostPads[i];
        const ds = Math.abs(r.s - pad.s);
        const wrapped = Math.min(ds, path.length - ds);
        if (wrapped < 4.5 && Math.abs(p.side) < halfWidth) {
          r.boostPadCd = 2.2;
          if (r.isPlayer) {
            player.nitro = Math.min(100, player.nitro + 38);
            player.bombs = Math.min(player.maxBombs, player.bombs + 1);
            stats.boostPads += 1;
            addScore(60, '冲上氮气带！', 'boost', 2);
            emit('boostPad', { index: i, x: pad.x, z: pad.z, bombs: player.bombs });
          } else {
            r.boosting = true;
          }
          break;
        }
      }
    }
  }

  // ---------------------------------------------------------------------
  // AI
  // ---------------------------------------------------------------------
  function rivalControls(r, dt) {
    if (r.ko) return { throttle: false, brake: true, steer: 0, boost: false };
    if (r.finished) return { throttle: true, brake: false, steer: 0, boost: false };

    const p = r.proj;
    const fs = Math.hypot(r.vx, r.vz);
    const look = 14 + fs * 0.55;
    const ahead = path.getSample(r.s + look);
    const curv = Math.abs(ahead.curv);
    const cornerSpeed = Math.sqrt(15.5 / Math.max(0.0025, curv));
    let target = clamp(cornerSpeed, 17, r.maxSpeed) * r.ai.skill;

    // Mild rubber banding keeps the pack around the player without cheating.
    const gap = player.progress - r.progress;
    if (gap > 90) target *= 1.06;
    else if (gap < -120) target *= 0.94;

    if (r.health < r.maxHealth * 0.4) target *= 0.93;

    // Lane selection: drift over for traffic and line up beside the player.
    let lane = r.ai.baseLane;
    const oscillate = Math.sin(simTime * 0.7 + r.ai.phase) * halfWidth * 0.16;
    if (r.type === 'wildcard') lane += oscillate;
    if (r.type === 'brawler' && Math.abs(gap) < 45) {
      const playerLane = player.proj.side;
      lane += clamp(playerLane - lane, -halfWidth * 0.4, halfWidth * 0.4) * 0.55;
    }
    for (let i = 0; i < traffic.length; i += 1) {
      const t = traffic[i];
      const ds = t.s - r.s;
      const wrapped = ((ds % path.length) + path.length) % path.length;
      if (wrapped > 2 && wrapped < 34 && Math.abs(t.lane - lane) < 3.2) {
        lane = t.lane > 0 ? t.lane - 4.2 : t.lane + 4.2;
        break;
      }
    }
    lane = clamp(lane, -halfWidth + 1.6, halfWidth - 1.6);

    // Aim at a look-ahead point on the chosen lane.
    const ax = ahead.x - ahead.tz * lane;
    const az = ahead.z + ahead.tx * lane;
    const desiredYaw = Math.atan2(ax - r.x, az - r.z);
    let err = wrapAngle(desiredYaw - r.yaw);
    if (Math.abs(err) > 1.2) {
      // Recovery: if pointing the wrong way, turn hard and brake a little.
      err = Math.sign(err) * 1.2;
    }
    const steer = clamp(err * 2.1, -1, 1);

    const fwdSpeed = r.vx * Math.sin(r.yaw) + r.vz * Math.cos(r.yaw);
    const throttle = fwdSpeed < target * 1.01;
    const brake = fwdSpeed > target * 1.14;
    const boost = fwdSpeed < target * 0.92 && r.type === 'speedster';

    return { throttle, brake, steer, boost };
  }

  // ---------------------------------------------------------------------
  // Player TNT
  // ---------------------------------------------------------------------
  function findBombTarget(direction) {
    const fwdX = Math.sin(player.yaw);
    const fwdZ = Math.cos(player.yaw);
    const leftX = Math.cos(player.yaw);
    const leftZ = -Math.sin(player.yaw);
    let best = null;
    let bestScore = Infinity;

    const consider = (x, z, vx, vz, y, type, label) => {
      const dx = x - player.x;
      const dz = z - player.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.8 || dist > 44) return;
      const fwd = (dx * fwdX + dz * fwdZ) / dist;
      const left = (dx * leftX + dz * leftZ) / dist;
      if (direction === 'left' && left < 0.18) return;
      if (direction === 'right' && left > -0.18) return;
      if (direction === 'auto' && fwd < -0.05) return;
      const priority = type === 'racer' ? 0 : (type === 'traffic' ? 8 : 28);
      let score = dist + priority;
      if (direction === 'auto') score -= fwd * 7;
      if (score < bestScore) {
        bestScore = score;
        best = { x, z, vx, vz, y, type, label, dist };
      }
    };

    for (let i = 0; i < racers.length; i += 1) {
      const r = racers[i];
      if (r.ko || r.finished) continue;
      consider(r.x, r.z, r.vx, r.vz, 0.85, 'racer', r.name);
    }
    for (let i = 0; i < traffic.length; i += 1) {
      const t = traffic[i];
      if (t.destroyed) continue;
      consider(t.x, t.z, t.vx || 0, t.vz || 0, 0.8, 'traffic', t.name);
    }
    for (let i = 0; i < peds.length; i += 1) {
      const ped = peds[i];
      if (!ped.active || ped.ragdoll) continue;
      consider(ped.x, ped.z, 0, 0, 0.75, 'ped', '路人');
    }
    return best;
  }

  function performBombThrow(direction = 'auto') {
    if (phase !== 'racing' || player.wipeout || player.finished) return;
    if (player.bombCd > 0) return;
    if (player.bombs <= 0) {
      emit('bombEmpty', { bombs: 0 });
      return;
    }
    player.bombs -= 1;
    player.bombCd = 0.55;
    scoring.bombsThrown += 1;
    stats.bombsThrown += 1;

    const fwdX = Math.sin(player.yaw);
    const fwdZ = Math.cos(player.yaw);
    const leftX = Math.cos(player.yaw);
    const leftZ = -Math.sin(player.yaw);
    const target = direction === 'forward' ? null : findBombTarget(direction);

    let aimX;
    let aimZ;
    let aimY = 0.9;
    let targetType = 'fixed';
    if (target) {
      const lead = BOMB_FUSE * 0.9;
      aimX = target.x + target.vx * lead;
      aimZ = target.z + target.vz * lead;
      aimY = target.y;
      targetType = target.type;
    } else {
      const dist = direction === 'auto' ? 22 : (direction === 'forward' ? 27 : 16);
      const side = direction === 'left' ? 1 : (direction === 'right' ? -1 : 0);
      aimX = player.x + fwdX * dist + leftX * side * 0.9;
      aimZ = player.z + fwdZ * dist + leftZ * side * 0.9;
    }

    const isCar = player.kind === 'car';
    const sideOffset = direction === 'left' ? 0.95 : (direction === 'right' ? -0.95 : 0);
    const forwardOffset = isCar ? Math.max(2.0, player.radius * 1.2) : 1.25;
    const sx = player.x + fwdX * forwardOffset + leftX * sideOffset;
    const sz = player.z + fwdZ * forwardOffset + leftZ * sideOffset;
    const sy = isCar ? 1.35 : 1.0;
    const t = BOMB_FUSE;
    const vx = (aimX - sx) / t;
    const vz = (aimZ - sz) / t;
    const vy = (aimY - sy + 0.5 * BOMB_GRAVITY * t * t) / t;

    const bomb = {
      id: nextBombId,
      x: sx,
      y: sy,
      z: sz,
      vx,
      vy,
      vz,
      fuse: t,
      radius: BOMB_BLAST_RADIUS + 0.6 + (isCar ? 0.5 : 0),
      blast: player.blast,
    };
    nextBombId += 1;
    bombs.push(bomb);
    emit('bombSpawn', {
      id: bomb.id,
      x: bomb.x,
      y: bomb.y,
      z: bomb.z,
      targetType,
      bombsLeft: player.bombs,
      startX: sx,
      startZ: sz,
      aimX,
      aimZ,
      playerX: player.x,
      playerZ: player.z,
    });
  }

  function explodeBomb(bomb) {
    const radius = bomb.radius || BOMB_BLAST_RADIUS;
    const rageMult = rage.active ? 1.55 : 1;
    const blast = (bomb.blast || player.blast) * 1.4 * rageMult;
    let hitCount = 0;
    let totalDamage = 0;
    let kos = 0;
    let pedHits = 0;
    let trafficHits = 0;

    for (let i = 0; i < racers.length; i += 1) {
      const r = racers[i];
      if (r.ko || r.finished) continue;
      const dx = r.x - bomb.x;
      const dz = r.z - bomb.z;
      const dist = Math.hypot(dx, dz);
      if (dist > radius) continue;
      const falloff = 1 - dist / radius;
      const nx = dist > 1e-4 ? dx / dist : 0;
      const nz = dist > 1e-4 ? dz / dist : 1;
      const dmg = blast * falloff;
      const beforeHealth = r.health;
      r.vx += nx * (16 + falloff * 20);
      r.vz += nz * (16 + falloff * 20);
      r.yaw += (Math.random() - 0.5) * 0.25;
      stats.damageDealt += Math.min(dmg, beforeHealth);
      if (damageRival(r, dmg, 'bomb')) kos += 1;
      hitCount += 1;
      totalDamage += dmg;
    }

    for (let i = 0; i < peds.length; i += 1) {
      const ped = peds[i];
      if (!ped.active || ped.ragdoll) continue;
      const dx = ped.x - bomb.x;
      const dz = ped.z - bomb.z;
      const dist = Math.hypot(dx, dz);
      if (dist > radius + 1.2) continue;
      const nx = dist > 1e-4 ? dx / dist : 0;
      const nz = dist > 1e-4 ? dz / dist : 1;
      const falloff = Math.max(0.25, 1 - dist / (radius + 1.2));
      ped.ragdoll = true;
      ped.ragdollTimer = 3.8;
      ped.active = false;
      ped.y = 0.3;
      ped.vx = nx * (14 + falloff * 16) + player.vx * 0.25;
      ped.vz = nz * (14 + falloff * 16) + player.vz * 0.25;
      ped.vy = 9 + falloff * 8;
      ped.rotVel = (Math.random() > 0.5 ? 1 : -1) * (7 + falloff * 8);
      pedHits += 1;
      scoring.pedsHit += 1;
      stats.peds += 1;
    }

    for (let i = 0; i < traffic.length; i += 1) {
      const t = traffic[i];
      if (t.destroyed) continue;
      const dx = t.x - bomb.x;
      const dz = t.z - bomb.z;
      const dist = Math.hypot(dx, dz);
      if (dist > radius + 1.8) continue;
      const nx = dist > 1e-4 ? dx / dist : 0;
      const nz = dist > 1e-4 ? dz / dist : 1;
      damageTraffic(t, 9999, 'bomb', {
        vx: nx * 22,
        vz: nz * 22,
        vy: 9 + falloff * 8,
        spin: (Math.random() - 0.5) * 10,
        impact: 10,
      });
      t.knocked = 2.5;
      trafficHits += 1;
    }

    const totalHits = hitCount + pedHits + trafficHits;
    if (totalHits > 0) {
      const points = 120 + totalDamage * 5 + pedHits * 130 + trafficHits * 90;
      addScore(points, `炸药命中 x${totalHits}`, 'bomb', 10 + totalHits * 2);
      scoring.bombHits += totalHits;
      stats.bombHits += totalHits;
      if (totalHits >= 3) {
        stats.multiBombs += 1;
        addScore(300 + totalHits * 80, '一炮多响！', 'combo', 5);
      }
    }

    emit('bombExplode', {
      x: bomb.x,
      y: Math.max(0.4, bomb.y),
      z: bomb.z,
      radius,
      hitCount: totalHits,
      kos,
      peds: pedHits,
      traffic: trafficHits,
      damage: totalDamage,
    });
  }

  function updateBombs(dt) {
    for (let i = bombs.length - 1; i >= 0; i -= 1) {
      const b = bombs[i];
      b.fuse -= dt;
      b.vy -= BOMB_GRAVITY * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;

      // Proximity fuse: detonate as soon as the stick passes close to a target,
      // so moving rivals cannot simply drive out of a long-fuse arc.
      let proximity = false;
      if (b.y < 3.4) {
        for (let j = 0; j < racers.length; j += 1) {
          const r = racers[j];
          if (r.ko || r.finished) continue;
          if (Math.hypot(r.x - b.x, r.z - b.z) < r.radius + 2.2) {
            proximity = true;
            break;
          }
        }
        if (!proximity) {
          for (let j = 0; j < peds.length; j += 1) {
            const ped = peds[j];
            if (!ped.active || ped.ragdoll) continue;
            if (Math.hypot(ped.x - b.x, ped.z - b.z) < 2.4) {
              proximity = true;
              break;
            }
          }
        }
        if (!proximity) {
          for (let j = 0; j < traffic.length; j += 1) {
            const t = traffic[j];
            if (t.destroyed) continue;
            if (Math.hypot(t.x - b.x, t.z - b.z) < t.radius + 1.5) {
              proximity = true;
              break;
            }
          }
        }
      }
      if (b.fuse <= 0 || b.y <= 0.22 || proximity) {
        bombs.splice(i, 1);
        explodeBomb(b);
      }
    }
  }

  function performRage() {
    if (rage.active || rage.value < 100 || player.wipeout || player.finished) return;
    rage.active = true;
    rage.timer = RAGE_DURATION;
    rage.value = 100;
    player.nitro = 100;
    scoring.comboTimer = Math.max(scoring.comboTimer, 6);
    emit('rageStart', {});
  }

  // ---------------------------------------------------------------------
  // Collisions
  // ---------------------------------------------------------------------
  const canHit = (key, cooldown) => {
    const last = hitCooldowns.get(key);
    if (last !== undefined && simTime - last < cooldown) return false;
    hitCooldowns.set(key, simTime);
    return true;
  };

  function resolveRacerPair(a, b) {
    if (a.ko || b.ko || a.wipeout || b.wipeout || a.finished || b.finished) return;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const dist = Math.hypot(dx, dz);
    const minDist = a.radius + b.radius;
    if (dist >= minDist || dist < 1e-4) return;

    const nx = dx / dist;
    const nz = dz / dist;
    const overlap = minDist - dist;
    const totalInvMass = 1 / a.mass + 1 / b.mass;
    const aShare = (1 / a.mass) / totalInvMass;
    const bShare = (1 / b.mass) / totalInvMass;
    a.x -= nx * overlap * aShare;
    a.z -= nz * overlap * aShare;
    b.x += nx * overlap * bShare;
    b.z += nz * overlap * bShare;

    const rvx = b.vx - a.vx;
    const rvz = b.vz - a.vz;
    const closing = rvx * nx + rvz * nz;
    if (closing > 0) {
      const impulse = (-(1.35) * closing) / totalInvMass;
      a.vx -= nx * impulse / a.mass;
      a.vz -= nz * impulse / a.mass;
      b.vx += nx * impulse / b.mass;
      b.vz += nz * impulse / b.mass;

      const impact = Math.abs(closing);
      if (impact > 3 && canHit(`pair_${a.id}_${b.id}`, 0.32)) {
        const playerInvolved = a.isPlayer || b.isPlayer;
        if (playerInvolved) {
          const foe = a.isPlayer ? b : a;
          const playerFwdSpeed = player.vx * Math.sin(player.yaw) + player.vz * Math.cos(player.yaw);
          const foeFwdSpeed = foe.vx * Math.sin(foe.yaw) + foe.vz * Math.cos(foe.yaw);
          const playerRam = playerFwdSpeed > foeFwdSpeed + 2;
          const rageMult = rage.active ? 1.9 : 1;
          const massRatio = player.mass / Math.max(120, foe.mass);
          const massAdv = clamp(Math.pow(massRatio, 0.58), 0.7, 3.4);
          const canCrush = massRatio >= 0.9;
          const crushMult = massRatio >= 2.5 ? 2.5 : (massRatio >= 1.25 ? 1.8 : (canCrush ? 1.35 : 1));
          const foeDamage = clamp(
            (impact - 2.5) * 1.55 * (playerRam ? 1.45 : 0.7) * rageMult * player.ram * massAdv * crushMult,
            2,
            canCrush ? 240 : 120,
          );
          const playerDamage = clamp(
            (impact - 2.5) * 1.05 * (playerRam ? 0.5 : 1.15)
              * Math.pow(Math.max(120, foe.mass) / player.mass, 0.45),
            1.5,
            34,
          );
          const crushKill = canCrush && playerRam && impact > 6;
          const appliedFoeDamage = crushKill ? Math.max(foeDamage, foe.health + 5) : foeDamage;
          const beforeHealth = foe.health;
          damageRival(foe, appliedFoeDamage, 'ram');
          damagePlayer(playerDamage, 'ram');
          if (canCrush && playerRam) {
            const crushPush = 4 + Math.min(20, impact * 0.9);
            foe.vx += nx * crushPush;
            foe.vz += nz * crushPush;
            foe.lean = clamp(foe.lean + 0.18, -0.35, 0.35);
          }
          scoring.rams += 1;
          stats.rams += 1;
          stats.damageDealt += Math.min(appliedFoeDamage, beforeHealth);
          addScore(
            appliedFoeDamage * 9 + (playerRam ? 45 : 0),
            playerRam
              ? (canCrush
                ? (player.kind === 'car' ? `碾碎 ${foe.name}` : `撞飞 ${foe.name}`)
                : (player.kind === 'car' ? `顶到 ${foe.name}` : `撞上 ${foe.name}`))
              : `撞上 ${foe.name}`,
            'ram',
            6,
          );
          emit('ram', {
            x: (a.x + b.x) * 0.5,
            z: (a.z + b.z) * 0.5,
            impact,
            playerDamage,
            foeDamage: appliedFoeDamage,
            target: foe,
            playerRam,
            crush: canCrush,
          });
        } else {
          damageRival(a, (impact - 3) * 0.8, 'rival_ram');
          damageRival(b, (impact - 3) * 0.8, 'rival_ram');
        }
      }
    }
  }

  function destroyTraffic(t, impulse = {}) {
    if (t.destroyed) return;
    t.destroyed = true;
    t.health = 0;
    t.removeTimer = 6.8;
    t.knockVx = impulse.vx || 0;
    t.knockVz = impulse.vz || 0;
    t.airY = Math.max(t.airY, impulse.y || 0.35);
    t.airVY = impulse.vy || 8.5;
    t.tumbleV = impulse.spin || (Math.random() - 0.5) * 9;
    t.vx = t.knockVx;
    t.vz = t.knockVz;
    const byPlayer = impulse.source === 'player_ram';
    if (byPlayer) {
      stats.traffic += 1;
      addScore(240 + Math.round(t.mass / 18), `撞毁 ${t.name}！`, 'ram', 8);
    }
    emit('trafficWrecked', {
      x: t.x,
      z: t.z,
      impact: impulse.impact || 0,
      car: t,
      byPlayer,
    });
  }

  function damageTraffic(t, amount, source = 'impact', impulse = {}) {
    if (t.destroyed) return 0;
    const dmg = Math.max(0, amount);
    t.health -= dmg;
    t.knocked = Math.max(t.knocked, 1.1);
    if (impulse.vx || impulse.vz) {
      t.offVx += impulse.vx || 0;
      t.offVz += impulse.vz || 0;
    }
    if (t.health <= 0) {
      destroyTraffic(t, { ...impulse, source });
    }
    return dmg;
  }

  function resolveTrafficPairs() {
    for (let i = 0; i < traffic.length; i += 1) {
      const a = traffic[i];
      if (a.destroyed) continue;
      for (let j = i + 1; j < traffic.length; j += 1) {
        const b = traffic[j];
        if (b.destroyed) continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dist = Math.hypot(dx, dz);
        const minDist = a.radius + b.radius;
        if (dist >= minDist || dist < 1e-4) continue;
        const nx = dx / dist;
        const nz = dz / dist;
        const overlap = minDist - dist;
        const invA = 1 / a.mass;
        const invB = 1 / b.mass;
        const totalInv = invA + invB;
        const aShare = invA / totalInv;
        const bShare = invB / totalInv;
        a.offX -= nx * overlap * aShare;
        a.offZ -= nz * overlap * aShare;
        b.offX += nx * overlap * bShare;
        b.offZ += nz * overlap * bShare;

        const relX = a.vx - b.vx;
        const relZ = a.vz - b.vz;
        const closing = relX * nx + relZ * nz;
        if (closing <= 0) continue;
        const impulse = (1.2 * closing) / totalInv;
        a.offVx -= nx * impulse * invA;
        a.offVz -= nz * impulse * invA;
        b.offVx += nx * impulse * invB;
        b.offVz += nz * impulse * invB;
        if (closing < 4) continue;

        const kick = clamp(impulse * Math.max(invA, invB), 3, 24);
        if (a.mass >= b.mass * 1.25) {
          damageTraffic(b, clamp(closing * (a.mass / b.mass) * 18, 5, 800), 'traffic_ram', {
            vx: nx * kick,
            vz: nz * kick,
            impact: closing,
          });
        } else if (b.mass >= a.mass * 1.25) {
          damageTraffic(a, clamp(closing * (b.mass / a.mass) * 18, 5, 800), 'traffic_ram', {
            vx: -nx * kick,
            vz: -nz * kick,
            impact: closing,
          });
        }
        if (a.destroyed) break;
      }
    }
  }

  function resolvePlayerTraffic() {
    if (player.wipeout || player.finished) return;
    for (let i = 0; i < traffic.length; i += 1) {
      const t = traffic[i];
      if (t.destroyed) continue;
      const dx = t.x - player.x;
      const dz = t.z - player.z;
      const dist = Math.hypot(dx, dz);
      const minDist = player.radius + t.radius;
      if (dist >= minDist || dist < 1e-4) continue;
      const nx = dx / dist;
      const nz = dz / dist;
      const overlap = minDist - dist;
      const invP = 1 / player.mass;
      const invT = 1 / t.mass;
      const totalInv = invP + invT;
      const pShare = invP / totalInv;
      const tShare = invT / totalInv;
      const relX = player.vx - t.vx;
      const relZ = player.vz - t.vz;
      const closing = relX * nx + relZ * nz;

      // Mass-weighted separation: the heavy vehicle barely moves, the light
      // one gets shoved out of the way.
      player.x -= nx * overlap * pShare;
      player.z -= nz * overlap * pShare;
      t.offX += nx * overlap * tShare;
      t.offZ += nz * overlap * tShare;

      let trafficKick = 0;
      if (closing > 0) {
        const restitution = 0.24;
        const impulse = ((1 + restitution) * closing) / totalInv;
        player.vx -= nx * impulse * invP;
        player.vz -= nz * impulse * invP;
        t.offVx += nx * impulse * invT;
        t.offVz += nz * impulse * invT;
        trafficKick = impulse * invT;
      }

      if (closing > 1.2 && canHit(`traffic_player_${t.id}`, 0.7)) {
        const impact = closing;
        const sizeRatio = t.mass / player.mass;
        const carGuard = player.kind === 'car' ? 0.52 : 1.1;
        let dmg = clamp((impact - 1.5) * sizeRatio * 1.25 * carGuard, 2, 85);
        if (sizeRatio >= 5 && impact > 5.5) dmg = Math.max(dmg, player.health + 8);
        const crushRatio = player.mass / t.mass;
        let trafficDmg = clamp((impact - 1.5) * crushRatio * player.ram * 26, 4, 1600);
        if (crushRatio >= 0.95 && impact > 4.5) trafficDmg = Math.max(trafficDmg, t.health + 10);
        const launch = clamp(trafficKick, 4, 30);
        damagePlayer(dmg, 'traffic');
        const trafficHealthBefore = t.health;
        damageTraffic(t, trafficDmg, 'player_ram', {
          vx: nx * launch,
          vz: nz * launch,
          impact,
        });
        stats.damageDealt += Math.min(trafficDmg, trafficHealthBefore);
        scoring.combo = 0;
        scoring.comboMult = 1;
        addRage(4);
        emit('trafficHit', {
          x: (player.x + t.x) * 0.5,
          z: (player.z + t.z) * 0.5,
          impact,
          damage: dmg,
          car: t,
          destroyed: t.destroyed,
          crush: crushRatio >= 0.95,
        });
      }
    }
  }

  function resolveRivalTraffic(r) {
    if (r.ko || r.finished || r.wipeout) return;
    for (let i = 0; i < traffic.length; i += 1) {
      const t = traffic[i];
      if (t.destroyed) continue;
      const dx = t.x - r.x;
      const dz = t.z - r.z;
      const dist = Math.hypot(dx, dz);
      const minDist = r.radius + t.radius;
      if (dist >= minDist || dist < 1e-4) continue;
      const nx = dx / dist;
      const nz = dz / dist;
      const overlap = minDist - dist;
      const invR = 1 / r.mass;
      const invT = 1 / t.mass;
      const totalInv = invR + invT;
      const rShare = invR / totalInv;
      const tShare = invT / totalInv;
      const relX = r.vx - t.vx;
      const relZ = r.vz - t.vz;
      const closing = relX * nx + relZ * nz;

      r.x -= nx * overlap * rShare;
      r.z -= nz * overlap * rShare;
      t.offX += nx * overlap * tShare;
      t.offZ += nz * overlap * tShare;

      let trafficKick = 0;
      if (closing > 0) {
        const restitution = 0.2;
        const impulse = ((1 + restitution) * closing) / totalInv;
        r.vx -= nx * impulse * invR;
        r.vz -= nz * impulse * invR;
        t.offVx += nx * impulse * invT;
        t.offVz += nz * impulse * invT;
        trafficKick = impulse * invT;
      }

      if (closing > 2.5 && canHit(`traffic_rival_${r.id}_${t.id}`, 1.1)) {
        const impact = closing;
        const carGuard = r.kind === 'car' ? 0.55 : 1;
        const rivalSizeRatio = t.mass / r.mass;
        let rivalDmg = clamp((impact - 1.5) * rivalSizeRatio * 0.8 * carGuard, 2, 70);
        if (rivalSizeRatio >= 5 && impact > 5.5) rivalDmg = Math.max(rivalDmg, r.health + 8);
        const crushRatio = r.mass / t.mass;
        let trafficDmg = clamp((impact - 1.5) * crushRatio * r.ram * 24, 3, 1200);
        if (crushRatio >= 0.95 && impact > 5) trafficDmg = Math.max(trafficDmg, t.health + 10);
        const launch = clamp(trafficKick, 3, 26);
        damageRival(r, rivalDmg, 'traffic');
        damageTraffic(t, trafficDmg, 'rival_ram', {
          vx: nx * launch,
          vz: nz * launch,
          impact,
        });
        t.knocked = Math.max(t.knocked, 0.8);
        emit('rivalTrafficHit', {
          x: (r.x + t.x) * 0.5,
          z: (r.z + t.z) * 0.5,
          impact,
          destroyed: t.destroyed,
          crush: crushRatio >= 0.95,
        });
      }
    }
  }

  function checkNearMiss() {
    if (player.wipeout || player.finished) return;
    if (player.speedKmh < 55) return;
    for (let i = 0; i < traffic.length; i += 1) {
      const t = traffic[i];
      if (t.destroyed || t.nearCd > 0) continue;
      const dx = player.x - t.x;
      const dz = player.z - t.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 2.2 && dist < 4.4) {
        t.nearCd = 4;
        scoring.nearMisses += 1;
        addScore(45, '擦身而过！', 'near', 3);
      }
    }
  }

  function resolvePeds() {
    for (let i = 0; i < peds.length; i += 1) {
      const ped = peds[i];
      if (!ped.active || ped.ragdoll) continue;
      const all = [player, ...racers];
      for (let j = 0; j < all.length; j += 1) {
        const r = all[j];
        if (r.ko || r.wipeout || r.finished) continue;
        const dx = r.x - ped.x;
        const dz = r.z - ped.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.9 + r.radius * 0.55) continue;
        const speed = Math.hypot(r.vx, r.vz);
        if (speed < 6) continue;
        if (!canHit(`ped_${ped.id}_${r.id}`, 0.5)) continue;

        ped.ragdoll = true;
        ped.ragdollTimer = 3.4;
        ped.active = false;
        ped.y = 0;
        ped.vx = r.vx * 0.9 + (Math.random() - 0.5) * 4;
        ped.vz = r.vz * 0.9 + (Math.random() - 0.5) * 4;
        ped.vy = 6 + Math.random() * 4;
        ped.rotVel = (Math.random() > 0.5 ? 1 : -1) * (4 + Math.random() * 6);
        if (r.isPlayer) {
          scoring.pedsHit += 1;
          stats.peds += 1;
          addScore(130, '路人飞天！', 'ped', 5);
          emit('pedHit', { ped, x: ped.x, z: ped.z, speed });
        } else {
          addRage(1);
          emit('rivalPedHit', { ped, x: ped.x, z: ped.z, speed });
        }
        break;
      }
    }
  }

  // ---------------------------------------------------------------------
  // Rankings / finishing
  // ---------------------------------------------------------------------
  function updateRankings() {
    const list = [player, ...racers].filter((r) => !r.ko);
    list.sort((a, b) => {
      if (a.finished && b.finished) return (a.finishTime || 0) - (b.finishTime || 0);
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });
    for (let i = 0; i < list.length; i += 1) {
      list[i].position = i + 1;
    }
    // KO'd racers rank behind everyone still running.
    let tail = list.length;
    for (let i = 0; i < racers.length; i += 1) {
      if (racers[i].ko) {
        tail += 1;
        racers[i].position = tail;
      }
    }
  }

  function finishRacer(r, flags = {}) {
    if (r.finished || r.ko) return;
    r.finished = true;
    r.finishTime = raceTime;
    if (r.isPlayer) {
      let position;
      if (flags.timedOut) {
        position = Math.max(1, player.position);
      } else {
        finishOrder += 1;
        position = finishOrder;
      }
      r.finishPosition = position;
      phase = 'finished';
      player.vx *= 0.2;
      player.vz *= 0.2;
      const result = buildResult(position, flags);
      playerResult = result;
      emit('finish', result);
    } else {
      finishOrder += 1;
      r.finishPosition = finishOrder;
      emit('rivalFinish', { rival: r, position: finishOrder });
    }
  }

  function buildResult(position, flags = {}) {
    const bonusIndex = Math.min(POSITION_BONUS.length - 1, Math.max(0, position - 1));
    const rawPosBonus = POSITION_BONUS[bonusIndex] || 0;
    const positionBonus = flags.timedOut ? Math.round(rawPosBonus * 0.5) : rawPosBonus;
    const timeLimit = track.timeLimit || 240;
    const timeBonus = flags.timedOut ? 0 : Math.max(0, Math.round((timeLimit - raceTime) * 12));
    const allClearBonus = flags.allClear ? 3000 : 0;
    const noWipeoutBonus = stats.wipeouts === 0 ? 800 : 0;
    const perfectStartBonus = stats.perfectStart ? 180 : 0;
    const combatScore = scoring.score;
    const totalScore = combatScore + positionBonus + timeBonus + allClearBonus + noWipeoutBonus + perfectStartBonus;
    const cash = Math.round(totalScore * 0.12);
    let grade = 'C';
    if (flags.timedOut) {
      grade = totalScore > 5500 ? 'B' : 'C';
    } else if (position === 1) {
      grade = totalScore > 16000 ? 'S' : 'A';
    } else if (position === 2) {
      grade = totalScore > 11000 ? 'A' : 'B';
    } else if (position === 3) {
      grade = totalScore > 14000 ? 'A' : 'B';
    } else if (totalScore > 12000) {
      grade = 'A';
    } else if (totalScore > 7000) {
      grade = 'B';
    }
    return {
      trackId: track.id,
      trackName: track.name,
      position,
      racerCount: grid.length,
      laps: track.laps,
      time: raceTime,
      timeLimit,
      completedLaps: Math.min(track.laps, Math.max(0, player.lap - 1)),
      score: totalScore,
      combatScore,
      positionBonus,
      timeBonus,
      allClearBonus,
      noWipeoutBonus,
      perfectStartBonus,
      cash,
      grade,
      timedOut: Boolean(flags.timedOut),
      allClear: Boolean(flags.allClear),
      kos: scoring.kos,
      peds: scoring.pedsHit,
      traffic: stats.traffic,
      rams: stats.rams,
      bombsThrown: stats.bombsThrown,
      bombHits: stats.bombHits,
      bombKos: stats.bombKos,
      multiBombs: stats.multiBombs,
      nearMisses: stats.nearMisses,
      wipeouts: stats.wipeouts,
      bestCombo: scoring.bestCombo,
      topSpeed: Math.round(scoring.topSpeed),
      bestLap: stats.bestLap,
      perfectStart: stats.perfectStart,
      damageDealt: Math.round(stats.damageDealt),
      damageTaken: Math.round(stats.damageTaken),
      boostPads: stats.boostPads,
    };
  }

  // ---------------------------------------------------------------------
  // Per-frame systems
  // ---------------------------------------------------------------------
  function updatePeds(dt) {
    for (let i = 0; i < peds.length; i += 1) {
      const ped = peds[i];
      if (ped.ragdoll) {
        ped.ragdollTimer -= dt;
        ped.vy -= 24 * dt;
        ped.x += ped.vx * dt;
        ped.z += ped.vz * dt;
        ped.y += ped.vy * dt;
        ped.rot += ped.rotVel * dt;
        if (ped.y <= 0) {
          ped.y = 0;
          if (ped.vy < -2) {
            ped.vy = -ped.vy * 0.32;
            ped.rotVel *= 0.6;
          } else {
            ped.vy = 0;
            ped.rotVel *= Math.exp(-4 * dt);
          }
          ped.vx *= Math.exp(-3.2 * dt);
          ped.vz *= Math.exp(-3.2 * dt);
        }
        if (ped.ragdollTimer <= 0) {
          ped.ragdoll = false;
          ped.respawn = 3.5;
          ped.y = 0;
          ped.rot = 0;
          ped.rotVel = 0;
          ped.vx = 0;
          ped.vz = 0;
          ped.vy = 0;
        }
        continue;
      }
      if (!ped.active) {
        ped.respawn -= dt;
        if (ped.respawn <= 0) {
          ped.active = true;
          // Recycle the crowd ahead of the player at a fresh random spot.
          ped.s = (player.s + 100 + Math.random() * 280) % path.length;
          ped.lateral = (Math.random() * 2 - 1) * (halfWidth + 3);
          ped.dir = Math.random() > 0.5 ? 1 : -1;
          ped.speed = 1.1 + Math.random() * 1.1;
          ped.walkPhase = Math.random() * TWO_PI;
          updatePedPosition(ped);
        }
        continue;
      }
      ped.walkPhase += dt * 7 * ped.speed;
      ped.lateral += ped.dir * ped.speed * dt;
      const bound = halfWidth + 3.2;
      if (ped.lateral > bound) {
        ped.lateral = bound;
        ped.dir = -1;
      } else if (ped.lateral < -bound) {
        ped.lateral = -bound;
        ped.dir = 1;
      }
      updatePedPosition(ped);
    }
  }

  function updateTraffic(dt) {
    for (let i = traffic.length - 1; i >= 0; i -= 1) {
      const t = traffic[i];
      t.hitCd = Math.max(0, t.hitCd - dt);
      t.nearCd = Math.max(0, t.nearCd - dt);
      t.knocked = Math.max(0, t.knocked - dt);

      if (t.destroyed) {
        t.removeTimer -= dt;
        t.x += t.knockVx * dt;
        t.z += t.knockVz * dt;
        t.airY += t.airVY * dt;
        t.airVY -= 26 * dt;
        if (t.airY < 0) {
          t.airY = 0;
          t.airVY = Math.abs(t.airVY) * 0.28;
          t.knockVx *= 0.7;
          t.knockVz *= 0.7;
        }
        t.tumble += t.tumbleV * dt;
        t.tumbleV *= Math.exp(-1.8 * dt);
        t.knockVx *= Math.exp(-1.6 * dt);
        t.knockVz *= Math.exp(-1.6 * dt);
        t.vx = t.knockVx;
        t.vz = t.knockVz;
        t.wheelSpin = (t.wheelSpin + dt * 5) % TWO_PI;
        if (t.removeTimer <= 0) traffic.splice(i, 1);
        continue;
      }

      // Push damage decays back toward the lane.
      t.offVx *= Math.exp(-2.8 * dt);
      t.offVz *= Math.exp(-2.8 * dt);
      t.offX += t.offVx * dt;
      t.offZ += t.offVz * dt;
      t.offX = clamp(t.offX, -3.2, 3.2);
      t.offZ = clamp(t.offZ, -3.2, 3.2);

      const speed = t.speed * (t.knocked > 0 ? 0.3 : 1);
      t.s = (t.s + speed * dt) % path.length;
      const p = path.getSample(t.s);
      t.x = p.x - p.tz * t.lane + t.offX;
      t.z = p.z + p.tx * t.lane + t.offZ;
      t.yaw = p.heading;
      t.vx = Math.sin(t.yaw) * speed + t.offVx;
      t.vz = Math.cos(t.yaw) * speed + t.offVz;
      t.wheelSpin = (t.wheelSpin + (speed / 0.36) * dt) % TWO_PI;

      // Recycle traffic that is far behind or way beyond the next encounter.
      const ahead = (t.s - player.s + path.length) % path.length;
      if (ahead > 420) {
        traffic.splice(i, 1);
      }
    }

    trafficSpawnTimer = Math.max(0, trafficSpawnTimer - dt);
    if (phase === 'racing' && traffic.length < trafficTarget && trafficSpawnTimer <= 0) {
      spawnTraffic();
      trafficSpawnTimer = 1.4 + Math.random() * 2.2;
    }
  }

  function updateTimers(dt) {
    simTime += dt;
    player.bombCd = Math.max(0, player.bombCd - dt);
    player.wallCd = Math.max(0, player.wallCd - dt);
    player.boostPadCd = Math.max(0, player.boostPadCd - dt);
    player.invuln = Math.max(0, player.invuln - dt);
    player.healthFlash = Math.max(0, player.healthFlash - dt);
    if (player.bombs < player.maxBombs) {
      player.bombRegenTimer += dt;
      if (player.bombRegenTimer >= player.bombRegen) {
        player.bombRegenTimer = 0;
        player.bombs = Math.min(player.maxBombs, player.bombs + 1);
        emit('bombReload', { bombs: player.bombs });
      }
    } else {
      player.bombRegenTimer = 0;
    }
    if (!player.wipeout && !player.finished && player.health > 0 && player.health < player.maxHealth) {
      player.regenTimer += dt;
      if (player.regenTimer > 4.5) {
        player.health = Math.min(player.maxHealth, player.health + 1.6 * dt);
      }
    }
    for (let i = 0; i < racers.length; i += 1) {
      const r = racers[i];
      r.wallCd = Math.max(0, r.wallCd - dt);
      r.boostPadCd = Math.max(0, r.boostPadCd - dt);
      r.healthFlash = Math.max(0, r.healthFlash - dt);
      if (r.ko) {
        r.koTimer += dt;
        if (r.autoReviveTimer > 0) {
          r.autoReviveTimer -= dt;
          if (r.autoReviveTimer <= 0) reviveRival(r);
        }
      }
    }

    if (scoring.comboTimer > 0) {
      scoring.comboTimer = Math.max(0, scoring.comboTimer - dt);
      if (scoring.comboTimer <= 0) {
        scoring.combo = 0;
        scoring.comboMult = 1;
      }
    }
    for (let i = scoring.feed.length - 1; i >= 0; i -= 1) {
      scoring.feed[i].age += dt;
      if (scoring.feed[i].age >= scoring.feed[i].ttl) scoring.feed.splice(i, 1);
    }
    if (rage.active) {
      rage.timer = Math.max(0, rage.timer - dt);
      rage.value = (rage.timer / RAGE_DURATION) * 100;
      if (rage.timer <= 0) {
        rage.active = false;
        rage.value = 0;
        emit('rageEnd', {});
      }
    } else if (rage.value < 100) {
      rage.value = Math.max(0, rage.value - dt * 0.35);
    }
  }

  // ---------------------------------------------------------------------
  // Main update
  // ---------------------------------------------------------------------
  const update = (dt, input = {}) => {
    if (disposed) return;
    const stepDt = clamp(finiteOr(dt, 0), 0, 0.05);
    if (stepDt <= 0) return;

    if (phase === 'countdown') {
      countdown = Math.max(0, countdown - stepDt);
      if (input.throttle && countdown <= 1.5) countdownThrottle = true;
      updateTimers(stepDt);
      updateTraffic(stepDt);
      updatePeds(stepDt);
      if (countdown <= 0) {
        phase = 'racing';
        perfectStart = countdownThrottle;
        emit('go', { perfectStart });
      }
      return;
    }

    if (phase === 'finished') {
      updateTimers(stepDt);
      updateTraffic(stepDt);
      updatePeds(stepDt);
      // Let the camera settle on a slowly coasting player.
      player.vx *= Math.exp(-2.4 * stepDt);
      player.vz *= Math.exp(-2.4 * stepDt);
      player.x += player.vx * stepDt;
      player.z += player.vz * stepDt;
      return;
    }

    raceTime += stepDt;

    if (perfectStart && !perfectStartAwarded) {
      perfectStartAwarded = true;
      stats.perfectStart = true;
      player.nitro = Math.min(100, player.nitro + 30);
      addScore(180, '完美起步！', 'start', 5);
      emit('perfectStart', {});
    }

    const timeLimit = track.timeLimit || 240;
    if (!timeWarned && timeLimit - raceTime <= 30) {
      timeWarned = true;
      emit('timeWarning', { remaining: 30 });
    }

    // Player controls.
    if (player.wipeout) {
      player.wipeoutTimer -= stepDt;
      if (player.wipeoutTimer <= 0) respawnPlayer();
      player.vx *= Math.exp(-2.5 * stepDt);
      player.vz *= Math.exp(-2.5 * stepDt);
      player.speedKmh = 0;
    } else if (!player.finished) {
      const controls = {
        throttle: input.throttle === true ? 1 : clamp(finiteOr(input.throttle, 0), 0, 1),
        brake: input.brake === true ? 1 : clamp(finiteOr(input.brake, 0), 0, 1),
        steer: clamp(finiteOr(input.steer, 0), -1, 1),
        boost: Boolean(input.boost),
      };
      stepRacer(player, stepDt, controls);

      // Soft unstick: held throttle at a near-stop gradually re-aligns the bike
      // with the racing line so guardrails can never become a soft-lock.
      if (controls.throttle && player.speedKmh < 12) {
        player.stuckTimer += stepDt;
        if (player.stuckTimer > 1.4) {
          if (!player.stuckNotified) {
            player.stuckNotified = true;
            emit('unstick', {});
          }
          const err = wrapAngle(player.proj.heading - player.yaw);
          player.yaw += clamp(err, -0.14, 0.14);
          player.vx += Math.sin(player.yaw) * 16 * stepDt;
          player.vz += Math.cos(player.yaw) * 16 * stepDt;
          // Pull the bike back toward the racing surface while re-aligning.
          const sideSign = player.proj.side >= 0 ? 1 : -1;
          player.vx -= player.proj.rx * sideSign * 14 * stepDt;
          player.vz -= player.proj.rz * sideSign * 14 * stepDt;
        }
        if (player.stuckTimer > 3.0) {
          const p = path.getSample(player.s);
          player.x = p.x;
          player.z = p.z;
          player.vx = 0;
          player.vz = 0;
          player.stuckTimer = 0;
        }
      } else {
        player.stuckTimer = 0;
        if (player.speedKmh > 20) player.stuckNotified = false;
      }

      // Pad / boost feedback.
      if (player.boosting && Math.random() < stepDt * 26) {
        emit('boostFx', { x: player.x, z: player.z, yaw: player.yaw });
      }
    }

    while (bombQueue.length > 0) {
      performBombThrow(bombQueue.shift());
    }
    if (rageQueued) {
      rageQueued = false;
      performRage();
    }

    // Rivals.
    for (let i = 0; i < racers.length; i += 1) {
      const r = racers[i];
      if (r.ko || r.finished) continue;
      const controls = rivalControls(r, stepDt);
      stepRacer(r, stepDt, controls);
    }

    // Bombs, traffic + pedestrians.
    updateBombs(stepDt);
    updateTraffic(stepDt);
    resolveTrafficPairs();
    updatePeds(stepDt);

    // Collisions.
    for (let i = 0; i < racers.length; i += 1) {
      resolveRacerPair(player, racers[i]);
    }
    for (let i = 0; i < racers.length; i += 1) {
      for (let j = i + 1; j < racers.length; j += 1) {
        resolveRacerPair(racers[i], racers[j]);
      }
    }
    resolvePlayerTraffic();
    for (let i = 0; i < racers.length; i += 1) resolveRivalTraffic(racers[i]);
    checkNearMiss();
    resolvePeds();

    updateTimers(stepDt);
    updateRankings();

    // End conditions: laps, time limit, or an all-rival wipeout after lap 1.
    if (!player.finished) {
      if (raceTime >= timeLimit) {
        finishRacer(player, { timedOut: true });
      } else if (player.lap > track.laps) {
        finishRacer(player);
      } else if (player.lap >= 2) {
        const bikeRivals = racers.filter((r) => r.kind !== 'car');
        // ALL CLEAR requires every motorcycle to be downed with the player involved
        // (direct ram/bomb, or at least damaged by the player before another crash).
        // Traffic wiping out untouched bikes does not award the clear.
        if (
          bikeRivals.length > 0
          && bikeRivals.every((r) => r.ko && (r.koByPlayer || r.playerHit))
        ) {
          finishRacer(player, { allClear: true });
        }
      }
    }
    for (let i = 0; i < racers.length; i += 1) {
      const r = racers[i];
      if (!r.finished && !r.ko && r.lap > track.laps) finishRacer(r);
    }
  };

  // ---------------------------------------------------------------------
  // Public snapshot API
  // ---------------------------------------------------------------------
  const getSnapshot = () => ({
    phase,
    countdown,
    raceTime,
    timeLimit: track.timeLimit || 240,
    timeRemaining: Math.max(0, (track.timeLimit || 240) - raceTime),
    totalLaps: track.laps,
    lap: Math.min(track.laps, Math.max(1, player.lap)),
    position: player.position,
    racerCount: grid.length,
    finishOrder,
    player: {
      x: player.x,
      z: player.z,
      yaw: player.yaw,
      kind: player.kind,
      vehicleId: player.vehicleId,
      vehicleName: player.vehicleName,
      bombs: player.bombs,
      maxBombs: player.maxBombs,
      bombCd: player.bombCd,
      bombRegenProgress: player.maxBombs > 0 ? player.bombRegenTimer / player.bombRegen : 0,
      health: player.health,
      maxHealth: player.maxHealth,
      nitro: player.nitro,
      rage: rage.value,
      rageActive: rage.active,
      rageTimer: rage.timer,
      speedKmh: player.speedKmh,
      gear: player.gear,
      boosting: player.boosting,
      wipeout: player.wipeout,
      invuln: player.invuln,
      lean: player.lean,
      steerVis: player.steerVis,
      wheelSpin: player.wheelSpin,
      offroad: player.offroad,
      vx: player.vx,
      vz: player.vz,
      lap: player.lap,
      s: player.s,
      side: player.proj.side,
      progress: player.progress,
    },
    score: scoring.score,
    combo: scoring.combo,
    comboMult: scoring.comboMult,
    comboTimer: scoring.comboTimer,
    bestCombo: scoring.bestCombo,
    kos: scoring.kos,
    peds: scoring.pedsHit,
    rams: scoring.rams,
    bombsThrown: scoring.bombsThrown,
    bombHits: scoring.bombHits,
    topSpeed: scoring.topSpeed,
    stats: {
      bombsThrown: stats.bombsThrown,
      bombHits: stats.bombHits,
      bombKos: stats.bombKos,
      multiBombs: stats.multiBombs,
      peds: stats.peds,
      traffic: stats.traffic,
      rams: stats.rams,
      damageDealt: Math.round(stats.damageDealt),
      damageTaken: Math.round(stats.damageTaken),
      wipeouts: stats.wipeouts,
      bestLap: stats.bestLap,
      perfectStart: stats.perfectStart,
    },
    feed: scoring.feed,
    leaderboard: [player, ...racers]
      .slice()
      .sort((a, b) => a.position - b.position)
      .map((r) => ({
        id: r.id,
        name: r.name,
        isPlayer: r.isPlayer,
        position: r.position,
        health: r.health,
        maxHealth: r.maxHealth,
        ko: r.ko,
        finished: r.finished,
        kind: r.kind,
        color: r.color,
      })),
    result: playerResult,
  });

  updateRankings();

  const getPlayer = () => player;
  const getRacers = () => racers;
  const getTraffic = () => traffic;
  const getPeds = () => peds;
  const getScoring = () => scoring;
  const getRage = () => rage;

  const queueBomb = (direction = 'auto') => {
    const valid = direction === 'left' || direction === 'right' || direction === 'forward'
      ? direction
      : 'auto';
    bombQueue.push(valid);
    if (bombQueue.length > 3) bombQueue.shift();
  };
  const queueRage = () => {
    rageQueued = true;
  };

  const switchVehicle = (def) => {
    if (!def || player.finished) return;
    const oldMax = player.maxHealth || 100;
    const ratio = clamp(player.health / oldMax, 0, 1);
    player.kind = def.kind;
    player.vehicleId = def.id;
    player.vehicleName = def.name;
    player.color = def.color;
    player.radius = def.radius || 0.95;
    player.mass = def.mass;
    player.maxSpeed = def.maxSpeed;
    player.accel = def.accel;
    player.turnRate = def.turnRate;
    player.grip = def.grip;
    player.ram = def.ram;
    player.blast = def.blast || 92;
    player.maxHealth = def.maxHealth || 100;
    player.health = clamp(player.maxHealth * Math.max(0.35, ratio), 30, player.maxHealth);
    player.maxBombs = def.bombs || 3;
    player.bombs = Math.min(player.maxBombs, Math.max(player.bombs, 1));
    player.bombRegen = Math.max(BOMB_REGEN_MIN, def.bombRegen || 8);
    player.bombRegenTimer = 0;
    player.invuln = Math.max(player.invuln, 1.6);
    player.wipeout = false;
    player.wipeoutTimer = 0;
    player.stuckTimer = 0;
    player.stuckNotified = false;
    emit('vehicleChanged', {
      vehicleId: def.id,
      name: def.name,
      kind: def.kind,
      health: player.health,
      maxHealth: player.maxHealth,
    });
    return player;
  };

  const forceRespawn = () => {
    if (player.finished) return;
    if (player.wipeout) {
      player.wipeoutTimer = 0;
      respawnPlayer();
      return;
    }
    const p = path.getSample(player.s);
    player.x = p.x;
    player.z = p.z;
    player.yaw = p.heading;
    player.vx = 0;
    player.vz = 0;
    player.s = p.s;
    player.prevS = p.s;
    player.invuln = Math.max(player.invuln, 1.4);
    player.stuckTimer = 0;
    player.stuckNotified = false;
    emit('respawn', {});
  };

  const dispose = () => {
    disposed = true;
    hitCooldowns.clear();
    bombQueue.length = 0;
    bombs.length = 0;
  };

  return {
    update,
    getSnapshot,
    getPlayer,
    getRacers,
    getTraffic,
    getPeds,
    getScoring,
    getRage,
    getBombs: () => bombs,
    queueBomb,
    queueRage,
    switchVehicle,
    forceRespawn,
    dispose,
  };
}
