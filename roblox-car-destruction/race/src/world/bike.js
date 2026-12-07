/**
 * Procedural motorcycles, riders, and low-poly traffic / rival cars.
 *
 * The player's rider is the shared Roblox avatar from the host game, seated on
 * `bodyGroup`. Rival riders are lightweight box characters that can be detached
 * and tumbled by the race simulation when they get knocked out.
 */

import * as THREE from '../../../vendor/three.module.min.js';

function material(color, roughness = 0.55, metalness = 0.12, emissive = null, emissiveIntensity = 0) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    emissive: emissive ? new THREE.Color(emissive) : new THREE.Color(0x000000),
    emissiveIntensity,
  });
}

function addBox(group, w, h, d, mat, x, y, z, owned) {
  const geo = new THREE.BoxGeometry(w, h, d);
  owned.geoms.push(geo);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

function addCylinder(group, rTop, rBottom, h, mat, x, y, z, owned, seg = 10) {
  const geo = new THREE.CylinderGeometry(rTop, rBottom, h, seg);
  owned.geoms.push(geo);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  group.add(mesh);
  return mesh;
}

function buildRider(colors, owned) {
  const group = new THREE.Group();
  group.name = 'rival_rider';

  const jacketMat = (() => {
    const m = material(colors.jacket, 0.62, 0.05);
    owned.mats.push(m);
    return m;
  })();
  const pantsMat = (() => {
    const m = material(colors.pants, 0.72, 0.04);
    owned.mats.push(m);
    return m;
  })();
  const skinMat = (() => {
    const m = material(colors.skin, 0.68, 0.02);
    owned.mats.push(m);
    return m;
  })();
  const helmetMat = (() => {
    const m = material(colors.helmet, 0.3, 0.14, colors.helmet, 0.18);
    owned.mats.push(m);
    return m;
  })();
  const visorMat = (() => {
    const m = material(0x0b1220, 0.15, 0.18, 0x22d3ee, 0.35);
    owned.mats.push(m);
    return m;
  })();

  addBox(group, 0.42, 0.6, 0.3, jacketMat, 0, 0.42, 0, owned);
  // Helmet.
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.23, 12, 10), helmetMat);
  owned.geoms.push(head.geometry);
  head.position.set(0, 0.86, 0.02);
  head.castShadow = true;
  group.add(head);
  const visor = addBox(group, 0.34, 0.13, 0.1, visorMat, 0, 0.87, 0.2, owned);
  visor.castShadow = false;
  const bootMat = (() => {
    const m = material(0x111827, 0.7);
    owned.mats.push(m);
    return m;
  })();
  // Arms reaching for the bars.
  for (const side of [-1, 1]) {
    const arm = addBox(group, 0.13, 0.45, 0.13, jacketMat, side * 0.27, 0.48, 0.16, owned);
    arm.rotation.x = -0.8;
    arm.rotation.z = side * -0.12;
    const forearm = addBox(group, 0.12, 0.34, 0.12, skinMat, side * 0.34, 0.3, 0.42, owned);
    forearm.rotation.x = -0.85;
    const leg = addBox(group, 0.16, 0.55, 0.16, pantsMat, side * 0.22, -0.02, 0.06, owned);
    leg.rotation.x = 0.45;
    const boot = addBox(group, 0.15, 0.12, 0.28, bootMat, side * 0.22, -0.3, 0.24, owned);
    boot.castShadow = false;
  }
  return group;
}

/**
 * Builds a sport/street motorcycle.
 *
 * @param {object} options
 * @param {string} options.color
 * @param {string} [options.accent]
 * @param {object} [options.textures] shared texture library
 * @param {boolean} [options.isPlayer]
 * @param {string|number} [options.number]
 */
