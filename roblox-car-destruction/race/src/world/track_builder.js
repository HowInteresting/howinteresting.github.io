/**
 * Builds the 3D race track, scenery, start gate, boost pads and weather.
 *
 * Everything is generated procedurally from the closed centreline in
 * data/tracks.js, so each track is a self-contained scene without external
 * assets. Materials use the shared procedural texture library from the host
 * game and keep metalness <= 0.20 (the host's iPad material guardrail).
 */

import * as THREE from '../../../vendor/three.module.min.js';
import { createRng } from '../sim/path.js';

const TWO_PI = Math.PI * 2;

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

function makeCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

function makeTexture(canvas, repeat = true) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  tex.needsUpdate = true;
  return tex;
}

function makeWindowTexture() {
  const canvas = makeCanvas(256, 256);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#101426';
  ctx.fillRect(0, 0, 256, 256);
  const rng = createRng(4117);
  const cols = 8;
  const rows = 10;
  const cw = 256 / cols;
  const ch = 256 / rows;
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      const lit = rng();
      if (lit > 0.52) {
        const warm = rng() > 0.35;
        ctx.fillStyle = warm
          ? `rgba(255, 208, 112, ${0.55 + rng() * 0.45})`
          : `rgba(120, 220, 255, ${0.4 + rng() * 0.5})`;
        ctx.fillRect(x * cw + cw * 0.18, y * ch + ch * 0.2, cw * 0.56, ch * 0.5);
      } else {
        ctx.fillStyle = 'rgba(44, 54, 84, 0.8)';
        ctx.fillRect(x * cw + cw * 0.18, y * ch + ch * 0.2, cw * 0.56, ch * 0.5);
      }
    }
  }
  return makeTexture(canvas, true);
}

function makeCheckerTexture() {
  const canvas = makeCanvas(256, 64);
  const ctx = canvas.getContext('2d');
  const size = 32;
  for (let y = 0; y < 2; y += 1) {
    for (let x = 0; x < 8; x += 1) {
      ctx.fillStyle = (x + y) % 2 === 0 ? '#f8fafc' : '#111827';
      ctx.fillRect(x * size, y * size, size, size);
    }
  }
  return makeTexture(canvas, false);
}

function makeChevronTexture() {
  const canvas = makeCanvas(128, 256);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 128, 256);
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < 3; i += 1) {
    const y = 28 + i * 72;
    ctx.beginPath();
    ctx.moveTo(10, y + 34);
    ctx.lineTo(64, y);
    ctx.lineTo(118, y + 34);
    ctx.lineTo(118, y + 58);
    ctx.lineTo(64, y + 24);
    ctx.lineTo(10, y + 58);
    ctx.closePath();
    ctx.fill();
  }
  return makeTexture(canvas, false);
}

function makeRoadRibbon(path, halfWidth, y, offset = 0) {
  const samples = path.samples;
  const n = samples.length;
  const positions = new Float32Array((n + 1) * 2 * 3);
  const uvs = new Float32Array((n + 1) * 2 * 2);
  const indices = [];

  for (let i = 0; i <= n; i += 1) {
    const p = samples[i % n];
    const s = i === n ? path.length : p.s;
    const rx = -p.tz;
    const rz = p.tx;
    const w = offset + halfWidth;
    const w2 = offset - halfWidth;
    const o = i * 6;
    positions[o] = p.x + rx * w;
    positions[o + 1] = y;
    positions[o + 2] = p.z + rz * w;
    positions[o + 3] = p.x + rx * w2;
    positions[o + 4] = y;
    positions[o + 5] = p.z + rz * w2;

    const uo = i * 4;
    uvs[uo] = 1;
    uvs[uo + 1] = s / 7;
    uvs[uo + 2] = 0;
    uvs[uo + 3] = s / 7;
  }

  for (let i = 0; i < n; i += 1) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, c, b, b, c, d);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildInstanced(geometry, material, items) {
  if (!items.length) return null;
  const mesh = new THREE.InstancedMesh(geometry, material, items.length);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < items.length; i += 1) {
    const it = items[i];
    dummy.position.set(it.x, it.y, it.z);
    dummy.rotation.set(it.rx || 0, it.ry || 0, it.rz || 0);
    dummy.scale.set(it.sx ?? 1, it.sy ?? 1, it.sz ?? 1);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    if (it.color && mesh.setColorAt) {
      mesh.setColorAt(i, new THREE.Color(it.color));
    }
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false;
  return mesh;
}

function pickColor(rng, palette) {
  return palette[Math.floor(rng() * palette.length) % palette.length];
}

/**
 * Applies a track theme to the shared scene (sky, fog, lights, clouds).
 */
export function applyTheme(sceneCtx, theme) {
  const { scene, hemiLight, sunLight, rimLight, cloudGroup } = sceneCtx;
  scene.background = new THREE.Color(theme.sky);
  if (scene.fog) {
    scene.fog.color = new THREE.Color(theme.fog);
    scene.fog.near = theme.fogNear;
    scene.fog.far = theme.fogFar;
  }
  hemiLight.color = new THREE.Color(theme.hemiSky);
  hemiLight.groundColor = new THREE.Color(theme.hemiGround);
  hemiLight.intensity = theme.hemiIntensity;
  sunLight.color = new THREE.Color(theme.sun);
  sunLight.intensity = theme.sunIntensity;
  rimLight.color = new THREE.Color(theme.rim);
  rimLight.intensity = theme.rimIntensity;
  if (cloudGroup) cloudGroup.visible = Boolean(theme.clouds);
}

