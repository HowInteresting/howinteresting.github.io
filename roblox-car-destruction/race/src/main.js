/**
 * BEAUTY RACING bootstrap: scene/theme preview, menu flow, race session wiring,
 * input, effects, camera and the fixed-step game loop.
 */

import * as THREE from '../../vendor/three.module.min.js';
import { createSceneContext } from '../../src/core/scene.js';
import { createTextureLibrary } from '../../src/world/textures.js';
import { createParticleSystem } from '../../src/fx/particles.js';
import { createAudioEngine } from '../../src/fx/audio.js';
import { createCameraController } from '../../src/core/camera.js';
import { createRobloxAvatar } from '../../src/world/avatars.js';
import { createGameLoop } from '../../src/core/loop.js';
import { enforceMaterialGuardrails } from '../../src/core/materials.js';
import { createTrackPath } from './sim/path.js';
import { createTrackWorld } from './world/track_builder.js';
import { createBikeVisual, createCarVisual } from './world/bike.js';
import { createPlayerCarVisual } from './world/player_car.js';
import { createPedestrianPool } from './world/peds.js';
import { createRaceSim } from './sim/race.js';
import { createHudController } from './ui/hud.js';
import { TRACKS, PLAYER_VEHICLES, getTrackById, getPlayerVehicleById } from './data/tracks.js';

const STORAGE_KEY = 'road-rage-save-v1';
const DEFAULT_CAMERA = Object.freeze({ preset: 'chase_far', distance: 0.9, height: 0.95, fov: 0 });

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

function loadSave() {
  const fallback = {
    cash: 0,
    bests: {},
    trackId: TRACKS[0].id,
    vehicleId: PLAYER_VEHICLES[0].id,
    camera: { ...DEFAULT_CAMERA },
  };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return fallback;
    return {
      cash: Math.max(0, Math.round(Number(parsed.cash) || 0)),
      bests: parsed.bests && typeof parsed.bests === 'object' ? parsed.bests : {},
      trackId: getTrackById(parsed.trackId).id,
      vehicleId: getPlayerVehicleById(parsed.vehicleId || parsed.bikeId).id,
      camera: {
        preset: parsed.camera && typeof parsed.camera.preset === 'string' ? parsed.camera.preset : DEFAULT_CAMERA.preset,
        distance: Math.max(0.65, Math.min(1.5, Number(parsed.camera?.distance) || DEFAULT_CAMERA.distance)),
        height: Math.max(0.65, Math.min(1.5, Number(parsed.camera?.height) || DEFAULT_CAMERA.height)),
        fov: Math.max(-8, Math.min(14, Number(parsed.camera?.fov) || 0)),
      },
    };
  } catch (_) {
    return fallback;
  }
}

