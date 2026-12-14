// Low-poly operators. Every operator uses the exact same skeleton and head size.
import * as THREE from 'three';
import { charById } from './defs.js';

const HEAD_RADIUS = 0.155;
const skinMat = (hex) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.85 });

function nameSprite(name, color = '#cfd7df') {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.font = 'bold 26px Arial';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = 'rgba(0,0,0,0.45)';
  g.fillRect(24, 12, 208, 40);
  g.fillStyle = color;
  g.fillText(name.toUpperCase(), 128, 33);
  const tex = new THREE.CanvasTexture(c);
  const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false, opacity: 0.75 }));
  spr.scale.set(0.78, 0.2, 1);
  spr.position.y = 2.02;
  return spr;
}

export function buildCharacter(charId, opts = {}) {
  const ch = charById(charId);
  const col = ch.colors;
  const group = new THREE.Group();
  const suit = new THREE.MeshStandardMaterial({ color: col.suit, roughness: 0.82, metalness: 0.1 });
  const accent = new THREE.MeshStandardMaterial({ color: col.accent, roughness: 0.55, metalness: 0.25, emissive: col.accent, emissiveIntensity: 0.12 });
  const gear = new THREE.MeshStandardMaterial({ color: col.gear, roughness: 0.75, metalness: 0.35 });
  const skin = skinMat(col.skin);

  // legs with pivots
  const legGeo = new THREE.CapsuleGeometry(0.095, 0.62, 4, 8);
  const legL = new THREE.Group();
  const legR = new THREE.Group();
  for (const [pivot, x] of [[legL, -0.13], [legR, 0.13]]) {
    pivot.position.set(x, 0.92, 0);
    const mesh = new THREE.Mesh(legGeo, suit);
    mesh.position.y = -0.4;
    pivot.add(mesh);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.14, 0.3), gear);
    boot.position.set(0, -0.82, 0.03);
    pivot.add(boot);
    group.add(pivot);
  }

  // hips
  const hips = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.24, 0.26), suit);
  hips.position.y = 0.92;
  group.add(hips);

  // torso
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.25, 0.4, 5, 10), suit);
  torso.position.y = 1.22;
  torso.scale.z = 0.78;
  group.add(torso);
  const vest = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.42, 0.26), gear);
  vest.position.set(0, 1.24, 0.02);
  group.add(vest);
  const chestStrip = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 0.02), accent);
  chestStrip.position.set(0, 1.33, -0.16);
  group.add(chestStrip);

  // belt
  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.28), gear);
  belt.position.y = 1.0;
  group.add(belt);

  // shoulders + arms
  const armGeo = new THREE.CapsuleGeometry(0.075, 0.44, 4, 8);
  const armL = new THREE.Group();
  const armR = new THREE.Group();
  for (const [pivot, x, s] of [[armL, -0.3, 1], [armR, 0.3, -1]]) {
    pivot.position.set(x, 1.44, 0);
    pivot.rotation.x = -0.95;
    pivot.rotation.z = 0.12 * s;
    const mesh = new THREE.Mesh(armGeo, suit);
    mesh.position.y = -0.26;
    pivot.add(mesh);
    const glove = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.13, 0.14), gear);
    glove.position.set(0, -0.52, 0.02);
    pivot.add(glove);
    group.add(pivot);
  }
  const pauldronGeo = new THREE.SphereGeometry(0.14, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  for (const x of [-0.3, 0.3]) {
    const p = new THREE.Mesh(pauldronGeo, accent);
    p.position.set(x, 1.46, 0);
    p.scale.set(1, 0.8, 1);
    group.add(p);
  }

  // neck + head (identical size for all operators)
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.12, 8), skin);
  neck.position.y = 1.52;
  group.add(neck);
  const head = new THREE.Mesh(new THREE.SphereGeometry(HEAD_RADIUS, 16, 12), skin);
  head.position.y = 1.63;
  head.scale.set(0.95, 1.06, 0.98);
  group.add(head);

  // simple face plate + eyes
  const visorMat = new THREE.MeshStandardMaterial({ color: 0x14181d, roughness: 0.3, metalness: 0.4 });
  const eyes = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.045, 0.03), visorMat);
  eyes.position.set(0, 1.65, -0.145);
  group.add(eyes);

  // per-operator headgear (no size advantage: all keep inside the same head box)
  const headgear = new THREE.Group();
  if (ch.id === 'rook' || ch.id === 'bastion') {
    const helm = new THREE.Mesh(new THREE.SphereGeometry(0.175, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), gear);
    helm.position.y = 1.66;
    headgear.add(helm);
    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.035, 0.1), gear);
    brim.position.set(0, 1.655, -0.13);
    headgear.add(brim);
    if (ch.id === 'bastion') {
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.22, 5), gear);
      ant.position.set(0.12, 1.87, -0.02);
      headgear.add(ant);
    }
  } else if (ch.id === 'juno') {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.163, 0.028, 6, 14), accent);
    band.rotation.x = Math.PI / 2;
    band.position.y = 1.7;
    headgear.add(band);
    const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.2, 3, 6), gear);
    tail.position.set(0, 1.6, -0.2);
    tail.rotation.x = 0.5;
    headgear.add(tail);
  } else if (ch.id === 'kestrel') {
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.16, 0.09, 12), accent);
    cap.position.y = 1.76;
    headgear.add(cap);
    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.025, 0.14), gear);
    brim.position.set(0, 1.725, -0.16);
    headgear.add(brim);
    const hair = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 0.1), gear);
    hair.position.set(0, 1.52, 0.14);
    headgear.add(hair);
  } else if (ch.id === 'vex') {
    const hood = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.34, 10, 1, true), suit);
    hood.position.y = 1.75;
    headgear.add(hood);
    const mask = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.09, 0.06), gear);
    mask.position.set(0, 1.56, -0.12);
    headgear.add(mask);
  } else if (ch.id === 'mako') {
    const beanie = new THREE.Mesh(new THREE.SphereGeometry(0.168, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), gear);
    beanie.position.y = 1.68;
    headgear.add(beanie);
    const gog = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.08, 0.06), accent);
    gog.position.set(0, 1.68, -0.14);
    headgear.add(gog);
  }
  group.add(headgear);

  // invisible hitboxes
  const hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
  const headBox = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.3, 0.32), hitMat);
  headBox.position.y = 1.64;
  headBox.userData.head = true;
  group.add(headBox);
  const bodyBox = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.72, 0.42), hitMat);
  bodyBox.position.y = 1.16;
  bodyBox.userData.head = false;
  group.add(bodyBox);
  const legsBox = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.9, 0.4), hitMat);
  legsBox.position.y = 0.45;
  legsBox.userData.head = false;
  group.add(legsBox);

  const tag = nameSprite(opts.name || ch.name, opts.tagColor);
  group.add(tag);

  group.userData = {
    charId: ch.id, head, torso, legL, legR, armL, armR, tag,
    hitHead: headBox, hitBody: bodyBox, hitLegs: legsBox,
    accent: col.accent,
    update(dt, moving, speed = 1) {
      const t = performance.now() / 1000;
      const amp = moving ? 0.65 * Math.min(1, speed) : 0;
      legL.rotation.x = Math.sin(t * 9) * amp;
      legR.rotation.x = -Math.sin(t * 9) * amp;
      armL.rotation.x = -0.95 - Math.sin(t * 9) * amp * 0.4;
      armR.rotation.x = -0.95 + Math.sin(t * 9) * amp * 0.4;
      torso.position.y = 1.22 + (moving ? Math.sin(t * 18) * 0.012 : 0);
    },
  };

  return group;
}
