/**
 * Lightweight Roblox-style pedestrian used as a trackside hazard.
 * Limbs animate while walking; the race sim tumbles the whole group when hit.
 */

import * as THREE from '../../../vendor/three.module.min.js';

function mat(color, roughness = 0.7, metalness = 0.03) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

const SHIRTS = [0xf97316, 0x22d3ee, 0xfacc15, 0xa3e635, 0xf472b6, 0x818cf8, 0xf87171, 0x34d399];
const PANTS = [0x1f2937, 0x334155, 0x475569, 0x3b2f2f];
const SKINS = [0xf2c7a5, 0xd9a066, 0x8d5524, 0xffdbac];

export function createPedestrianVisual({
  color = '#f97316',
  pants = '#1f2937',
  skin = '#f2c7a5',
  index = 0,
} = {}) {
  const geoms = [];
  const mats = [];
  const root = new THREE.Group();
  root.name = 'race_pedestrian';

  const shirtMat = mat(color);
  const pantsMat = mat(pants);
  const skinMat = mat(skin);
  mats.push(shirtMat, pantsMat, skinMat);

  const add = (w, h, d, material, x, y, z, parent = root) => {
    const geo = new THREE.BoxGeometry(w, h, d);
    geoms.push(geo);
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  const torso = add(0.52, 0.62, 0.3, shirtMat, 0, 1.08, 0);
  torso.name = 'torso';
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), skinMat);
  geoms.push(head.geometry);
  head.position.set(0, 1.6, 0);
  head.castShadow = true;
  root.add(head);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.255, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), mat(index % 2 ? 0xfacc15 : 0x111827));
  geoms.push(cap.geometry);
  mats.push(cap.material);
  cap.position.set(0, 1.63, 0);
  root.add(cap);

  const armL = new THREE.Group();
  armL.position.set(-0.34, 1.32, 0);
  root.add(armL);
  add(0.17, 0.55, 0.17, skinMat, 0, -0.28, 0, armL);
  const armR = new THREE.Group();
  armR.position.set(0.34, 1.32, 0);
  root.add(armR);
  add(0.17, 0.55, 0.17, skinMat, 0, -0.28, 0, armR);

  const legL = new THREE.Group();
  legL.position.set(-0.15, 0.72, 0);
  root.add(legL);
  add(0.2, 0.72, 0.2, pantsMat, 0, -0.36, 0, legL);
  const legR = new THREE.Group();
  legR.position.set(0.15, 0.72, 0);
  root.add(legR);
  add(0.2, 0.72, 0.2, pantsMat, 0, -0.36, 0, legR);

  const walk = (phase, amount = 1) => {
    const swing = Math.sin(phase) * 0.7 * amount;
    armL.rotation.x = swing;
    armR.rotation.x = -swing;
    legL.rotation.x = -swing * 0.9;
    legR.rotation.x = swing * 0.9;
    root.position.y = Math.abs(Math.sin(phase)) * 0.04 * amount;
  };

  const reset = () => {
    armL.rotation.set(0, 0, 0);
    armR.rotation.set(0, 0, 0);
    legL.rotation.set(0, 0, 0);
    legR.rotation.set(0, 0, 0);
    root.rotation.set(0, 0, 0);
    root.position.set(0, 0, 0);
    root.visible = true;
  };

  const dispose = () => {
    if (root.parent) root.parent.remove(root);
    for (let i = 0; i < geoms.length; i += 1) geoms[i].dispose();
    for (let i = 0; i < mats.length; i += 1) mats[i].dispose();
    geoms.length = 0;
    mats.length = 0;
  };

  return { root, walk, reset, dispose, armL, armR, legL, legR };
}

export function createPedestrianPool(scene, count = 18) {
  const pool = [];
  for (let i = 0; i < count; i += 1) {
    const visual = createPedestrianVisual({
      color: `#${SHIRTS[i % SHIRTS.length].toString(16).padStart(6, '0')}`,
      pants: `#${PANTS[i % PANTS.length].toString(16).padStart(6, '0')}`,
      skin: `#${SKINS[i % SKINS.length].toString(16).padStart(6, '0')}`,
      index: i,
    });
    visual.root.visible = false;
    scene.add(visual.root);
    pool.push(visual);
  }
  return {
    pool,
    dispose: () => {
      for (let i = 0; i < pool.length; i += 1) pool[i].dispose();
      pool.length = 0;
    },
  };
}
