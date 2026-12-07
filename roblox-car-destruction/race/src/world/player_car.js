/**
 * Wraps the host game's detailed vehicle meshes for the BEAUTY RACING player cars.
 * Cars use the same coordinate convention (+Z nose, y=0 at tire contact).
 */

import * as THREE from '../../../vendor/three.module.min.js';
import { createVehicleVisual } from '../../../src/world/vehicle_mesh.js';
import { getVehicleById } from '../../../src/data/vehicles.js';

function makeMat(color, roughness = 0.65, metalness = 0.05, emissive = null, intensity = 0) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    emissive: emissive ? new THREE.Color(emissive) : new THREE.Color(0x000000),
    emissiveIntensity: intensity,
  });
}

/**
 * @param {object} def race vehicle definition
 * @param {object} textures shared procedural texture library
 * @param {THREE.Scene|null} scene
 */
export function createPlayerCarVisual(def, textures = null, scene = null) {
  const hostDef = getVehicleById(def.hostId || 'pickup');
  const base = createVehicleVisual(hostDef, def.color, textures, scene);
  const root = base.root;
  root.rotation.order = 'YXZ';
  base.setLights(true);

  const ownedGeoms = [];
  const ownedMats = [];

  // Simple cyan driver so the cockpit is not empty. The host car glass is
  // already translucent, so the helmet reads through the windshield.
  const driver = new THREE.Group();
  driver.name = 'player_driver';
  const jacketMat = makeMat(0x0e7490, 0.62, 0.04);
  const helmetMat = makeMat(0x22d3ee, 0.28, 0.12, 0x22d3ee, 0.35);
  const visorMat = makeMat(0x071018, 0.12, 0.2, 0x67e8f9, 0.5);
  const skinMat = makeMat(0xf2c7a5, 0.7, 0.02);
  ownedMats.push(jacketMat, helmetMat, visorMat, skinMat);

  const addBox = (w, h, d, mat, x, y, z) => {
    const geo = new THREE.BoxGeometry(w, h, d);
    ownedGeoms.push(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    driver.add(mesh);
    return mesh;
  };
  addBox(0.38, 0.42, 0.24, jacketMat, 0, 0.18, 0);
  const headGeo = new THREE.SphereGeometry(0.19, 12, 10);
  ownedGeoms.push(headGeo);
  const head = new THREE.Mesh(headGeo, helmetMat);
  head.position.set(0, 0.58, 0.01);
  head.castShadow = true;
  driver.add(head);
  addBox(0.28, 0.11, 0.08, visorMat, 0, 0.58, 0.16);
  addBox(0.09, 0.12, 0.09, skinMat, -0.27, 0.3, 0.08);
  addBox(0.09, 0.12, 0.09, skinMat, 0.27, 0.3, 0.08);

  const seat = Array.isArray(hostDef.seatOffset) ? hostDef.seatOffset : [0, 1.0, 0];
  driver.position.set(seat[0], seat[1] + 0.02, seat[2]);
  base.bodyGroup.add(driver);

  // Subtle underglow strip.
  const glowGeo = new THREE.PlaneGeometry(1, 1);
  glowGeo.rotateX(-Math.PI / 2);
  ownedGeoms.push(glowGeo);
  const glowMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(def.accent || '#22d3ee'),
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  ownedMats.push(glowMat);
  const glow = new THREE.Mesh(glowGeo, glowMat);
  const dims = def.dimensions || hostDef.dimensions;
  glow.scale.set(dims.w * 1.45, 1, dims.l * 1.12);
  glow.position.set(0, 0.075, 0);
  root.add(glow);

  let wrecked = false;

  const setPose = ({ x = 0, z = 0, y = 0.02, yaw = 0, lean = 0, pitch = 0, steer = 0, wheelSpin = 0 }) => {
    root.position.set(x, y, z);
    root.rotation.set(pitch * 0.2, yaw, wrecked ? 1.18 : lean * 0.14);
    if (!wrecked) {
      base.setWheelSpin(wheelSpin, steer * 0.5);
    }
  };

  const setWrecked = (value) => {
    wrecked = Boolean(value);
    if (wrecked) {
      root.rotation.z = 1.18;
      base.setWheelSpin(0, 0);
    }
  };

  const dispose = () => {
    if (root.parent) root.parent.remove(root);
    for (let i = 0; i < ownedGeoms.length; i += 1) ownedGeoms[i].dispose();
    for (let i = 0; i < ownedMats.length; i += 1) ownedMats[i].dispose();
    ownedGeoms.length = 0;
    ownedMats.length = 0;
    base.dispose();
  };

  return {
    root,
    bodyGroup: base.bodyGroup,
    setPose,
    setWrecked,
    detachRider: () => null,
    setLights: () => base.setLights(true),
    dispose,
    kind: 'car',
  };
}