function bootstrap() {
  const canvas = document.getElementById('game-canvas');
  if (!canvas) return;

  let sceneCtx;
  try {
    sceneCtx = createSceneContext(canvas);
  } catch (_) {
    const fallback = document.getElementById('webgl-fallback');
    if (fallback) fallback.hidden = false;
    return;
  }

  // Menu-first lighting. The track builder overrides this once a preview loads.
  sceneCtx.scene.background = new THREE.Color(0x07070c);
  if (sceneCtx.scene.fog) {
    sceneCtx.scene.fog.color = new THREE.Color(0x07070c);
    sceneCtx.scene.fog.near = 30;
    sceneCtx.scene.fog.far = 240;
  }
  sceneCtx.cloudGroup.visible = false;
  sceneCtx.hemiLight.intensity = 0.55;
  sceneCtx.sunLight.intensity = 0.35;
  sceneCtx.rimLight.color = new THREE.Color(0xff6b2c);
  sceneCtx.rimLight.intensity = 0.4;

  const textures = createTextureLibrary();
  const particles = createParticleSystem(sceneCtx.scene);
  const audio = createAudioEngine();
  const cameraCtrl = createCameraController(sceneCtx.camera, canvas, { chaseDistanceScale: 0.86 });
  const avatar = createRobloxAvatar('jj', sceneCtx.scene);
  // Give the player rider a cyan jacket so they read clearly against the road.
  avatar.group.traverse((obj) => {
    if (!obj.isMesh) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (let i = 0; i < mats.length; i += 1) {
      const mat = mats[i];
      if (!mat || !mat.name) continue;
      if (mat.name === 'jj_primary') mat.color.setHex(0x22d3ee);
      else if (mat.name === 'jj_shade') mat.color.setHex(0x0e7490);
      else if (mat.name === 'jj_accent') mat.color.setHex(0xfef08a);
    }
  });
  avatar.group.visible = false;
  avatar.group.position.set(0, -100, 0);

  const save = loadSave();
  const state = {
    phase: 'menu', // menu | race | paused | results
    paused: false,
    building: false,
    previewTime: 0,
    previewToken: 0,
    pendingPreview: '',
    selectedTrackId: getTrackById(save.trackId).id,
    selectedVehicleId: getPlayerVehicleById(save.vehicleId).id,
    trackWorld: null,
    path: null,
    session: null,
    hitStop: 0,
    goTimer: 0,
    lastCountdown: 0,
    garageReturn: null,
    cameraSettings: { ...(save.camera || DEFAULT_CAMERA) },
    lastSnapshot: null,
  };

  const keys = new Set();
  const tmpVec = new THREE.Vector3();

  const formatSaveBests = () => save.bests;

  const persist = () => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        cash: save.cash,
        bests: save.bests,
        trackId: state.selectedTrackId,
        vehicleId: state.selectedVehicleId,
        camera: state.cameraSettings,
      }));
    } catch (_) {
      // Private mode: progression is simply not persisted.
    }
  };

  // ---------------------------------------------------------------------
  // Track world / preview
  // ---------------------------------------------------------------------
  const disposeTrackWorld = () => {
    if (state.trackWorld) {
      state.trackWorld.dispose();
      state.trackWorld = null;
    }
    state.path = null;
  };

  const buildTrackSync = (track) => {
    disposeSession();
    disposeTrackWorld();
    const path = createTrackPath(track.points, { step: 3.2, startFraction: track.startFraction || 0 });
    const world = createTrackWorld({
      sceneCtx,
      textures,
      track,
      path,
    });
    state.path = path;
    state.trackWorld = world;
    state.previewTime = 0;
    enforceMaterialGuardrails(sceneCtx.scene);
  };

  const buildPreview = (trackId) => {
    const track = getTrackById(trackId);
    if (state.building) {
      state.pendingPreview = track.id;
      return;
    }
    state.pendingPreview = '';
    state.building = true;
    state.previewToken += 1;
    const token = state.previewToken;
    hud.setStartBusy(true, '载入赛道…');
    requestAnimationFrame(() => {
      if (token !== state.previewToken) {
        state.building = false;
        hud.setStartBusy(false);
        return;
      }
      try {
        buildTrackSync(track);
        state.previewTime = 0;
      } catch (err) {
        console.error('[RoadRage] failed to build track', err);
        hud.showAlert('赛道载入失败，请刷新页面', 'danger', 4000);
      } finally {
        state.building = false;
        hud.setStartBusy(false);
        state.pendingPreview = '';
        if (state.trackWorld && state.trackWorld.track.id !== state.selectedTrackId) {
          buildPreview(state.selectedTrackId);
        }
      }
    });
  };

  // ---------------------------------------------------------------------
  // Race session
  // ---------------------------------------------------------------------
  const sessionGroundY = () => 0.02;

  const disposeSession = () => {
    const session = state.session;
    if (!session) return;
    state.session = null;

    if (avatar.group.parent && avatar.group.parent !== sceneCtx.scene) {
      sceneCtx.scene.attach(avatar.group);
    }
    avatar.group.visible = false;

    session.playerVisual.dispose();
    for (let i = 0; i < session.rivalVisuals.length; i += 1) {
      session.rivalVisuals[i].visual.dispose();
    }
    for (const entry of session.trafficVisuals.values()) {
      entry.visual.dispose();
    }
    session.trafficVisuals.clear();
    session.pedPool.dispose();
    for (let i = 0; i < session.detachedRiders.length; i += 1) {
      const group = session.detachedRiders[i].group;
      if (group.parent) group.parent.remove(group);
    }
    session.detachedRiders.length = 0;
    if (session.bombVisuals) {
      for (const visual of session.bombVisuals.values()) {
        if (visual.group && visual.group.parent) visual.group.parent.remove(visual.group);
        if (visual.dispose) visual.dispose();
      }
      session.bombVisuals.clear();
    }
    session.sim.dispose();
  };

  const createPlayerVisualFor = (def) => {
    if (def.kind === 'bike') {
      return createBikeVisual({
        color: def.color,
        accent: def.accent,
        textures,
        isPlayer: true,
        number: '07',
      });
    }
    return createPlayerCarVisual(def, textures, sceneCtx.scene);
  };

  const mountAvatarForVehicle = (session) => {
    const def = session.vehicle;
    const visual = session.playerVisual;
    if (def.kind === 'bike') {
      avatar.resetToSeat(visual.bodyGroup, def.seatOffset || [0, 0.72, -0.32]);
      avatar.group.scale.setScalar(1.45);
      avatar.group.visible = true;
    } else {
      if (avatar.group.parent && avatar.group.parent !== sceneCtx.scene) {
        sceneCtx.scene.attach(avatar.group);
      }
      avatar.group.visible = false;
    }
  };

  const createRivalVisual = (rival, index) => {
    let visual;
    if (rival.kind === 'car') {
      visual = createCarVisual({
        color: rival.color,
        accent: '#facc15',
        kind: 'muscle',
      });
    } else {
      visual = createBikeVisual({
        color: rival.color,
        accent: '#f8fafc',
        textures,
        isPlayer: false,
        number: String(index + 11),
      });
    }
    sceneCtx.scene.add(visual.root);
    return visual;
  };

  const makeRaceSession = (track, vehicle) => {
    const world = state.trackWorld;
    const path = state.path;
    if (!world || !path || world.track.id !== track.id) {
      throw new Error('race track not built');
    }

    const sim = createRaceSim({
      track,
      path,
      vehicle,
      trackWorld: world,
      onEvent: handleEvent,
    });

    const playerVisual = createPlayerVisualFor(vehicle);
    sceneCtx.scene.add(playerVisual.root);

    const rivalVisuals = sim.getRacers().map((rival, index) => ({
      rival,
      visual: createRivalVisual(rival, index),
    }));

    const pedPool = createPedestrianPool(sceneCtx.scene, sim.getPeds().length);

    const session = {
      track,
      path,
      world,
      vehicle,
      sim,
      playerVisual,
      rivalVisuals,
      trafficVisuals: new Map(),
      pedPool,
      detachedRiders: [],
      bombVisuals: new Map(),
      time: 0,
      finishHandled: false,
    };

    mountAvatarForVehicle(session);

    enforceMaterialGuardrails(sceneCtx.scene);

    // Sync the initial grid.
    syncSessionVisuals(session, 1 / 60);
    return session;
  };

  const startRace = () => {
    if (state.building) return;
    if (state.phase === 'race') return;
    const track = getTrackById(state.selectedTrackId);
    const vehicle = getPlayerVehicleById(state.selectedVehicleId);
    try {
      if (!state.trackWorld || state.trackWorld.track.id !== track.id) {
        buildTrackSync(track);
      }
      disposeSession();
      const session = makeRaceSession(track, vehicle);
      state.session = session;
      state.phase = 'race';
      state.paused = false;
      state.hitStop = 0;
      state.goTimer = 0;
      state.lastCountdown = 0;

      hud.hideResults();
      hud.hidePause();
      hud.showRace();
      hud.setProgressDots(track.laps);
      hud.setCountdown('3', '准备撞人');
      hud.updateMenuSelection({
        trackId: track.id,
        vehicleId: vehicle.id,
        bests: formatSaveBests(),
        tracks: TRACKS,
      });
      hud.clearTouch();
      keys.clear();
      cameraCtrl.resetOrbit();
      save.trackId = track.id;
      save.vehicleId = vehicle.id;
      persist();
      audio.unlock();
      audio.playButton();

      const player = session.sim.getPlayer();
      sceneCtx.updateSunTarget(player.x, player.z);
    } catch (err) {
      console.error('[RoadRage] failed to start race', err);
      hud.showAlert('比赛启动失败，请刷新页面', 'danger', 4000);
      state.phase = 'menu';
    }
  };

  // ---------------------------------------------------------------------
  // Bomb visuals + garage/vehicle swap
  // ---------------------------------------------------------------------
  const makeBombVisual = () => {
    const group = new THREE.Group();
    const geoms = [];
    const mats = [];
    const bodyGeo = new THREE.BoxGeometry(0.34, 0.5, 0.34);
    geoms.push(bodyGeo);
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.55, metalness: 0.08 });
    mats.push(bodyMat);
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.castShadow = true;
    group.add(body);
    const bandGeo = new THREE.BoxGeometry(0.36, 0.07, 0.36);
    geoms.push(bandGeo);
    const bandMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.7 });
    mats.push(bandMat);
    for (const y of [-0.16, 0.16]) {
      const band = new THREE.Mesh(bandGeo, bandMat);
      band.position.y = y;
      group.add(band);
    }
    const fuseGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.22, 5);
    geoms.push(fuseGeo);
    const fuseMat = new THREE.MeshBasicMaterial({ color: 0xfde68a });
    mats.push(fuseMat);
    const fuse = new THREE.Mesh(fuseGeo, fuseMat);
    fuse.position.y = 0.36;
    fuse.rotation.z = 0.25;
    group.add(fuse);
    const sparkGeo = new THREE.SphereGeometry(0.075, 6, 5);
    geoms.push(sparkGeo);
    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xfff7ad });
    mats.push(sparkMat);
    const spark = new THREE.Mesh(sparkGeo, sparkMat);
    spark.position.set(0.04, 0.48, 0);
    group.add(spark);
    return {
      group,
      dispose: () => {
        for (let i = 0; i < geoms.length; i += 1) geoms[i].dispose();
        for (let i = 0; i < mats.length; i += 1) mats[i].dispose();
        geoms.length = 0;
        mats.length = 0;
      },
    };
  };

  const syncBombVisuals = (session, dt) => {
    const bombs = session.sim.getBombs();
    const alive = new Set();
    for (let i = 0; i < bombs.length; i += 1) {
      const b = bombs[i];
      alive.add(b.id);
      let visual = session.bombVisuals.get(b.id);
      if (!visual) {
        visual = makeBombVisual();
        session.bombVisuals.set(b.id, visual);
        sceneCtx.scene.add(visual.group);
      }
      visual.group.position.set(b.x, Math.max(0.2, b.y), b.z);
      visual.group.rotation.y += dt * 9;
      visual.group.rotation.z = Math.sin(b.fuse * 18) * 0.25;
      visual.group.visible = true;
    }
    for (const [id, visual] of session.bombVisuals) {
      if (alive.has(id)) continue;
      if (visual.group.parent) visual.group.parent.remove(visual.group);
      visual.dispose();
      session.bombVisuals.delete(id);
    }
  };

  const applyVehicleSelection = (id) => {
    const def = getPlayerVehicleById(id);
    state.selectedVehicleId = def.id;
    save.vehicleId = def.id;
    persist();
    return def;
  };

  const switchPlayerVehicle = (id) => {
    const session = state.session;
    if (!session) {
      const def = applyVehicleSelection(id);
      hud.updateMenuSelection({
        trackId: state.selectedTrackId,
        vehicleId: def.id,
        bests: formatSaveBests(),
        tracks: TRACKS,
      });
      audio.playButton();
      return;
    }
    const player = session.sim.getPlayer();
    if (player.finished || player.wipeout) {
      hud.showAlert(player.wipeout ? '翻车时不能换车' : '冲线后不能换车', 'warn', 1400);
      return;
    }
    const def = getPlayerVehicleById(id);
    if (def.id === session.vehicle.id) {
      applyVehicleSelection(def.id);
      return;
    }
    const oldVisual = session.playerVisual;
    session.sim.switchVehicle(def);
    const newVisual = createPlayerVisualFor(def);
    sceneCtx.scene.add(newVisual.root);
    session.vehicle = def;
    session.playerVisual = newVisual;
    if (oldVisual && typeof oldVisual.dispose === 'function') oldVisual.dispose();
    mountAvatarForVehicle(session);
    syncPlayer(session, 1 / 60);
    applyVehicleSelection(def.id);
    hud.updateMenuSelection({
      trackId: state.selectedTrackId,
      vehicleId: def.id,
      bests: formatSaveBests(),
      tracks: TRACKS,
    });
    hud.updateGarageSelection(def.id);
    enforceMaterialGuardrails(sceneCtx.scene);
    cameraCtrl.resetOrbit();
    hud.showAlert(`换上 ${def.name}！`, 'info', 1600);
    audio.playButton();
  };

  const openGarage = () => {
    const session = state.session;
    if (!session || hud.isGarageOpen()) return;
    const player = session.sim.getPlayer();
    if (player.finished || player.wipeout) {
      hud.showAlert(player.wipeout ? '翻车时不能进车库' : '冲线后不能进车库', 'warn', 1400);
      return;
    }
    if (state.phase !== 'race' && state.phase !== 'paused') return;
    if (state.phase === 'race') {
      state.paused = true;
      state.garageReturn = 'race';
    } else {
      state.garageReturn = 'pause';
    }
    hud.hidePause();
    hud.showGarage({
      vehicles: PLAYER_VEHICLES,
      selectedId: session.vehicle.id,
      inRace: true,
    });
    hud.clearTouch();
    audio.playButton();
  };

  const closeGarage = () => {
    hud.hideGarage();
    if (!state.session) {
      state.garageReturn = null;
      return;
    }
    if (state.garageReturn === 'pause') {
      hud.showPause();
    } else {
      state.paused = false;
    }
    state.garageReturn = null;
    hud.clearTouch();
  };

  const pauseGame = () => {
    if (state.phase !== 'race') return;
    state.phase = 'paused';
    state.paused = true;
    hud.clearTouch();
    hud.showPause();
    audio.playButton();
  };

  const resumeGame = () => {
    if (state.phase !== 'paused') return;
    state.phase = 'race';
    state.paused = false;
    hud.hidePause();
    audio.playButton();
  };

  const quitToMenu = () => {
    disposeSession();
    keys.clear();
    state.phase = 'menu';
    state.paused = false;
    state.hitStop = 0;
    state.goTimer = 0;
    avatar.group.visible = false;
    particles.clearDebris();
    hud.hidePause();
    hud.hideResults();
    hud.showMenu();
    hud.setStartBusy(false);
    hud.renderMenu({
      tracks: TRACKS,
      vehicles: PLAYER_VEHICLES,
      careerCash: save.cash,
      bests: formatSaveBests(),
      currentTrackId: state.selectedTrackId,
      currentVehicleId: state.selectedVehicleId,
    });
    state.previewTime = 0;
  };

  const finishRace = (result) => {
    if (state.phase !== 'race') return;
    const track = getTrackById(result.trackId);
    const prevBest = save.bests[track.id];
    const isNewBest = !prevBest || result.score > (prevBest.score || 0);
    if (isNewBest) {
      save.bests[track.id] = {
        score: result.score,
        time: result.time,
        cash: result.cash,
      };
    }
    save.cash += result.cash;
    persist();

    state.phase = 'results';
    state.paused = false;
    state.goTimer = 0;
    hud.hideCountdown();

    const index = TRACKS.findIndex((t) => t.id === track.id);
    const next = TRACKS[(index + 1) % TRACKS.length];
    hud.showResults({
      ...result,
      best: save.bests[track.id],
      isNewBest,
      hasNext: true,
      nextTrackName: next.name,
    });
    hud.renderMenu({
      tracks: TRACKS,
      vehicles: PLAYER_VEHICLES,
      careerCash: save.cash,
      bests: formatSaveBests(),
      currentTrackId: state.selectedTrackId,
      currentVehicleId: state.selectedVehicleId,
    });
    audio.playCash(Math.max(100, Math.min(999999, result.cash)));
    audio.playTrick();
    particles.spawnCashBurst(new THREE.Vector3(
      state.session ? state.session.sim.getPlayer().x : 0,
      1.4,
      state.session ? state.session.sim.getPlayer().z : 0,
    ), Math.max(100, Math.min(999, Math.round(result.cash / 10))));
  };

  const restartRace = () => {
    if (state.building) return;
    hud.hideResults();
    hud.hidePause();
    state.phase = 'menu';
    startRace();
  };

  const goToNextTrack = () => {
    const index = TRACKS.findIndex((t) => t.id === state.selectedTrackId);
    const next = TRACKS[(index + 1) % TRACKS.length];
    state.selectedTrackId = next.id;
    save.trackId = next.id;
    persist();
    hud.hideResults();
    state.phase = 'menu';
    startRace();
  };

  // ---------------------------------------------------------------------
  // Event mapping (simulation -> audio / particles / camera / HUD)
  // ---------------------------------------------------------------------
  function findRivalVisual(rival) {
    const session = state.session;
    if (!session) return null;
    for (let i = 0; i < session.rivalVisuals.length; i += 1) {
      if (session.rivalVisuals[i].rival === rival) return session.rivalVisuals[i].visual;
    }
    return null;
  }

  function handleEvent(type, payload = {}) {
    const session = state.session;
    if (!session) return;
    switch (type) {
      case 'go': {
        state.goTimer = 0.9;
        hud.setCountdown('开打!', '');
        audio.playTrick();
        break;
      }
      case 'lap': {
        const lap = Math.min(payload.lap, payload.total);
        hud.showAlert(lap >= payload.total ? '最后一圈！' : `第 ${lap} 圈 / ${payload.total}`, 'info', 1900);
        audio.playTrick();
        break;
      }
      case 'bombSpawn': {
        hud.showAlert(
          payload.targetType === 'racer'
            ? '炸药已锁定！'
            : (payload.targetType === 'ped' ? '朝路人扔炸药！' : '炸药出手！'),
          'info',
          850,
        );
        break;
      }
      case 'bombExplode': {
        audio.playExplosion();
        cameraCtrl.addShake(payload.kos > 0 ? 0.95 : 0.65);
        particles.emitExplosion(new THREE.Vector3(payload.x, Math.max(0.8, payload.y), payload.z), 5.6);
        particles.emitSparks(new THREE.Vector3(payload.x, 0.9, payload.z), 34, 2.2);
        if (payload.peds > 0 || payload.traffic > 0) {
          particles.spawnCashBurst(new THREE.Vector3(payload.x, 1.4, payload.z), 220);
        }
        if (payload.kos > 0) {
          state.hitStop = Math.max(state.hitStop, 0.14);
        }
        if (payload.hitCount > 0 && payload.kos === 0) {
          hud.showAlert(`炸药命中 x${payload.hitCount}！`, 'ko', 1500);
        }
        break;
      }
      case 'bombEmpty': {
        hud.showAlert('没炸药了！等补给或冲氮气带', 'warn', 1400);
        break;
      }
      case 'bombReload': {
        if (payload.bombs <= 1) hud.showAlert('炸药补给 +1', 'info', 900);
        break;
      }
      case 'perfectStart': {
        hud.showAlert('完美起步！+180 · 氮气 +30', 'info', 1700);
        break;
      }
      case 'timeWarning': {
        hud.showAlert('剩余 30 秒！', 'danger', 1800);
        break;
      }
      case 'ram': {
        audio.playCrash();
        const crush = Boolean(payload.crush && payload.playerRam);
        cameraCtrl.addShake(crush ? 0.85 : 0.42);
        particles.emitSparks(new THREE.Vector3(payload.x, 1.0, payload.z), crush ? 40 : 22, crush ? 2.4 : 1.6);
        if (crush) {
          hud.showAlert(`碾碎 ${payload.target.name}！`, 'danger', 1100);
          state.hitStop = Math.max(state.hitStop, 0.045);
        }
        if (payload.playerDamage > 12) hud.hitFlash();
        break;
      }
      case 'rivalDamage': {
        if (payload.source === 'ram') {
          hud.popCombo(`+${Math.round(payload.amount)}`);
        }
        break;
      }
      case 'ko': {
        const visual = findRivalVisual(payload.rival);
        if (visual) {
          visual.setWrecked(true);
          const rider = visual.detachRider();
          if (rider) {
            rider.visible = true;
            const detach = {
              group: rider,
              rival: payload.rival,
              vx: payload.vx * 1.15 + (Math.random() - 0.5) * 5,
              vy: 8.5 + Math.random() * 3.5,
              vz: payload.vz * 1.15 + (Math.random() - 0.5) * 5,
              rx: (Math.random() - 0.5) * 12,
              rz: (Math.random() - 0.5) * 12,
              age: 0,
              spin: (Math.random() - 0.5) * 14,
            };
            session.detachedRiders.push(detach);
          }
        }
        particles.emitExplosion(new THREE.Vector3(payload.x, 1.2, payload.z), 5.2);
        particles.spawnCashBurst(new THREE.Vector3(payload.x, 1.5, payload.z), 300);
        // Only the player's own impact shakes/flashes the screen. A rival
        // wiped out by traffic or by another rival still has a world explosion,
        // but must not jolt the player's camera.
        const playerDown = payload.source === 'ram' || payload.source === 'bomb';
        if (playerDown) {
          cameraCtrl.addShake(0.72);
          state.hitStop = 0.16;
          hud.popCombo('K.O.');
        }
        hud.showAlert(`击倒 ${payload.rival ? payload.rival.name : '对手'}！+${payload.points || 650}`, 'ko', 2200);
        audio.playExplosion();
        break;
      }
      case 'rivalRevive': {
        const entry = session.rivalVisuals.find((item) => item.rival === payload.rival);
        if (entry) {
          for (let i = session.detachedRiders.length - 1; i >= 0; i -= 1) {
            const detach = session.detachedRiders[i];
            if (detach.rival !== payload.rival) continue;
            if (detach.group.parent) detach.group.parent.remove(detach.group);
            session.detachedRiders.splice(i, 1);
          }
          const index = session.rivalVisuals.indexOf(entry);
          entry.visual.dispose();
          entry.visual = createRivalVisual(payload.rival, index);
        }
        hud.showAlert(`${payload.name || '对手'} 复活，回来挨撞！`, 'warn', 1400);
        break;
      }
      case 'pedHit': {
        audio.playCrush();
        particles.emitSparks(new THREE.Vector3(payload.x, 1.0, payload.z), 10, 1.0);
        particles.spawnCashBurst(new THREE.Vector3(payload.x, 1.2, payload.z), 130);
        cameraCtrl.addShake(0.2);
        break;
      }
      case 'rivalPedHit': {
        break;
      }
      case 'playerDamage': {
        if (payload.amount >= 11) hud.hitFlash();
        break;
      }
      case 'wallHit': {
        audio.playCrash();
        particles.emitSparks(new THREE.Vector3(payload.x, 0.9, payload.z), 24, 1.8);
        cameraCtrl.addShake(0.45);
        hud.showAlert('撞护栏了！', 'warn', 1000);
        break;
      }
      case 'trafficHit': {
        audio.playCrash();
        const big = payload.destroyed || payload.crush;
        particles.emitSparks(new THREE.Vector3(payload.x, 1.0, payload.z), big ? 42 : 26, big ? 2.6 : 2);
        cameraCtrl.addShake(big ? 0.9 : 0.55);
        hud.hitFlash();
        hud.showAlert(
          payload.destroyed ? `撞毁 ${payload.car.name}！` : `撞上 ${payload.car.name}！`,
          big ? 'danger' : 'warn',
          1200,
        );
        if (big) state.hitStop = Math.max(state.hitStop, 0.035);
        break;
      }
      case 'trafficWrecked': {
        particles.emitSparks(new THREE.Vector3(payload.x, 1.0, payload.z), 32, 2.2);
        if (payload.byPlayer) {
          particles.spawnCashBurst(new THREE.Vector3(payload.x, 1.2, payload.z), 18);
        }
        break;
      }
      case 'rivalTrafficHit': {
        // Ambient AI collision: world sparks only, never a player camera shake.
        if (payload.destroyed) {
          particles.emitSparks(new THREE.Vector3(payload.x, 1.0, payload.z), 30, 2);
        }
        break;
      }
      case 'boostPad': {
        audio.playCash(120);
        const p = session.sim.getPlayer();
        particles.emitNitro(
          new THREE.Vector3(p.x, 0.9, p.z),
          new THREE.Vector3(-Math.sin(p.yaw), 0.2, -Math.cos(p.yaw)),
        );
        hud.showAlert(`氮气 +38 · 炸药 +1（${payload.bombs}）`, 'info', 1100);
        break;
      }
      case 'boostFx': {
        const p = session.sim.getPlayer();
        particles.emitNitro(
          new THREE.Vector3(p.x, 0.8, p.z),
          new THREE.Vector3(-Math.sin(p.yaw), 0.1, -Math.cos(p.yaw)),
        );
        break;
      }
      case 'rageStart': {
        hud.showAlert('狂暴模式启动！见谁撞谁', 'ko', 2600);
        cameraCtrl.addShake(0.6);
        const p = session.sim.getPlayer();
        particles.emitExplosion(new THREE.Vector3(p.x, 1.0, p.z), 4.2);
        audio.playExplosion();
        break;
      }
      case 'rageEnd': {
        hud.showAlert('狂暴结束，继续干', 'warn', 1500);
        break;
      }
      case 'wipeout': {
        const player = session.sim.getPlayer();
        const playerVisual = session.playerVisual;
        playerVisual.setWrecked(true);
        if (session.vehicle.kind === 'car') {
          sceneCtx.scene.attach(avatar.group);
          avatar.group.position.set(player.x, 0.8, player.z);
          avatar.group.rotation.set(0, 0, 0);
          avatar.group.visible = true;
        } else {
          avatar.group.updateWorldMatrix(true, false);
          avatar.getWorldPosition(tmpVec);
          sceneCtx.scene.attach(avatar.group);
          avatar.group.position.copy(tmpVec);
        }
        avatar.startRagdoll(new THREE.Vector3(
          payload.vx * 1.35 + Math.sin(player.yaw) * 4,
          7.6,
          payload.vz * 1.35 + Math.cos(player.yaw) * 4,
        ));
        playerVisual.root.visible = false;
        audio.playExplosion();
        cameraCtrl.addShake(0.85);
        hud.hitFlash();
        hud.showAlert(session.vehicle.kind === 'car' ? '车被炸翻了！' : '你被撞飞了！', 'danger', 2200);
        state.hitStop = 0.22;
        break;
      }
      case 'unstick': {
        hud.showAlert('卡住了？帮你回正', 'info', 1100);
        break;
      }
      case 'respawn': {
        const playerVisual = session.playerVisual;
        playerVisual.setWrecked(false);
        playerVisual.root.visible = true;
        mountAvatarForVehicle(session);
        cameraCtrl.addShake(0.15);
        hud.showAlert('重返赛道！', 'info', 1300);
        break;
      }
      case 'rivalFinish': {
        if (payload.rival) {
          hud.showAlert(`${payload.rival.name} 冲线了，P${payload.position}`, 'warn', 1400);
        }
        break;
      }
      case 'finish': {
        finishRace(payload);
        break;
      }
      default:
        break;
    }
  }

  // ---------------------------------------------------------------------
  // Visual sync
  // ---------------------------------------------------------------------
  function syncPlayer(session, dt) {
    const p = session.sim.getPlayer();
    const visual = session.playerVisual;
    visual.setPose({
      x: p.x,
      z: p.z,
      y: 0.02,
      yaw: p.yaw,
      lean: p.lean,
      pitch: 0,
      steer: p.steerVis,
      wheelSpin: p.wheelSpin,
    });

    const camMode = cameraCtrl.getMode();
    if (!p.wipeout) {
      const cockpit = camMode === 'cockpit';
      session.playerVisual.root.visible = !cockpit;
      avatar.group.visible = session.vehicle.kind === 'bike' && !cockpit;
      avatar.setSteerAngle(p.steerVis);
    } else {
      avatar.group.visible = avatar.isRagdolling();
    }

    // Speed dust / tyre smoke.
    if (p.offroad && p.speedKmh > 25 && Math.random() < dt * 24) {
      particles.emitDust(new THREE.Vector3(p.x, 0.3, p.z), 3);
    }
    if (p.health < 38 && !p.wipeout && Math.random() < dt * 8) {
      particles.emitSmoke(new THREE.Vector3(p.x, 0.9, p.z), 0.7);
    }
    if (p.boosting && Math.random() < dt * 18) {
      particles.addSkidMark(new THREE.Vector3(p.x, 0.05, p.z), p.yaw, 0.5);
    }
  }

  const syncTrafficVisuals = (session) => {
    const traffic = session.sim.getTraffic();
    const alive = new Set();
    for (let i = 0; i < traffic.length; i += 1) {
      const t = traffic[i];
      alive.add(t.id);
      let entry = session.trafficVisuals.get(t.id);
      if (!entry) {
        const visual = createCarVisual({
          color: t.color,
          accent: t.accent,
          kind: t.kind,
        });
        sceneCtx.scene.add(visual.root);
        entry = { visual };
        session.trafficVisuals.set(t.id, entry);
      }
      entry.visual.setWrecked(t.destroyed);
      entry.visual.setPose({
        x: t.x,
        z: t.z,
        y: Math.max(0.02, t.airY || 0),
        yaw: t.yaw,
        lean: 0,
        pitch: 0,
        wheelSpin: t.wheelSpin,
        roll: t.destroyed ? (t.tumble || 0) : 0,
        airPitch: t.destroyed ? Math.sin(t.tumble || 0) * 0.35 : 0,
      });
    }
    for (const [id, entry] of session.trafficVisuals) {
      if (alive.has(id)) continue;
      entry.visual.dispose();
      session.trafficVisuals.delete(id);
    }
  };

  function syncSessionVisuals(session, dt) {
    const sim = session.sim;
    syncPlayer(session, dt);

    for (let i = 0; i < session.rivalVisuals.length; i += 1) {
      const entry = session.rivalVisuals[i];
      const r = entry.rival;
      if (r.finished && r.finishTime && session.time - r.finishTime > 1.8) {
        entry.visual.root.visible = false;
        continue;
      }
      entry.visual.root.visible = true;
      entry.visual.setPose({
        x: r.x,
        z: r.z,
        y: 0.02,
        yaw: r.yaw,
        lean: r.ko ? 0 : r.lean,
        pitch: 0,
        steer: r.steerVis,
        wheelSpin: r.wheelSpin,
      });
    }

    syncTrafficVisuals(session);

    const peds = sim.getPeds();
    for (let i = 0; i < peds.length; i += 1) {
      const ped = peds[i];
      const visual = session.pedPool.pool[i];
      if (!visual) continue;
      if (ped.ragdoll) {
        visual.root.visible = true;
        visual.root.position.set(ped.x, Math.max(0, ped.y), ped.z);
        visual.root.rotation.set(ped.rot * 0.7, 0, ped.rot);
      } else if (ped.active) {
        visual.root.visible = true;
        visual.reset();
        const sample = session.path.getSample(ped.s);
        const rx = -sample.tz * ped.dir;
        const rz = sample.tx * ped.dir;
        visual.root.rotation.y = Math.atan2(rx, rz);
        visual.root.position.set(ped.x, 0, ped.z);
        visual.walk(ped.walkPhase, clamp(Math.hypot(ped.vx || 0, ped.vz || 0) > 0 ? 1 : 0.8, 0.5, 1.2));
      } else {
        visual.root.visible = false;
      }
    }

    // Detached rival riders tumble in world space.
    for (let i = 0; i < session.detachedRiders.length; i += 1) {
      const d = session.detachedRiders[i];
      d.age += dt;
      d.vy -= 22 * dt;
      d.group.position.x += d.vx * dt;
      d.group.position.y += d.vy * dt;
      d.group.position.z += d.vz * dt;
      d.group.rotation.x += d.rx * dt;
      d.group.rotation.y += d.spin * dt;
      d.group.rotation.z += d.rz * dt;
      if (d.group.position.y < 0.35) {
        d.group.position.y = 0.35;
        if (d.vy < -2) {
          d.vy = -d.vy * 0.34;
          d.vx *= 0.72;
          d.vz *= 0.72;
          d.rx *= 0.66;
          d.rz *= 0.66;
        } else {
          d.vy = 0;
          d.vx *= Math.exp(-4 * dt);
          d.vz *= Math.exp(-4 * dt);
          d.rx *= Math.exp(-4 * dt);
          d.rz *= Math.exp(-4 * dt);
        }
      }
      if (d.age > 9) d.group.visible = false;
    }

    syncBombVisuals(session, dt);
  }

  const requestBomb = (direction = 'auto') => {
    if (state.phase !== 'race' || !state.session) return;
    let finalDirection = direction || 'auto';
    if (finalDirection === 'auto') {
      const input = getInput();
      if (input.steer > 0.35) finalDirection = 'left';
      else if (input.steer < -0.35) finalDirection = 'right';
    }
    state.session.sim.queueBomb(finalDirection);
  };

  // ---------------------------------------------------------------------
  // HUD controller
  // ---------------------------------------------------------------------
  const hud = createHudController({
    onStartRace: () => startRace(),
    onSelectTrack: (id) => {
      if (state.phase !== 'menu') return;
      state.selectedTrackId = getTrackById(id).id;
      save.trackId = state.selectedTrackId;
      persist();
      hud.updateMenuSelection({
        trackId: state.selectedTrackId,
        vehicleId: state.selectedVehicleId,
        bests: formatSaveBests(),
        tracks: TRACKS,
      });
      buildPreview(state.selectedTrackId);
      audio.unlock();
      audio.playButton();
    },
    onSelectVehicle: (id) => {
      state.selectedVehicleId = getPlayerVehicleById(id).id;
      save.vehicleId = state.selectedVehicleId;
      persist();
      hud.updateMenuSelection({
        trackId: state.selectedTrackId,
        vehicleId: state.selectedVehicleId,
        bests: formatSaveBests(),
        tracks: TRACKS,
      });
      audio.playButton();
    },
    onPause: () => pauseGame(),
    onResume: () => resumeGame(),
    onRestart: () => restartRace(),
    onQuit: () => quitToMenu(),
    onNextTrack: () => goToNextTrack(),
    onReplay: () => restartRace(),
    onResultsMenu: () => quitToMenu(),
    onToggleSound: () => {
      audio.unlock();
      const next = !audio.isMuted();
      audio.setMuted(next);
      hud.setMuted(next);
      if (!next) audio.playButton();
    },
    onBomb: (direction) => requestBomb(direction),
    onOpenGarage: () => openGarage(),
    onGarageClose: () => closeGarage(),
    onGarageSelect: (id) => switchPlayerVehicle(id),
    onCycleCamera: () => cycleCameraPreset(),
    onCameraPreset: (preset) => applyCameraPreset(preset),
    onCameraChange: (next) => applyCameraSettings(next),
    onRage: () => {
      if (state.phase !== 'race' || !state.session) return;
      const rage = state.session.sim.getRage();
      if (rage.active) return;
      if (rage.value < 100) {
        hud.showAlert('怒气不足，多撞多扔炸药！', 'warn', 1200);
        return;
      }
      state.session.sim.queueRage();
    },
  });

  const CAMERA_PRESETS = Object.freeze({
    chase_far: { mode: 'chase', distance: 1.02, height: 1.02 },
    chase_close: { mode: 'chase', distance: 0.78, height: 0.82 },
    cockpit: { mode: 'cockpit', distance: 0.9, height: 0.95 },
    orbit_close: { mode: 'orbit_close', distance: 0.9, height: 0.95 },
  });
  const CAMERA_ORDER = ['chase_far', 'chase_close', 'cockpit', 'orbit_close'];

  const applyCameraSettings = (next = {}, saveIt = true) => {
    const merged = {
      ...state.cameraSettings,
      ...next,
    };
    if (!CAMERA_PRESETS[merged.preset]) merged.preset = 'chase_far';
    merged.distance = clamp(Number(merged.distance) || DEFAULT_CAMERA.distance, 0.65, 1.5);
    merged.height = clamp(Number(merged.height) || DEFAULT_CAMERA.height, 0.65, 1.5);
    merged.fov = clamp(Number(merged.fov) || 0, -8, 14);
    state.cameraSettings = merged;
    cameraCtrl.setChaseDistanceScale(merged.distance);
    cameraCtrl.setChaseHeightScale(merged.height);
    cameraCtrl.setFovOffset(merged.fov);
    const preset = CAMERA_PRESETS[merged.preset];
    if (preset) cameraCtrl.setMode(preset.mode);
    hud.renderCamera(merged);
    if (state.session) syncPlayer(state.session, 1 / 60);
    if (saveIt) {
      save.camera = { ...merged };
      persist();
    }
  };

  const applyCameraPreset = (presetName) => {
    const preset = CAMERA_PRESETS[presetName];
    if (!preset) return;
    applyCameraSettings({
      preset: presetName,
      distance: preset.distance,
      height: preset.height,
      fov: state.cameraSettings.fov,
    });
    audio.playButton();
  };

  const cycleCameraPreset = () => {
    const index = CAMERA_ORDER.indexOf(state.cameraSettings.preset);
    const next = CAMERA_ORDER[(index + 1) % CAMERA_ORDER.length];
    applyCameraPreset(next);
    hud.showAlert(
      next === 'chase_far' ? '追尾远景' : (next === 'chase_close' ? '追尾近景' : (next === 'cockpit' ? '驾驶舱' : '环绕视角')),
      'info',
      900,
    );
  };

  // Mouse wheel / trackpad zoom adjusts chase distance without opening pause.
  const onCameraWheel = (event) => {
    if (state.phase !== 'race' && state.phase !== 'paused') return;
    event.preventDefault();
    const step = event.deltaY > 0 ? 0.06 : -0.06;
    const preset = state.cameraSettings.preset.startsWith('chase')
      ? state.cameraSettings.preset
      : 'chase_close';
    applyCameraSettings({
      preset,
      distance: clamp(state.cameraSettings.distance + step, 0.65, 1.5),
    });
  };
  canvas.addEventListener('wheel', onCameraWheel, { passive: false });

  hud.setMuted(false);
  hud.renderMenu({
    tracks: TRACKS,
    vehicles: PLAYER_VEHICLES,
    careerCash: save.cash,
    bests: formatSaveBests(),
    currentTrackId: state.selectedTrackId,
    currentVehicleId: state.selectedVehicleId,
  });
  hud.showMenu();
  applyCameraSettings(state.cameraSettings, false);

  // ---------------------------------------------------------------------
  // Input
  // ---------------------------------------------------------------------
  const controlKeys = new Set([
    'KeyW', 'KeyA', 'KeyS', 'KeyD',
    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
    'Space', 'ShiftLeft', 'ShiftRight',
  ]);

  const onKeyDown = (e) => {
    const code = e.code;
    if (controlKeys.has(code)) {
      e.preventDefault();
      keys.add(code);
    }
    if (e.repeat) return;

    if (code === 'Escape') {
      if (hud.isGarageOpen()) closeGarage();
      else if (state.phase === 'race') pauseGame();
      else if (state.phase === 'paused') resumeGame();
      else if (state.phase === 'results') quitToMenu();
      return;
    }
    if (state.phase === 'race') {
      if (code === 'Space') {
        requestBomb('auto');
      } else if (code === 'KeyJ') {
        requestBomb('left');
      } else if (code === 'KeyK') {
        requestBomb('right');
      } else if (code === 'KeyL') {
        requestBomb('forward');
      } else if (code === 'KeyG') {
        openGarage();
      } else if (code === 'KeyF') {
        const rage = state.session?.sim.getRage();
        if (rage) {
          if (rage.value >= 100 || rage.active) state.session.sim.queueRage();
          else hud.showAlert('怒气不足，多撞多扔炸药！', 'warn', 1200);
        }
      } else if (code === 'KeyC') {
        cycleCameraPreset();
      } else if (code === 'KeyM') {
        const next = !audio.isMuted();
        audio.setMuted(next);
        hud.setMuted(next);
      } else if (code === 'KeyR') {
        state.session?.sim.forceRespawn();
      }
    }
    audio.unlock();
  };

  const onKeyUp = (e) => {
    keys.delete(e.code);
  };

  const onBlur = () => {
    keys.clear();
    hud.clearTouch();
  };

  window.addEventListener('keydown', onKeyDown, { passive: false });
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  window.addEventListener('pointerdown', () => audio.unlock(), { once: true });

  const getInput = () => {
    const touch = hud.getTouchInput();
    const keySteer = (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0)
      + (keys.has('KeyD') || keys.has('ArrowRight') ? -1 : 0);
    return {
      throttle: keys.has('KeyW') || keys.has('ArrowUp') || touch.throttle,
      brake: keys.has('KeyS') || keys.has('ArrowDown') || touch.brake,
      boost: keys.has('ShiftLeft') || keys.has('ShiftRight') || touch.boost,
      steer: clamp(keySteer + touch.steer, -1, 1),
    };
  };

  const getCameraTarget = () => {
    const session = state.session;
    if (!session) {
      return {
        position: [0, 4, 0],
        velocity: [0, 0, 0],
        yaw: 0,
        speedKmh: 0,
        dimensions: { w: 2, h: 1.5, l: 2.4 },
        cockpitOffset: [0, 1.05, 0.45],
      };
    }
    const p = session.sim.getPlayer();
    const def = session.vehicle;
    const dimensions = def.dimensions || { w: 1.2, h: 1.6, l: 2.4 };
    const cockpitOffset = def.cockpitOffset || [0, 1.05, 0.45];
    if (p.wipeout) {
      // Keep the crash camera on the track instead of chasing the ragdoll into
      // roadside geometry; the tumble still happens in the shot.
      return {
        position: [p.x, 0.35, p.z],
        velocity: [0, 0, 0],
        yaw: p.yaw,
        speedKmh: 0,
        dimensions,
        cockpitOffset,
      };
    }
    return {
      position: [p.x, 0.1, p.z],
      velocity: [p.vx, 0, p.vz],
      yaw: p.yaw,
      speedKmh: p.speedKmh,
      dimensions,
      cockpitOffset,
      snap: false,
    };
  };

  const getProgressRatio = (snap) => {
    const path = state.path;
    if (!path) return 0;
    const startS = path.length - 14;
    const player = snap.player;
    const raw = (player.lap === 0 ? player.s - startS : player.lap * path.length + player.s - startS);
    const total = path.length * snap.totalLaps + (path.length - startS);
    return clamp(raw / total, 0, 1);
  };

  // ---------------------------------------------------------------------
  // Loop
  // ---------------------------------------------------------------------
  let loop = null;

  const previewCamera = (dt) => {
    state.previewTime += dt;
    const world = state.trackWorld;
    if (!world) {
      sceneCtx.camera.position.set(0, 14, -26);
      sceneCtx.camera.lookAt(0, 2, 0);
      return;
    }
    const s = world.path.length * 0.06;
    const p = world.path.getSample(s);
    const look = world.path.getSample(s + 46);
    const angle = state.previewTime * 0.11;
    const radius = 21;
    sceneCtx.camera.position.set(
      p.x + Math.sin(angle) * radius - p.tx * 8,
      7.2,
      p.z + Math.cos(angle) * radius - p.tz * 8,
    );
    sceneCtx.camera.lookAt(look.x, 1.6, look.z);
    sceneCtx.updateSunTarget(p.x, p.z);
    world.update(dt, [p.x, 0, p.z], { countdown: 4 });
  };

  const onUpdate = (fixedDt) => {
    const dt = fixedDt;
    if (state.phase === 'menu') {
      previewCamera(dt);
      particles.update(dt, sessionGroundY);
      avatar.updateRagdoll(dt, sessionGroundY);
      audio.updateEngine(0, 1, false, false);
      return;
    }

    const session = state.session;
    if (!session) {
      previewCamera(dt);
      return;
    }

    if (state.phase === 'race' && !state.paused) {
      let simDt = dt;
      if (state.hitStop > 0) {
        state.hitStop = Math.max(0, state.hitStop - dt);
        simDt = dt * 0.32;
      }
      session.sim.update(simDt, getInput());
      session.time += dt;
      session.world.update(dt, [session.sim.getPlayer().x, 0, session.sim.getPlayer().z], {
        countdown: 0,
      });
      syncSessionVisuals(session, dt);
      particles.update(dt, sessionGroundY);
      avatar.updateRagdoll(dt, sessionGroundY);

      const snap = session.sim.getSnapshot();
      state.lastSnapshot = snap;

      // Countdown presentation.
      if (snap.phase === 'countdown') {
        const number = Math.min(3, Math.max(1, Math.ceil(snap.countdown)));
        hud.setCountdown(String(number), number === 1 ? '按住油门！完美起步' : '准备扔炸药');
        if (number !== state.lastCountdown) {
          state.lastCountdown = number;
          audio.playButton();
        }
      } else if (state.goTimer > 0) {
        state.goTimer = Math.max(0, state.goTimer - dt);
        if (state.goTimer <= 0) hud.hideCountdown();
      }

      cameraCtrl.update(dt, getCameraTarget());
      // Keep the chase camera inside the guardrails so the neon edge ribbon
      // never fills the screen when the vehicle hugs a wall.
      if (cameraCtrl.getMode() !== 'cockpit' && !snap.player.wipeout) {
        const cam = sceneCtx.camera.position;
        const proj = session.path.project(cam.x, cam.z);
        const maxSide = session.world.halfWidth - 0.9;
        if (Math.abs(proj.side) > maxSide) {
          const sign = proj.side >= 0 ? 1 : -1;
          const push = Math.abs(proj.side) - maxSide;
          cam.x -= proj.rx * sign * Math.min(push, 3.5);
          cam.z -= proj.rz * sign * Math.min(push, 3.5);
          const p = snap.player;
          sceneCtx.camera.lookAt(
            p.x + Math.sin(p.yaw) * 3.5,
            1.15,
            p.z + Math.cos(p.yaw) * 3.5,
          );
        }
      }
      sceneCtx.updateSunTarget(snap.player.x, snap.player.z);

      const maxKmh = session.vehicle.maxSpeed * 3.6;
      const ratio = snap.player.wipeout ? 0 : clamp(snap.player.speedKmh / maxKmh, 0, 1.4);
      audio.updateEngine(
        0.12 + ratio,
        0.9 + ratio * 0.4,
        snap.player.boosting || snap.player.rageActive,
        false,
      );

      hud.render(snap, {
        path: session.path,
        racers: session.sim.getRacers(),
        traffic: session.sim.getTraffic(),
        progressRatio: getProgressRatio(snap),
      });
    } else if (state.phase === 'results') {
      particles.update(dt, sessionGroundY);
      avatar.updateRagdoll(dt, sessionGroundY);
      const snap = state.lastSnapshot;
      if (snap) {
        cameraCtrl.update(dt * 0.4, getCameraTarget());
      }
      audio.updateEngine(0, 1, false, false);
    } else if (state.phase === 'paused') {
      cameraCtrl.update(dt, getCameraTarget());
      audio.updateEngine(0, 1, false, false);
    }
  };

  const onRender = () => {
    if (loop && loop.isFirstRafDone()) sceneCtx.markFirstRafDone();
    sceneCtx.renderer.render(sceneCtx.scene, sceneCtx.camera);
  };

  loop = createGameLoop({
    fixedDt: 1 / 60,
    isSoftwareGpu: sceneCtx.isSoftwareGpu,
    onUpdate,
    onRender,
  });

  // Expose a narrow automation seam for screenshots / smoke tests.
  window.__ROAD_RAGE__ = {
    getState: () => ({
      phase: state.phase,
      paused: state.paused,
      selectedTrackId: state.selectedTrackId,
      selectedVehicleId: state.selectedVehicleId,
      hasTrack: Boolean(state.trackWorld),
      careerCash: save.cash,
      bests: save.bests,
    }),
    getSnapshot: () => (state.session ? state.session.sim.getSnapshot() : null),
    getPath: () => state.path,
    getTraffic: () => (state.session ? state.session.sim.getTraffic().map((t) => ({ id: t.id, kind: t.kind, name: t.name, mass: t.mass, health: t.health, destroyed: t.destroyed, airY: t.airY, tumble: t.tumble, x: t.x, z: t.z })) : []),
    getRacers: () => (state.session ? state.session.sim.getRacers() : []),
    getPlayerRaw: () => (state.session ? state.session.sim.getPlayer() : null),
    getTrafficRaw: () => (state.session ? state.session.sim.getTraffic() : []),
    startRace,
    pauseGame,
    resumeGame,
    quitToMenu,
    restartRace,
    nextTrack: goToNextTrack,
    selectTrack: (id) => {
      if (state.phase !== 'menu') return;
      state.selectedTrackId = getTrackById(id).id;
      save.trackId = state.selectedTrackId;
      persist();
      hud.updateMenuSelection({
        trackId: state.selectedTrackId,
        vehicleId: state.selectedVehicleId,
        bests: formatSaveBests(),
        tracks: TRACKS,
      });
      buildPreview(state.selectedTrackId);
    },
    selectVehicle: (id) => {
      state.selectedVehicleId = getPlayerVehicleById(id).id;
      save.vehicleId = state.selectedVehicleId;
      persist();
    },
    selectBike: (id) => {
      state.selectedVehicleId = getPlayerVehicleById(id).id;
      save.vehicleId = state.selectedVehicleId;
      persist();
    },
    stepFrames: (n) => loop.stepFrames(n),
    advance: (n) => {
      const steps = Math.max(0, Math.min(20000, Math.floor(Number(n) || 0)));
      for (let i = 0; i < steps; i += 1) onUpdate(1 / 60);
    },
    renderNow: () => onRender(),
  };

  // Kick off the first preview after the first paint so the menu appears fast.
  requestAnimationFrame(() => {
    if (state.phase === 'menu' && !state.trackWorld) {
      buildPreview(state.selectedTrackId);
    }
  });

  window.addEventListener('pagehide', () => {
    canvas.removeEventListener('wheel', onCameraWheel);
    loop.stop();
    disposeSession();
    disposeTrackWorld();
    hud.dispose();
    particles.dispose();
    avatar.dispose();
    cameraCtrl.dispose();
    audio.dispose();
    textures.dispose();
    sceneCtx.dispose();
  }, { once: true });

  loop.start();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
} else {
  bootstrap();
}