/**
 * Builds the complete track scene.
 *
 * @param {object} options
 * @param {object} options.sceneCtx result of createSceneContext()
 * @param {object} options.textures shared texture library
 * @param {object} options.track track definition from data/tracks.js
 * @param {object} options.path result of createTrackPath()
 */
export function createTrackWorld({ sceneCtx, textures, track, path }) {
  const { scene } = sceneCtx;
  const theme = track.theme;
  const halfWidth = track.width * 0.5;
  const root = new THREE.Group();
  root.name = `race_track_${track.id}`;
  scene.add(root);

  const ownedGeoms = [];
  const ownedMats = [];
  const ownedTextures = [];
  const trackGeom = (g) => {
    ownedGeoms.push(g);
    return g;
  };
  const trackMat = (m) => {
    ownedMats.push(m);
    return m;
  };
  const trackTex = (t) => {
    ownedTextures.push(t);
    return t;
  };

  applyTheme(sceneCtx, theme);

  // ---------------------------------------------------------------------
  // Ground
  // ---------------------------------------------------------------------
  const groundBase = theme.id === 'desert'
    ? textures.dirtSand
    : (theme.id === 'dock' ? textures.concretePad : textures.asphaltRoad);
  const groundTex = trackTex(groundBase.clone());
  groundTex.wrapS = THREE.RepeatWrapping;
  groundTex.wrapT = THREE.RepeatWrapping;
  groundTex.repeat.set(theme.id === 'desert' ? 90 : 60, theme.id === 'desert' ? 90 : 60);
  groundTex.needsUpdate = true;
  const groundMat = trackMat(new THREE.MeshStandardMaterial({
    map: groundTex,
    color: new THREE.Color(theme.ground),
    roughness: 0.96,
    metalness: 0.02,
  }));
  const groundGeo = trackGeom(new THREE.PlaneGeometry(760, 760, 1, 1));
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.12;
  ground.receiveShadow = true;
  ground.name = 'race_ground';
  root.add(ground);

  if (theme.id === 'dock') {
    const waterMat = trackMat(new THREE.MeshStandardMaterial({
      color: 0x071722,
      roughness: 0.28,
      metalness: 0.18,
      transparent: true,
      opacity: 0.92,
    }));
    const water = new THREE.Mesh(trackGeom(new THREE.PlaneGeometry(760, 760)), waterMat);
    water.rotation.x = -Math.PI / 2;
    water.position.y = -0.8;
    water.name = 'race_water';
    root.add(water);
  }

  // ---------------------------------------------------------------------
  // Road ribbon + lane markings + curbs + guardrails
  // ---------------------------------------------------------------------
  const roadTexKey = theme.road === 'dirt' ? 'dirtSand' : 'asphaltRoad';
  const roadTex = textures[roadTexKey];
  const roadMat = trackMat(new THREE.MeshStandardMaterial({
    map: roadTex,
    color: new THREE.Color(theme.roadTint),
    roughness: theme.road === 'metal' ? 0.55 : 0.9,
    metalness: theme.road === 'metal' ? 0.18 : 0.05,
  }));
  const roadGeo = trackGeom(makeRoadRibbon(path, halfWidth, 0.02));
  const road = new THREE.Mesh(roadGeo, roadMat);
  road.receiveShadow = true;
  road.name = 'race_road';
  root.add(road);

  // Solid neon edge lines.
  const edgeColor = theme.id === 'desert' ? 0xfef3c7 : theme.accent;
  const edgeMat = trackMat(new THREE.MeshBasicMaterial({ color: edgeColor }));
  const edgeHeight = 0.045;
  for (const side of [-1, 1]) {
    const geo = trackGeom(makeRoadRibbon(path, 0.13, edgeHeight, side * (halfWidth - 0.45)));
    const mesh = new THREE.Mesh(geo, edgeMat);
    mesh.name = `race_edge_${side}`;
    root.add(mesh);
  }

  // Centre dashes (instanced boxes).
  const dashGeo = trackGeom(new THREE.BoxGeometry(0.16, 0.03, 3.6));
  const dashMat = trackMat(new THREE.MeshBasicMaterial({ color: theme.id === 'desert' ? 0xfff7d6 : 0xe2e8f0 }));
  const dashItems = [];
  for (let s = 0; s < path.length; s += 11) {
    const p = path.getSample(s);
    if (track.id === 'volcano' && Math.floor(s / 11) % 5 === 0) continue;
    dashItems.push({ x: p.x, y: 0.05, z: p.z, ry: Math.atan2(p.tx, p.tz) });
  }
  const dashes = buildInstanced(dashGeo, dashMat, dashItems);
  if (dashes) {
    dashes.name = 'race_dashes';
    root.add(dashes);
  }

  // Alternating red/white curbs.
  const curbGeo = trackGeom(new THREE.BoxGeometry(0.42, 0.15, 2.6));
  const curbMatRed = trackMat(new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.8 }));
  const curbMatWhite = trackMat(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.8 }));
  const curbRed = [];
  const curbWhite = [];
  let curbIdx = 0;
  for (let s = 0; s < path.length; s += 2.8) {
    const p = path.getSample(s);
    const ry = Math.atan2(p.tx, p.tz);
    for (const side of [-1, 1]) {
      const rx = -p.tz;
      const rz = p.tx;
      const item = {
        x: p.x + rx * side * (halfWidth + 0.16),
        y: 0.07,
        z: p.z + rz * side * (halfWidth + 0.16),
        ry,
      };
      if (curbIdx % 2 === 0) curbRed.push(item);
      else curbWhite.push(item);
    }
    curbIdx += 1;
  }
  const curbsA = buildInstanced(curbGeo, curbMatRed, curbRed);
  const curbsB = buildInstanced(curbGeo, curbMatWhite, curbWhite);
  if (curbsA) root.add(curbsA);
  if (curbsB) root.add(curbsB);

  // Guardrail ribbons + instanced posts.
  const railOffset = halfWidth + 1.15;
  const railMat = trackMat(new THREE.MeshStandardMaterial({
    color: new THREE.Color(theme.rail),
    roughness: 0.45,
    metalness: 0.18,
    emissive: new THREE.Color(theme.rail),
    emissiveIntensity: theme.id === 'desert' ? 0.04 : 0.35,
    side: THREE.DoubleSide,
  }));
  // Thin horizontal top rails read as guardrails without becoming a giant
  // vertical wall when the camera hugs the inside of a tight corner.
  for (const side of [-1, 1]) {
    const topRail = new THREE.Mesh(
      trackGeom(makeRoadRibbon(path, 0.09, 0.84, side * railOffset)),
      railMat,
    );
    topRail.name = `race_rail_${side}`;
    root.add(topRail);
    const midRail = new THREE.Mesh(
      trackGeom(makeRoadRibbon(path, 0.055, 0.46, side * railOffset)),
      railMat,
    );
    midRail.name = `race_rail_mid_${side}`;
    root.add(midRail);
  }
  const postGeo = trackGeom(new THREE.BoxGeometry(0.16, 0.9, 0.16));
  const postMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.7, metalness: 0.15 }));
  const postItems = [];
  for (let s = 0; s < path.length; s += 7) {
    const p = path.getSample(s);
    for (const side of [-1, 1]) {
      postItems.push({
        x: p.x - p.tz * side * railOffset,
        y: 0.45,
        z: p.z + p.tx * side * railOffset,
      });
    }
  }
  const posts = buildInstanced(postGeo, postMat, postItems);
  if (posts) root.add(posts);

  // ---------------------------------------------------------------------
  // Start / finish gate + checkered line
  // ---------------------------------------------------------------------
  const start = path.getSample(0);
  const gateGroup = new THREE.Group();
  gateGroup.name = 'race_start_gate';
  const gateYaw = Math.atan2(start.tx, start.tz);
  gateGroup.position.set(start.x, 0, start.z);
  gateGroup.rotation.y = gateYaw;

  const gateMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.55,
    metalness: 0.18,
  }));
  const gateAccentMat = trackMat(new THREE.MeshStandardMaterial({
    color: new THREE.Color(theme.accent),
    roughness: 0.35,
    metalness: 0.1,
    emissive: new THREE.Color(theme.accent),
    emissiveIntensity: 0.55,
  }));
  const pillarGeo = trackGeom(new THREE.BoxGeometry(0.8, 7.2, 0.8));
  for (const side of [-1, 1]) {
    const pillar = new THREE.Mesh(pillarGeo, gateMat);
    pillar.position.set(side * (halfWidth + 1.7), 3.6, 0);
    pillar.castShadow = true;
    gateGroup.add(pillar);
    const lightStrip = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(0.9, 6.6, 0.12)), gateAccentMat);
    lightStrip.position.set(side * (halfWidth + 1.7), 3.6, 0.48);
    gateGroup.add(lightStrip);
  }
  const beam = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(halfWidth * 2 + 5, 0.9, 0.9)), gateMat);
  beam.position.set(0, 7.4, 0);
  beam.castShadow = true;
  gateGroup.add(beam);

  const bannerTex = textures.makeSignTexture(track.en, track.name, '#0b1020', theme.accent);
  const bannerMat = trackMat(new THREE.MeshBasicMaterial({ map: bannerTex, transparent: true }));
  const banner = new THREE.Mesh(trackGeom(new THREE.PlaneGeometry(halfWidth * 2 + 2, 3.2)), bannerMat);
  banner.position.set(0, 5.6, -0.5);
  banner.rotation.y = Math.PI;
  gateGroup.add(banner);
  // A second banner faces the approaching grid.
  const bannerBack = new THREE.Mesh(trackGeom(new THREE.PlaneGeometry(halfWidth * 2 + 2, 3.2)), bannerMat);
  bannerBack.position.set(0, 5.6, 0.5);
  gateGroup.add(bannerBack);

  // Start lights.
  const startLights = [];
  const lightGeom = trackGeom(new THREE.SphereGeometry(0.24, 10, 8));
  for (let i = 0; i < 5; i += 1) {
    const mat = trackMat(new THREE.MeshBasicMaterial({ color: 0x3f1d1d }));
    const lamp = new THREE.Mesh(lightGeom, mat);
    lamp.position.set((i - 2) * 1.4, 8.1, 0);
    gateGroup.add(lamp);
    startLights.push(mat);
  }
  root.add(gateGroup);

  const checkerTex = trackTex(makeCheckerTexture());
  const checkerMat = trackMat(new THREE.MeshBasicMaterial({ map: checkerTex }));
  const checkerGeo = trackGeom(new THREE.PlaneGeometry(track.width, 2.6));
  checkerGeo.rotateX(-Math.PI / 2);
  const checker = new THREE.Mesh(checkerGeo, checkerMat);
  const startPoint = path.getSample(0);
  checker.position.set(startPoint.x, 0.06, startPoint.z);
  checker.rotation.y = Math.atan2(startPoint.tx, startPoint.tz);
  root.add(checker);

  // Overhead neon gantries add rhythm every third of a lap.
  const gantryMat = trackMat(new THREE.MeshBasicMaterial({ color: new THREE.Color(theme.accent) }));
  for (let i = 1; i <= 2; i += 1) {
    const p = path.getSample((path.length * i) / 3);
    const g = new THREE.Group();
    g.position.set(p.x, 0, p.z);
    g.rotation.y = Math.atan2(p.tx, p.tz);
    const top = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(track.width + 3.6, 0.16, 0.16)), gantryMat);
    top.position.y = 9.6;
    g.add(top);
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(0.16, 9.6, 0.16)), gantryMat);
      leg.position.set(side * (track.width * 0.5 + 1.6), 4.8, 0);
      g.add(leg);
    }
    root.add(g);
  }

  // ---------------------------------------------------------------------
  // Boost pads
  // ---------------------------------------------------------------------
  const chevronTex = trackTex(makeChevronTexture());
  const padMat = trackMat(new THREE.MeshBasicMaterial({
    map: chevronTex,
    color: new THREE.Color(theme.accent),
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  }));
  const padGeo = trackGeom(new THREE.PlaneGeometry(5.2, 9));
  const boostPads = [];
  for (let i = 0; i < track.boostPads.length; i += 1) {
    const frac = track.boostPads[i];
    const p = path.getSample(path.length * frac);
    const mesh = new THREE.Mesh(padGeo, padMat);
    mesh.position.set(p.x, 0.075, p.z);
    mesh.rotation.set(-Math.PI / 2, 0, -Math.atan2(p.tx, p.tz));
    mesh.name = `boost_pad_${i}`;
    root.add(mesh);
    boostPads.push({
      index: i,
      s: p.s,
      x: p.x,
      z: p.z,
      mesh,
      pulse: i * 1.7,
    });
  }

  // ---------------------------------------------------------------------
  // Scenery
  // ---------------------------------------------------------------------
  const rng = createRng(90210 + track.id.length * 977);
  const fireJets = [];

  const placeOutside = (minOffset, maxOffset) => {
    for (let attempt = 0; attempt < 18; attempt += 1) {
      const s = rng() * path.length;
      const side = rng() > 0.5 ? 1 : -1;
      const offset = halfWidth + minOffset + rng() * (maxOffset - minOffset);
      const p = path.getSample(s);
      const rx = -p.tz;
      const rz = p.tx;
      const x = p.x + rx * side * offset;
      const z = p.z + rz * side * offset;
      const proj = path.project(x, z);
      if (proj.dist >= halfWidth + minOffset * 0.85) {
        return { x, z, s, side, offset, yaw: rng() * TWO_PI };
      }
    }
    return null;
  };

  if (theme.id === 'city') {
    // Window-lit towers.
    const winTex = trackTex(makeWindowTexture());
    const buildingMat = trackMat(new THREE.MeshStandardMaterial({
      map: winTex,
      color: 0xffffff,
      roughness: 0.65,
      metalness: 0.12,
      emissiveMap: winTex,
      emissive: 0xffffff,
      emissiveIntensity: 0.55,
    }));
    const buildingGeo = trackGeom(new THREE.BoxGeometry(1, 1, 1));
    const buildings = [];
    for (let i = 0; i < 72; i += 1) {
      const spot = placeOutside(22, 150);
      if (!spot) continue;
      const w = 10 + rng() * 22;
      const d = 10 + rng() * 22;
      const h = 16 + rng() * 74;
      buildings.push({
        x: spot.x,
        y: h * 0.5 - 0.1,
        z: spot.z,
        sx: w,
        sy: h,
        sz: d,
        ry: spot.yaw,
      });
    }
    const buildingMesh = buildInstanced(buildingGeo, buildingMat, buildings);
    if (buildingMesh) {
      buildingMesh.name = 'city_towers';
      root.add(buildingMesh);
    }

    // Neon rooftop crown bars.
    const crownGeo = trackGeom(new THREE.BoxGeometry(1, 0.35, 0.35));
    const crownMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff }));
    const crowns = [];
    const crownColors = ['#22d3ee', '#ff2d6f', '#a855f7', '#facc15'];
    for (let i = 0; i < buildings.length; i += 3) {
      const b = buildings[i];
      crowns.push({
        x: b.x,
        y: b.sy + 0.4,
        z: b.z,
        sx: b.sx * 0.8,
        ry: b.ry,
        color: pickColor(rng, crownColors),
      });
    }
    const crownMesh = buildInstanced(crownGeo, crownMat, crowns);
    if (crownMesh) root.add(crownMesh);

    // Street lights.
    const poleGeo = trackGeom(new THREE.CylinderGeometry(0.12, 0.16, 7.2, 6));
    const poleMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.55, metalness: 0.18 }));
    const lampGeo = trackGeom(new THREE.BoxGeometry(1.4, 0.26, 0.5));
    const lampMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff }));
    const poles = [];
    const lamps = [];
    const lampColors = ['#67e8f9', '#f9a8d4', '#fef08a'];
    for (let s = 0; s < path.length; s += 42) {
      const p = path.getSample(s);
      const side = (Math.floor(s / 42) % 2 === 0) ? 1 : -1;
      const rx = -p.tz;
      const rz = p.tx;
      const x = p.x + rx * side * (halfWidth + 2.7);
      const z = p.z + rz * side * (halfWidth + 2.7);
      if (path.project(x, z).dist < halfWidth + 1.2) continue;
      poles.push({ x, y: 3.6, z });
      const toTrack = Math.atan2(-rx * side, -rz * side);
      lamps.push({ x, y: 7.05, z, ry: toTrack, color: pickColor(rng, lampColors) });
    }
    const poleMesh = buildInstanced(poleGeo, poleMat, poles);
    const lampMesh = buildInstanced(lampGeo, lampMat, lamps);
    if (poleMesh) root.add(poleMesh);
    if (lampMesh) root.add(lampMesh);

    // Billboards.
    const slogans = [
      ['BEAUTY RACING', 'NO BRAKES'],
      ['大美女赛车', '撞就完了'],
      ['NITRO', 'PURE POWER'],
      ['NEON CITY', 'MIDNIGHT RUN'],
    ];
    for (let i = 0; i < slogans.length; i += 1) {
      const p = path.getSample((path.length * (i + 0.6)) / slogans.length);
      const side = i % 2 === 0 ? 1 : -1;
      const rx = -p.tz;
      const rz = p.tx;
      const x = p.x + rx * side * (halfWidth + 14);
      const z = p.z + rz * side * (halfWidth + 9);
      const tex = textures.makeSignTexture(slogans[i][0], slogans[i][1], '#120a20', theme.accent);
      const mat = trackMat(new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
      const board = new THREE.Mesh(trackGeom(new THREE.PlaneGeometry(12, 6)), mat);
      board.position.set(x, 7.2, z);
      board.rotation.y = Math.atan2(p.x - x, p.z - z);
      root.add(board);
      const legMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.7 }));
      const leg = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(0.35, 7, 0.35)), legMat);
      leg.position.set(x, 3.5, z);
      root.add(leg);
    }
  } else if (theme.id === 'desert') {
    // Sandstone rocks.
    const rockGeo = trackGeom(new THREE.DodecahedronGeometry(1, 0));
    const rockMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xb07a4a, roughness: 0.98, metalness: 0.02, flatShading: true }));
    const rocks = [];
    for (let i = 0; i < 90; i += 1) {
      const spot = placeOutside(12, 150);
      if (!spot) continue;
      const s = 1.2 + rng() * 5;
      rocks.push({
        x: spot.x,
        y: s * 0.4,
        z: spot.z,
        sx: s * (0.8 + rng() * 0.8),
        sy: s * (0.6 + rng() * 0.8),
        sz: s,
        rx: rng() * 0.4,
        ry: rng() * TWO_PI,
        rz: rng() * 0.4,
      });
    }
    const rockMesh = buildInstanced(rockGeo, rockMat, rocks);
    if (rockMesh) root.add(rockMesh);

    // Cacti.
    const cactusMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x4d7c0f, roughness: 0.85 }));
    const trunkGeo = trackGeom(new THREE.CylinderGeometry(0.32, 0.4, 4.2, 7));
    const armGeo = trackGeom(new THREE.CylinderGeometry(0.18, 0.22, 2.2, 6));
    const trunks = [];
    const arms = [];
    for (let i = 0; i < 34; i += 1) {
      const spot = placeOutside(10, 70);
      if (!spot) continue;
      const scale = 0.7 + rng() * 0.9;
      trunks.push({ x: spot.x, y: 2.1 * scale, z: spot.z, sx: scale, sy: scale, sz: scale });
      arms.push({ x: spot.x + 0.5 * scale, y: 2.4 * scale, z: spot.z, rz: -0.5, sx: scale, sy: scale, sz: scale });
      arms.push({ x: spot.x - 0.5 * scale, y: 1.9 * scale, z: spot.z, rz: 0.6, sx: scale, sy: scale, sz: scale });
    }
    const trunkMesh = buildInstanced(trunkGeo, cactusMat, trunks);
    const armMesh = buildInstanced(armGeo, cactusMat, arms);
    if (trunkMesh) root.add(trunkMesh);
    if (armMesh) root.add(armMesh);

    // Distant mesas.
    const mesaGeo = trackGeom(new THREE.CylinderGeometry(1, 1.35, 1, 7));
    const mesaMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x9a5c33, roughness: 1, flatShading: true }));
    const mesas = [];
    for (let i = 0; i < 12; i += 1) {
      const angle = (i / 12) * TWO_PI + rng() * 0.2;
      const radius = 240 + rng() * 90;
      const h = 40 + rng() * 70;
      mesas.push({
        x: Math.cos(angle) * radius,
        y: h * 0.5 - 2,
        z: Math.sin(angle) * radius,
        sx: 26 + rng() * 30,
        sy: h,
        sz: 26 + rng() * 30,
        ry: rng() * TWO_PI,
      });
    }
    const mesaMesh = buildInstanced(mesaGeo, mesaMat, mesas);
    if (mesaMesh) root.add(mesaMesh);

    // Abandoned cars (simple blocks) beside the road.
    const wreckMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x5b4636, roughness: 0.9, metalness: 0.1 }));
    const wreckCabinMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2f2a26, roughness: 0.85 }));
    for (let i = 0; i < 8; i += 1) {
      const spot = placeOutside(5, 18);
      if (!spot) continue;
      const car = new THREE.Group();
      const body = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(2.1, 0.8, 4.4)), wreckMat);
      body.position.y = 0.6;
      car.add(body);
      const cabin = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(1.8, 0.7, 2.1)), wreckCabinMat);
      cabin.position.set(0, 1.25, -0.2);
      car.add(cabin);
      car.position.set(spot.x, 0, spot.z);
      car.rotation.y = spot.yaw;
      car.rotation.z = 0.06 * (rng() - 0.5);
      root.add(car);
    }
  } else if (theme.id === 'dock') {
    // Container stacks.
    const containerGeo = trackGeom(new THREE.BoxGeometry(6.2, 2.7, 2.6));
    const containerMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65, metalness: 0.16 }));
    const containers = [];
    const containerColors = ['#b91c1c', '#1d4ed8', '#047857', '#b45309', '#0e7490', '#7e22ce', '#ca8a04'];
    for (let i = 0; i < 110; i += 1) {
      const spot = placeOutside(8, 95);
      if (!spot) continue;
      const stack = 1 + Math.floor(rng() * 3);
      const baseY = rng() * 0.2;
      for (let j = 0; j < stack; j += 1) {
        containers.push({
          x: spot.x,
          y: baseY + 1.35 + j * 2.75,
          z: spot.z,
          ry: spot.yaw + (rng() - 0.5) * 0.08,
          color: pickColor(rng, containerColors),
        });
      }
    }
    const containerMesh = buildInstanced(containerGeo, containerMat, containers);
    if (containerMesh) {
      containerMesh.name = 'dock_containers';
      root.add(containerMesh);
    }

    // Warehouses.
    const warehouseMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85, metalness: 0.08 }));
    for (let i = 0; i < 9; i += 1) {
      const spot = placeOutside(26, 120);
      if (!spot) continue;
      const w = 22 + rng() * 26;
      const h = 8 + rng() * 10;
      const d = 16 + rng() * 20;
      const wh = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(w, h, d)), warehouseMat);
      wh.position.set(spot.x, h * 0.5, spot.z);
      wh.rotation.y = spot.yaw;
      root.add(wh);
    }

    // Cranes: four legs, a top beam and a hanging cable.
    const craneMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.55, metalness: 0.2 }));
    for (let i = 0; i < 4; i += 1) {
      const spot = placeOutside(30, 90);
      if (!spot) continue;
      const crane = new THREE.Group();
      const legGeo = trackGeom(new THREE.BoxGeometry(0.8, 26, 0.8));
      for (const [lx, lz] of [[-5, -4], [5, -4], [-5, 4], [5, 4]]) {
        const leg = new THREE.Mesh(legGeo, craneMat);
        leg.position.set(lx, 13, lz);
        crane.add(leg);
      }
      const top = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(3, 1.4, 34)), craneMat);
      top.position.set(0, 26.4, 0);
      crane.add(top);
      const cable = new THREE.Mesh(
        trackGeom(new THREE.CylinderGeometry(0.08, 0.08, 12, 4)),
        trackMat(new THREE.MeshBasicMaterial({ color: 0x111827 })),
      );
      cable.position.set(0, 20, 13);
      crane.add(cable);
      crane.position.set(spot.x, 0, spot.z);
      crane.rotation.y = spot.yaw;
      root.add(crane);
    }

    // Puddle glow strips on the shoulder.
    const puddleMat = trackMat(new THREE.MeshBasicMaterial({
      color: 0x0ea5e9,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    }));
    for (let i = 0; i < 16; i += 1) {
      const p = path.getSample(rng() * path.length);
      const side = rng() > 0.5 ? 1 : -1;
      const puddle = new THREE.Mesh(trackGeom(new THREE.CircleGeometry(1.8 + rng() * 2.6, 12)), puddleMat);
      puddle.rotation.x = -Math.PI / 2;
      puddle.position.set(
        p.x - p.tz * side * (halfWidth - 1.6),
        0.07,
        p.z + p.tx * side * (halfWidth - 1.6),
      );
      root.add(puddle);
    }
  } else if (theme.id === 'volcano') {
    // Obsidian rocks.
    const rockGeo = trackGeom(new THREE.DodecahedronGeometry(1, 0));
    const rockMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2a1612, roughness: 0.95, metalness: 0.05, flatShading: true }));
    const rocks = [];
    for (let i = 0; i < 100; i += 1) {
      const spot = placeOutside(9, 120);
      if (!spot) continue;
      const s = 1 + rng() * 4.5;
      rocks.push({
        x: spot.x,
        y: s * 0.4,
        z: spot.z,
        sx: s,
        sy: s * (0.6 + rng() * 0.7),
        sz: s,
        ry: rng() * TWO_PI,
        rx: rng() * 0.3,
      });
    }
    const rockMesh = buildInstanced(rockGeo, rockMat, rocks);
    if (rockMesh) root.add(rockMesh);

    // Lava pools.
    const lavaTex = textures.lavaMagma;
    const lavaMat = trackMat(new THREE.MeshBasicMaterial({ map: lavaTex, color: 0xff6b1a }));
    for (let i = 0; i < 14; i += 1) {
      const spot = placeOutside(10, 80);
      if (!spot) continue;
      const radius = 5 + rng() * 12;
      const pool = new THREE.Mesh(trackGeom(new THREE.CircleGeometry(radius, 9)), lavaMat);
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(spot.x, 0.03, spot.z);
      root.add(pool);
    }

    // Fire jets beside the road.
    const fireMat = trackMat(new THREE.MeshBasicMaterial({
      color: 0xff7a1a,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    for (let i = 0; i < 9; i += 1) {
      const p = path.getSample((path.length * (i + 0.5)) / 9);
      const side = i % 2 === 0 ? 1 : -1;
      const jet = new THREE.Mesh(trackGeom(new THREE.ConeGeometry(0.55, 3.2, 6)), fireMat);
      jet.position.set(
        p.x - p.tz * side * (halfWidth + 7.5),
        1.8,
        p.z + p.tx * side * (halfWidth + 7.5),
      );
      jet.userData.phase = rng() * 4;
      root.add(jet);
      fireJets.push(jet);
    }

    // Timber mine frames over the road.
    const timberMat = trackMat(new THREE.MeshStandardMaterial({ map: textures.woodTruss, color: 0x8d6e63, roughness: 0.9 }));
    for (let i = 1; i <= 3; i += 1) {
      const p = path.getSample((path.length * i) / 4);
      const frame = new THREE.Group();
      frame.position.set(p.x, 0, p.z);
      frame.rotation.y = Math.atan2(p.tx, p.tz);
      const beam = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(track.width + 6, 0.7, 0.7)), timberMat);
      beam.position.y = 6.8;
      frame.add(beam);
      for (const side of [-1, 1]) {
        const leg = new THREE.Mesh(trackGeom(new THREE.BoxGeometry(0.65, 6.8, 0.65)), timberMat);
        leg.position.set(side * (track.width * 0.5 + 2.5), 3.4, 0);
        frame.add(leg);
      }
      root.add(frame);
    }

    // Explosive barrels on the shoulder (decorative).
    const barrelGeo = trackGeom(new THREE.CylinderGeometry(0.55, 0.55, 1.4, 10));
    const barrelMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.6, metalness: 0.15 }));
    const barrels = [];
    for (let i = 0; i < 28; i += 1) {
      const spot = placeOutside(2.2, 9);
      if (!spot) continue;
      barrels.push({ x: spot.x, y: 0.7, z: spot.z, sx: 1, sy: 1, sz: 1 });
    }
    const barrelMesh = buildInstanced(barrelGeo, barrelMat, barrels);
    if (barrelMesh) root.add(barrelMesh);
  }

  // Shared roadside signage for desert / dock / volcano.
  if (theme.id !== 'city') {
    const signs = [
      ['BEAUTY RACING', track.badge],
      ['NO MERCY', '撞翻对手'],
      ['KEEP GOING', '别松油门'],
    ];
    for (let i = 0; i < signs.length; i += 1) {
      const p = path.getSample((path.length * (i + 0.35)) / signs.length);
      const side = i % 2 === 0 ? -1 : 1;
      const x = p.x - p.tz * side * (halfWidth + 14);
      const z = p.z + p.tx * side * (halfWidth + 7);
      const tex = textures.makeSignTexture(signs[i][0], signs[i][1], '#111827', theme.accent);
      const mat = trackMat(new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
      const board = new THREE.Mesh(trackGeom(new THREE.PlaneGeometry(9, 4.6)), mat);
      board.position.set(x, 5.4, z);
      board.rotation.y = Math.atan2(p.x - x, p.z - z);
      root.add(board);
      const leg = new THREE.Mesh(
        trackGeom(new THREE.BoxGeometry(0.3, 5.4, 0.3)),
        trackMat(new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.8 })),
      );
      leg.position.set(x, 2.7, z);
      root.add(leg);
    }
  }

  // ---------------------------------------------------------------------
  // Weather particles
  // ---------------------------------------------------------------------
  let weather = null;
  if (theme.weather === 'rain') {
    const count = 520;
    const positions = new Float32Array(count * 3);
    const speeds = new Float32Array(count);
    for (let i = 0; i < count; i += 1) {
      positions[i * 3] = (Math.random() - 0.5) * 140;
      positions[i * 3 + 1] = Math.random() * 45;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 140;
      speeds[i] = 45 + Math.random() * 35;
    }
    const geo = trackGeom(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = trackMat(new THREE.PointsMaterial({
      color: 0x7dd3fc,
      size: 0.16,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      sizeAttenuation: true,
    }));
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    root.add(points);
    weather = { type: 'rain', points, positions, speeds, count };
  } else if (theme.weather === 'dust' || theme.weather === 'embers') {
    const count = theme.weather === 'embers' ? 340 : 260;
    const positions = new Float32Array(count * 3);
    const phases = new Float32Array(count);
    for (let i = 0; i < count; i += 1) {
      positions[i * 3] = (Math.random() - 0.5) * 150;
      positions[i * 3 + 1] = Math.random() * 30;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 150;
      phases[i] = Math.random() * 10;
    }
    const geo = trackGeom(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = trackMat(new THREE.PointsMaterial({
      color: theme.weather === 'embers' ? 0xff7a18 : 0xf5d6a0,
      size: theme.weather === 'embers' ? 0.22 : 0.3,
      transparent: true,
      opacity: theme.weather === 'embers' ? 0.85 : 0.42,
      depthWrite: false,
      blending: theme.weather === 'embers' ? THREE.AdditiveBlending : THREE.NormalBlending,
      sizeAttenuation: true,
    }));
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    root.add(points);
    weather = { type: theme.weather, points, positions, phases, count };
  }

  // ---------------------------------------------------------------------
  // Runtime API
  // ---------------------------------------------------------------------
  let elapsed = 0;
  const startLightState = { active: 0 };

  const update = (dt, playerPos, raceState = null) => {
    const stepDt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.05);
    elapsed += stepDt;

    // Pulsing boost pads.
    for (let i = 0; i < boostPads.length; i += 1) {
      const pad = boostPads[i];
      pad.pulse += stepDt * 4.2;
      const pulse = 0.72 + Math.sin(pad.pulse) * 0.28;
      pad.mesh.material.opacity = 0.55 + pulse * 0.35;
      pad.mesh.scale.set(1, 1, 0.92 + pulse * 0.16);
    }

    // Start light sequence driven by the countdown state.
    if (raceState && Number.isFinite(raceState.countdown)) {
      const cd = raceState.countdown;
      let active = 0;
      if (cd <= 0) active = 5;
      else if (cd <= 1) active = 4;
      else if (cd <= 2) active = 3;
      else if (cd <= 3) active = 2;
      else active = 1;
      if (active !== startLightState.active) {
        startLightState.active = active;
        for (let i = 0; i < startLights.length; i += 1) {
          const on = i < active;
          startLights[i].color.setHex(on ? (active >= 4 ? 0x22c55e : 0xef4444) : 0x3f1d1d);
        }
      }
    }

    // Fire jets.
    if (fireJets.length > 0) {
      for (let i = 0; i < fireJets.length; i += 1) {
        const jet = fireJets[i];
        const flicker = 0.7 + Math.sin(elapsed * 9 + jet.userData.phase) * 0.3;
        jet.scale.set(0.8 + flicker * 0.4, 0.7 + flicker * 0.5, 0.8 + flicker * 0.4);
      }
    }

    // Weather follows the player.
    if (weather && playerPos) {
      const px = Number.isFinite(playerPos[0]) ? playerPos[0] : 0;
      const pz = Number.isFinite(playerPos[2]) ? playerPos[2] : 0;
      const arr = weather.positions;
      const count = weather.count;
      if (weather.type === 'rain') {
        for (let i = 0; i < count; i += 1) {
          const o = i * 3;
          arr[o + 1] -= weather.speeds[i] * stepDt;
          arr[o] += stepDt * 6;
          if (arr[o + 1] < 0) {
            arr[o + 1] = 40 + Math.random() * 8;
            arr[o] = px + (Math.random() - 0.5) * 140;
            arr[o + 2] = pz + (Math.random() - 0.5) * 140;
          }
          // Keep the shower centred around the racer without hard jumps.
          const dx = arr[o] - px;
          const dz = arr[o + 2] - pz;
          if (dx > 75) arr[o] -= 150;
          if (dx < -75) arr[o] += 150;
          if (dz > 75) arr[o + 2] -= 150;
          if (dz < -75) arr[o + 2] += 150;
        }
      } else if (weather.type === 'dust') {
        for (let i = 0; i < count; i += 1) {
          const o = i * 3;
          arr[o] += stepDt * (2.5 + Math.sin(elapsed + weather.phases[i]) * 1.5);
          arr[o + 1] += stepDt * 0.35;
          arr[o + 2] += stepDt * 1.2;
          if (arr[o] > px + 75) arr[o] -= 150;
          if (arr[o] < px - 75) arr[o] += 150;
          if (arr[o + 2] > pz + 75) arr[o + 2] -= 150;
          if (arr[o + 2] < pz - 75) arr[o + 2] += 150;
          if (arr[o + 1] > 26) arr[o + 1] = 0;
        }
      } else if (weather.type === 'embers') {
        for (let i = 0; i < count; i += 1) {
          const o = i * 3;
          arr[o + 1] += stepDt * (1.6 + Math.sin(elapsed * 2 + weather.phases[i]) * 0.8);
          arr[o] += stepDt * 0.8;
          arr[o + 2] += stepDt * 0.4;
          if (arr[o + 1] > 28) {
            arr[o + 1] = 0;
            arr[o] = px + (Math.random() - 0.5) * 150;
            arr[o + 2] = pz + (Math.random() - 0.5) * 150;
          }
          if (arr[o] > px + 75) arr[o] -= 150;
          if (arr[o] < px - 75) arr[o] += 150;
          if (arr[o + 2] > pz + 75) arr[o + 2] -= 150;
          if (arr[o + 2] < pz - 75) arr[o + 2] += 150;
        }
      }
      weather.points.geometry.attributes.position.needsUpdate = true;
    }
  };

  const dispose = () => {
    if (root.parent) root.parent.remove(root);
    for (let i = 0; i < ownedGeoms.length; i += 1) ownedGeoms[i].dispose();
    for (let i = 0; i < ownedMats.length; i += 1) ownedMats[i].dispose();
    for (let i = 0; i < ownedTextures.length; i += 1) ownedTextures[i].dispose();
    ownedGeoms.length = 0;
    ownedMats.length = 0;
    ownedTextures.length = 0;
  };

  return {
    root,
    group: root,
    track,
    path,
    halfWidth,
    theme,
    boostPads,
    start: path.getSample(0),
    update,
    getGroundHeight: () => 0.02,
    dispose,
  };
}