export function createBikeVisual({
  color = '#ff6b2c',
  accent = '#ffb703',
  textures = null,
  isPlayer = false,
  number = '07',
} = {}) {
  const owned = { geoms: [], mats: [], textures: [] };
  const root = new THREE.Group();
  root.name = 'race_bike';
  const leanGroup = new THREE.Group();
  leanGroup.name = 'race_bike_lean';
  root.add(leanGroup);

  const paintMat = material(color, 0.38, 0.16);
  const accentMat = material(accent, 0.34, 0.14, accent, 0.18);
  const darkMat = material(0x14171d, 0.76, 0.08);
  const chromeMat = material(0xcbd5e1, 0.25, 0.2);
  const tireMat = material(0x111318, 0.92, 0.02);
  const rimMat = material(0x94a3b8, 0.32, 0.2);
  const headMat = material(0xfff2c4, 0.2, 0.05, 0xfff2c4, 1.4);
  const tailMat = material(0xff2d2d, 0.25, 0.05, 0xff2d2d, 1.2);
  owned.mats.push(paintMat, accentMat, darkMat, chromeMat, tireMat, rimMat, headMat, tailMat);

  // Chassis, tank, seat and tail.
  addBox(leanGroup, 0.42, 0.34, 1.35, darkMat, 0, 0.6, 0, owned);
  addBox(leanGroup, 0.5, 0.34, 0.62, paintMat, 0, 0.87, 0.18, owned);
  addBox(leanGroup, 0.46, 0.12, 0.2, accentMat, 0, 1.0, 0.06, owned);
  addBox(leanGroup, 0.38, 0.12, 0.55, darkMat, 0, 0.84, -0.4, owned);
  addBox(leanGroup, 0.3, 0.16, 0.4, paintMat, 0, 0.94, -0.77, owned);
  addBox(leanGroup, 0.2, 0.1, 0.18, tailMat, 0, 1.0, -0.96, owned);

  // Fork and handlebars.
  for (const side of [-1, 1]) {
    const fork = addCylinder(leanGroup, 0.045, 0.055, 0.85, chromeMat, side * 0.11, 0.63, 0.62, owned, 8);
    fork.rotation.x = 0.28;
    const bar = addCylinder(leanGroup, 0.035, 0.035, 0.34, chromeMat, side * 0.32, 1.08, 0.52, owned, 6);
    bar.rotation.z = Math.PI / 2;
  }
  const barCenter = addCylinder(leanGroup, 0.04, 0.04, 0.42, chromeMat, 0, 1.08, 0.52, owned, 8);
  barCenter.rotation.z = Math.PI / 2;

  // Headlight, number plates, exhaust.
  addBox(leanGroup, 0.34, 0.22, 0.12, headMat, 0, 0.94, 0.83, owned);
  addBox(leanGroup, 0.16, 0.34, 0.06, accentMat, 0.34, 0.74, -0.15, owned);
  addBox(leanGroup, 0.16, 0.34, 0.06, accentMat, -0.34, 0.74, -0.15, owned);
  const exhaust = addCylinder(leanGroup, 0.075, 0.075, 0.8, chromeMat, 0.28, 0.46, -0.35, owned, 8);
  exhaust.rotation.x = Math.PI / 2;

  if (textures && typeof textures.makeNumberTexture === 'function') {
    const numberTex = textures.makeNumberTexture(String(number), accent);
    const numberMat = new THREE.MeshBasicMaterial({ map: numberTex, transparent: true });
    owned.mats.push(numberMat);
    for (const side of [-1, 1]) {
      const geo = new THREE.PlaneGeometry(0.3, 0.3);
      owned.geoms.push(geo);
      const plate = new THREE.Mesh(geo, numberMat);
      plate.position.set(side * 0.345, 0.74, -0.15);
      plate.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      leanGroup.add(plate);
    }
  }

  // Wheels: front steer pivot + spinning wheel groups.
  const wheelRadius = 0.35;
  const wheelWidth = 0.16;
  const makeWheel = (z, steerable) => {
    const pivot = new THREE.Group();
    pivot.position.set(0, wheelRadius, z);
    const spin = new THREE.Group();
    const tireGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, wheelWidth, 16);
    tireGeo.rotateZ(Math.PI / 2);
    owned.geoms.push(tireGeo);
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    spin.add(tire);
    const rimGeo = new THREE.CylinderGeometry(wheelRadius * 0.55, wheelRadius * 0.55, wheelWidth + 0.02, 12);
    rimGeo.rotateZ(Math.PI / 2);
    owned.geoms.push(rimGeo);
    const rim = new THREE.Mesh(rimGeo, rimMat);
    spin.add(rim);
    for (let i = 0; i < 4; i += 1) {
      const spokeGeo = new THREE.BoxGeometry(wheelWidth + 0.02, wheelRadius * 1.05, 0.035);
      owned.geoms.push(spokeGeo);
      const spoke = new THREE.Mesh(spokeGeo, rimMat);
      spoke.rotation.x = (i / 4) * Math.PI;
      spin.add(spoke);
    }
    pivot.add(spin);
    leanGroup.add(pivot);
    return { pivot, spin };
  };
  const frontWheel = makeWheel(0.78, true);
  const rearWheel = makeWheel(-0.78, false);

  // Rider seat anchor.
  const bodyGroup = new THREE.Group();
  bodyGroup.position.set(0, 0, 0);
  leanGroup.add(bodyGroup);

  if (isPlayer) {
    // A soft headlight makes the bike readable on the night tracks.
    const headLight = new THREE.PointLight(0xffe6b8, 16, 16, 2);
    headLight.position.set(0, 1.05, 0.7);
    headLight.castShadow = false;
    leanGroup.add(headLight);

  }

  const riderGroup = isPlayer ? null : buildRider({
    jacket: color,
    pants: '#1f2937',
    skin: '#f2c7a5',
    helmet: accent,
  }, owned);
  if (riderGroup) {
    riderGroup.position.set(0, 0.9, -0.16);
    leanGroup.add(riderGroup);
  }

  let wrecked = false;

  const setPose = ({ x = 0, z = 0, y = 0.02, yaw = 0, lean = 0, pitch = 0, steer = 0, wheelSpin = 0 }) => {
    root.position.set(x, y, z);
    root.rotation.y = yaw;
    leanGroup.rotation.x = wrecked ? -0.1 : pitch;
    leanGroup.rotation.z = wrecked ? 1.42 : lean;
    if (!wrecked) {
      frontWheel.pivot.rotation.y = steer * 0.42;
      frontWheel.spin.rotation.x = wheelSpin;
      rearWheel.spin.rotation.x = wheelSpin;
    }
  };

  const detachRider = () => {
    if (!riderGroup || !riderGroup.parent) return null;
    const parent = root.parent;
    if (parent) {
      parent.attach(riderGroup);
    }
    return riderGroup;
  };

  const setWrecked = (value) => {
    wrecked = Boolean(value);
    if (wrecked) {
      leanGroup.rotation.z = 1.42;
      leanGroup.rotation.x = -0.1;
    }
  };

  const dispose = () => {
    if (root.parent) root.parent.remove(root);
    for (let i = 0; i < owned.geoms.length; i += 1) owned.geoms[i].dispose();
    for (let i = 0; i < owned.mats.length; i += 1) owned.mats[i].dispose();
    for (let i = 0; i < owned.textures.length; i += 1) owned.textures[i].dispose();
    owned.geoms.length = 0;
    owned.mats.length = 0;
    owned.textures.length = 0;
  };

  return {
    root,
    leanGroup,
    bodyGroup,
    riderGroup,
    wheels: [frontWheel, rearWheel],
    wheelRadius,
    setPose,
    setWrecked,
    detachRider,
    isPlayer,
    dispose,
  };
}

/**
 * Low-poly car used for traffic and the heavy rival. Local +Z is the nose.
 */
export function createCarVisual({
  color = '#64748b',
  accent = '#f59e0b',
  kind = 'traffic',
  textures = null,
} = {}) {
  const owned = { geoms: [], mats: [], textures: [] };
  const root = new THREE.Group();
  root.name = kind === 'muscle' ? 'rival_muscle_car' : 'traffic_car';
  const leanGroup = new THREE.Group();
  root.add(leanGroup);

  const paint = material(color, 0.4, 0.16);
  const accentMat = material(accent, 0.32, 0.1, accent, 0.25);
  const dark = material(0x0f1218, 0.82, 0.06);
  const glass = material(0x1e3a4a, 0.2, 0.16, 0x38bdf8, 0.12);
  const tire = material(0x0b0d10, 0.92, 0.02);
  const head = material(0xfff3c4, 0.2, 0.05, 0xfff3c4, 1.2);
  const tail = material(0xff2d2d, 0.25, 0.05, 0xff2d2d, 1.1);
  owned.mats.push(paint, accentMat, dark, glass, tire, head, tail);

  const CAR_SPECS = {
    traffic: { w: 1.9, l: 4.2, bodyH: 0.62, cabinH: 0.55, cabinL: 0.46, wheel: 0.36, roofY: 1.52, roofH: 0.16 },
    small: { w: 1.7, l: 3.6, bodyH: 0.5, cabinH: 0.46, cabinL: 0.44, wheel: 0.31, roofY: 1.32, roofH: 0.14 },
    sedan: { w: 1.9, l: 4.3, bodyH: 0.56, cabinH: 0.5, cabinL: 0.44, wheel: 0.34, roofY: 1.45, roofH: 0.14 },
    pickup: { w: 2.1, l: 5.1, bodyH: 0.62, cabinH: 0.55, cabinL: 0.36, wheel: 0.38, roofY: 1.55, roofH: 0.14 },
    muscle: { w: 2.15, l: 4.9, bodyH: 0.62, cabinH: 0.55, cabinL: 0.46, wheel: 0.42, roofY: 1.52, roofH: 0.16 },
    box_truck: { w: 2.45, l: 7.2, bodyH: 0.7, cabinH: 0.8, cabinL: 0.3, wheel: 0.45, roofY: 2.1, roofH: 0.18 },
    monster: { w: 3.0, l: 5.4, bodyH: 0.9, cabinH: 0.7, cabinL: 0.4, wheel: 0.82, roofY: 2.1, roofH: 0.2 },
    bus: { w: 2.6, l: 9.0, bodyH: 1.2, cabinH: 1.2, cabinL: 0.8, wheel: 0.48, roofY: 2.6, roofH: 0.2 },
  };
  const isMuscle = kind === 'muscle';
  const spec = CAR_SPECS[kind] || CAR_SPECS.traffic;
  const { w, l, bodyH, cabinH, cabinL, roofY, roofH } = spec;
  const wheelRadius = spec.wheel;
  const bodyY = wheelRadius + bodyH * 0.55;
  const isTruck = kind === 'box_truck';
  const isBus = kind === 'bus';
  const isMonster = kind === 'monster';
  const isPickup = kind === 'pickup';
  const cabinZ = isTruck || isBus ? l * 0.27 : -l * 0.04;

  addBox(leanGroup, w, bodyH, l, paint, 0, bodyY, 0, owned);
  addBox(leanGroup, w * 0.84, cabinH, l * cabinL, glass, 0, bodyY + bodyH * 0.5 + cabinH * 0.42, cabinZ, owned);
  addBox(leanGroup, w * 0.9, roofH, l * (cabinL * 0.8), paint, 0, bodyY + bodyH * 0.5 + cabinH * 0.92, cabinZ, owned);

  if (isMuscle) {
    addBox(leanGroup, w * 0.8, 0.1, 0.4, accentMat, 0, roofY + 0.05, -l * 0.52, owned);
    addBox(leanGroup, w * 0.5, 0.25, 0.3, dark, 0, bodyY + 0.22, l * 0.54, owned);
  }
  if (isPickup) {
    addBox(leanGroup, w * 0.86, 0.16, l * 0.42, dark, 0, bodyY + bodyH * 0.52, -l * 0.22, owned);
  }
  if (isTruck) {
    addBox(leanGroup, w * 0.96, 2.2, l * 0.58, paint, 0, bodyY + 1.0, -l * 0.2, owned);
    addBox(leanGroup, w * 0.98, 0.12, l * 0.58, dark, 0, bodyY + 2.12, -l * 0.2, owned);
  }
  if (isBus) {
    addBox(leanGroup, w * 0.9, 0.5, l * 0.7, glass, 0, bodyY + 0.35, -l * 0.08, owned);
    addBox(leanGroup, w * 0.92, 0.12, l * 0.78, dark, 0, roofY, -l * 0.06, owned);
  }
  if (isMonster) {
    for (const side of [-1, 1]) {
      addBox(leanGroup, 0.16, 0.9, 0.16, dark, side * w * 0.38, bodyY + 0.75, -l * 0.05, owned);
    }
  }

  addBox(leanGroup, w * 0.94, 0.18, 0.14, dark, 0, bodyY - bodyH * 0.42, l * 0.49, owned);
  addBox(leanGroup, w * 0.94, 0.18, 0.14, dark, 0, bodyY - bodyH * 0.42, -l * 0.49, owned);
  addBox(leanGroup, 0.45, 0.18, 0.1, head, -w * 0.3, bodyY + 0.12, l * 0.505, owned);
  addBox(leanGroup, 0.45, 0.18, 0.1, head, w * 0.3, bodyY + 0.12, l * 0.505, owned);
  addBox(leanGroup, 0.5, 0.16, 0.08, tail, -w * 0.3, bodyY + 0.12, -l * 0.505, owned);
  addBox(leanGroup, 0.5, 0.16, 0.08, tail, w * 0.3, bodyY + 0.12, -l * 0.505, owned);

  const wheels = [];
  const rimMat = (() => {
    const m = material(0x94a3b8, 0.3, 0.2);
    owned.mats.push(m);
    return m;
  })();
  for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
    const pivot = new THREE.Group();
    pivot.position.set(sx * (w * 0.48), wheelRadius, sz * (l * 0.32));
    const spin = new THREE.Group();
    const tireGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, isBus || isTruck ? 0.34 : 0.26, 14);
    tireGeo.rotateZ(Math.PI / 2);
    owned.geoms.push(tireGeo);
    const t = new THREE.Mesh(tireGeo, tire);
    t.castShadow = true;
    spin.add(t);
    const rimGeo = new THREE.CylinderGeometry(wheelRadius * 0.5, wheelRadius * 0.5, 0.28, 10);
    rimGeo.rotateZ(Math.PI / 2);
    owned.geoms.push(rimGeo);
    spin.add(new THREE.Mesh(rimGeo, rimMat));
    pivot.add(spin);
    leanGroup.add(pivot);
    wheels.push({ pivot, spin });
  }

  let wrecked = false;
  const setPose = ({
    x = 0, z = 0, y = 0.02, yaw = 0, lean = 0, pitch = 0, wheelSpin = 0,
    roll = 0, airPitch = 0,
  }) => {
    root.position.set(x, y, z);
    root.rotation.set(airPitch, yaw, roll);
    leanGroup.rotation.x = wrecked ? 0.1 : pitch;
    leanGroup.rotation.z = wrecked ? 0.35 : lean;
    if (!wrecked) {
      for (let i = 0; i < wheels.length; i += 1) {
        wheels[i].spin.rotation.x = wheelSpin;
        wheels[i].pivot.rotation.y = 0;
      }
    }
  };

  const dispose = () => {
    if (root.parent) root.parent.remove(root);
    for (let i = 0; i < owned.geoms.length; i += 1) owned.geoms[i].dispose();
    for (let i = 0; i < owned.mats.length; i += 1) owned.mats[i].dispose();
    for (let i = 0; i < owned.textures.length; i += 1) owned.textures[i].dispose();
    owned.geoms.length = 0;
    owned.mats.length = 0;
    owned.textures.length = 0;
  };

  return {
    root,
    leanGroup,
    bodyGroup: leanGroup,
    riderGroup: null,
    wheels,
    wheelRadius,
    setPose,
    setWrecked: (v) => { wrecked = Boolean(v); },
    detachRider: () => null,
    dispose,
  };
}
