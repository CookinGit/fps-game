// Drydock 17 map geometry, collision boxes and bomb sites.
import * as THREE from 'three';
import { MAP } from './defs.js';

function noiseTexture(base, spec, size = 256, lines = 0, lineColor = 'rgba(0,0,0,0.18)') {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = base;
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 2400; i++) {
    const a = Math.random() * 0.14;
    g.fillStyle = Math.random() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a * 1.6})`;
    const r = Math.random() * 2.6 + 0.4;
    g.fillRect(Math.random() * size, Math.random() * size, r, r);
  }
  if (lines) {
    g.strokeStyle = lineColor;
    g.lineWidth = 2;
    const step = size / lines;
    for (let i = 0; i <= lines; i++) {
      g.beginPath(); g.moveTo(i * step, 0); g.lineTo(i * step, size); g.stroke();
      g.beginPath(); g.moveTo(0, i * step); g.lineTo(size, i * step); g.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function letterTexture(letter, color = '#e0a23a') {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(0,0,0,0)';
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = color;
  g.lineWidth = 6;
  g.beginPath(); g.arc(64, 64, 52, 0, Math.PI * 2); g.stroke();
  g.fillStyle = color;
  g.font = 'bold 72px Arial';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(letter, 64, 70);
  return new THREE.CanvasTexture(c);
}

function textTexture(text, color = '#cfd7df') {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.font = 'bold 30px Arial';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = 'rgba(0,0,0,0.4)';
  g.fillRect(40, 8, 176, 48);
  g.fillStyle = color;
  g.fillText(text, 128, 33);
  return new THREE.CanvasTexture(c);
}

export function buildWorld(scene) {
  const colliders = [];
  const solids = [];
  const group = new THREE.Group();
  scene.add(group);

  const floorTex = noiseTexture('#2b3038', 0, 512, 8, 'rgba(0,0,0,0.22)');
  floorTex.repeat.set(14, 14);
  const wallTex = noiseTexture('#3a4149', 0, 256, 4, 'rgba(0,0,0,0.12)');
  wallTex.repeat.set(3, 2);
  const metalTex = noiseTexture('#4c535b', 0, 256, 0);

  const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.95, metalness: 0.05, color: 0x9aa3ad });
  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.9, color: 0x8a929b });
  const metalMat = new THREE.MeshStandardMaterial({ map: metalTex, roughness: 0.55, metalness: 0.45, color: 0x7d8590 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x2b333b, roughness: 0.8, metalness: 0.3 });
  const amberMat = new THREE.MeshStandardMaterial({ color: 0xd88b26, roughness: 0.6, metalness: 0.35, emissive: 0x6a3d00, emissiveIntensity: 0.4 });
  const blueMat = new THREE.MeshStandardMaterial({ color: 0x3a5876, roughness: 0.7, metalness: 0.4 });
  const rustMat = new THREE.MeshStandardMaterial({ color: 0x7a4a34, roughness: 0.9, metalness: 0.2 });
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x5b6169, roughness: 0.95 });

  // floor
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(70, 70), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  floor.name = 'floor';
  group.add(floor);
  solids.push(floor);

  const boxGeo = new THREE.BoxGeometry(1, 1, 1);

  function box(x, y, z, w, h, d, mat, opts = {}) {
    const mesh = new THREE.Mesh(boxGeo, mat);
    mesh.scale.set(w, h, d);
    mesh.position.set(x, y + h / 2, z);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    group.add(mesh);
    if (opts.solid !== false) {
      colliders.push({
        min: [x - w / 2, y, z - d / 2],
        max: [x + w / 2, y + h, z + d / 2],
      });
      solids.push(mesh);
    }
    return mesh;
  }

  // perimeter
  box(0, 0, -31.5, 70, 9, 3, wallMat);
  box(0, 0, 31.5, 70, 9, 3, wallMat);
  box(-31.5, 0, 0, 3, 9, 70, wallMat);
  box(31.5, 0, 0, 3, 9, 70, wallMat);

  // warehouse shell around site A
  const wh = { x0: 6, x1: 24, z0: -24, z1: -2, h: 6.2 };
  box(7.5, 0, wh.z1, 3, wh.h, 0.7, wallMat);          // south left
  box(20.5, 0, wh.z1, 7, wh.h, 0.7, wallMat);         // south right
  box(15, 0, wh.z0, 18, wh.h, 0.7, wallMat);           // north
  box(wh.x0, 0, -20.4, 0.7, wh.h, 7.2, wallMat);       // west upper
  box(wh.x0, 0, -7, 0.7, wh.h, 10, wallMat);           // west lower
  box(wh.x1, 0, -22, 0.7, wh.h, 4, wallMat);           // east upper
  box(wh.x1, 0, -8.7, 0.7, wh.h, 13.4, wallMat);       // east lower
  box(15, wh.h, -13, 18.8, 0.4, 22.5, darkMat, { solid: true }); // roof
  // roof supports
  for (const [x, z] of [[8, -22], [22, -22], [8, -4], [22, -4]]) box(x, 0, z, 0.7, wh.h, 0.7, metalMat);
  // hazard strip at door
  box(14, 0.001, -1.4, 6, 0.02, 1.6, amberMat, { solid: false });

  // interior crates at A
  box(11, 0, -16, 2.4, 2.2, 2.4, darkMat);
  box(18, 0, -18.5, 3, 1.2, 2, rustMat);
  box(19.5, 0, -8, 2, 2.8, 2, darkMat);
  box(8.4, 0, -7.5, 1.6, 1, 1.6, rustMat);

  // site B platform
  box(-14, 0, 14, 16, 1.2, 16, concreteMat);
  box(-14, 1.2, 14, 16.2, 0.12, 16.2, metalMat, { solid: false });
  // stairs up to B (east side)
  for (let i = 0; i < 6; i++) {
    const top = 1.0 - i * 0.2;
    box(-6.3 + i * 0.6 + 0.3, 0, 12, 0.62, top, 4.2, concreteMat);
  }
  // railings on platform
  for (const z of [6.4, 21.6]) box(-14, 1.2, z, 16, 0.9, 0.25, metalMat);
  box(-22, 1.2, 14, 0.25, 0.9, 16, metalMat);
  box(-6, 1.2, 17.5, 0.25, 0.9, 9, metalMat);
  // crates on B
  box(-19, 1.2, 10, 2.2, 1.6, 2.2, rustMat);
  box(-10.5, 1.2, 19, 2.6, 1.1, 1.8, darkMat);

  // mid clutter
  box(0.5, 0, 4, 6.4, 2.9, 2.7, blueMat);
  box(0.5, 2.9, 4, 6.4, 0.18, 2.72, darkMat, { solid: false });
  box(-9.5, 0, 2.5, 2.8, 2.9, 6.2, rustMat);
  box(20.5, 0, 6, 2.6, 2.6, 2.6, darkMat);
  box(20.5, 2.6, 6, 1.4, 1.4, 1.4, rustMat);
  box(2.5, 0, -18.5, 2.8, 2.9, 6, metalMat);
  box(-16.5, 0, -6, 3.2, 2.2, 2.2, darkMat);
  box(-2.4, 0, 17.5, 2.2, 2.2, 2.2, rustMat);
  box(24, 0, 18, 2.7, 2.9, 6, blueMat);
  box(10, 0, 15, 4, 1.1, 1.2, concreteMat);
  box(-24, 0, 2, 2.4, 1, 2.4, darkMat);
  box(7, 0, 24, 5, 1.3, 1.4, concreteMat);
  box(-19, 0, 24, 6, 1.1, 1.3, concreteMat);

  // mid wall with a door
  box(-24, 0, -1, 6, 4, 0.6, wallMat);
  box(-11, 0, -1, 7, 4, 0.6, wallMat);
  box(-16, 3.2, -1, 4, 0.8, 0.6, metalMat);

  // barrels
  const barrelGeo = new THREE.CylinderGeometry(0.42, 0.42, 1.05, 12);
  const barrelMat = new THREE.MeshStandardMaterial({ color: 0x8a5a2a, roughness: 0.8, metalness: 0.3 });
  for (const [x, z] of [[-4, 8], [-3.2, 8.8], [22.5, 12], [-20, -14], [17, 2.5], [-7, -18]]) {
    const b = new THREE.Mesh(barrelGeo, barrelMat);
    b.position.set(x, 0.52, z);
    group.add(b);
    solids.push(b);
    colliders.push({ min: [x - 0.42, 0, z - 0.42], max: [x + 0.42, 1.05, z + 0.42] });
  }

  // lamp posts with light
  const lampGeo = new THREE.CylinderGeometry(0.09, 0.12, 6, 8);
  const lampMat = new THREE.MeshStandardMaterial({ color: 0x333b43, roughness: 0.7, metalness: 0.5 });
  const lampHeadMat = new THREE.MeshStandardMaterial({ color: 0xffe0a8, emissive: 0xffc46a, emissiveIntensity: 2.2 });
  const lampSpots = [[-12, -10], [10, 10], [-18, 16], [20, -6], [2, 26], [-26, -20]];
  for (const [x, z] of lampSpots) {
    const post = new THREE.Mesh(lampGeo, lampMat);
    post.position.set(x, 3, z);
    group.add(post);
    solids.push(post);
    colliders.push({ min: [x - 0.14, 0, z - 0.14], max: [x + 0.14, 6, z + 0.14] });
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.16, 0.34), lampHeadMat);
    head.position.set(x, 6, z);
    group.add(head);
    const light = new THREE.PointLight(0xffb964, 26, 22, 2);
    light.position.set(x, 5.7, z);
    group.add(light);
  }

  // warehouse interior lights
  for (const [x, z] of [[11, -18], [18, -8], [15, -12]]) {
    const l = new THREE.PointLight(0xffd8a0, 14, 15, 2);
    l.position.set(x, 5, z);
    group.add(l);
    const panel = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.08, 0.4), lampHeadMat);
    panel.position.set(x, 5.4, z);
    group.add(panel);
  }

  // bomb site markers
  const sites = {};
  for (const key of Object.keys(MAP.sites)) {
    const site = MAP.sites[key];
    const y = key === 'B' ? 1.27 : 0.02;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(site.radius - 0.25, site.radius, 40),
      new THREE.MeshBasicMaterial({ color: 0xd88b26, transparent: true, opacity: 0.55, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(site.pos[0], y, site.pos[2]);
    group.add(ring);
    const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: letterTexture(key), transparent: true, depthWrite: false }));
    spr.position.set(site.pos[0], y + 2.4, site.pos[2]);
    spr.scale.set(1.6, 1.6, 1.6);
    group.add(spr);
    sites[key] = { ...site, ring };
  }

  // spawn markings
  for (const [team, list] of [['A', MAP.spawnA], ['B', MAP.spawnB]]) {
    for (const sp of list) {
      const mark = new THREE.Mesh(
        new THREE.RingGeometry(0.45, 0.62, 16),
        new THREE.MeshBasicMaterial({ color: team === 'A' ? 0xd88b26 : 0x56b8a8, transparent: true, opacity: 0.35 })
      );
      mark.rotation.x = -Math.PI / 2;
      mark.position.set(sp[0], 0.03, sp[2]);
      group.add(mark);
    }
  }

  // sky and light
  scene.background = new THREE.Color(0x161d26);
  scene.fog = new THREE.FogExp2(0x161d26, 0.014);
  const hemi = new THREE.HemisphereLight(0x9db4c9, 0x2e3238, 1.6);
  scene.add(hemi);
  scene.add(new THREE.AmbientLight(0x5c6b7a, 0.55));
  const sun = new THREE.DirectionalLight(0xffd9a8, 1.7);
  sun.position.set(26, 40, 14);
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0x6f8ba8, 0.5);
  fill.position.set(-18, 20, -26);
  scene.add(fill);

  return { group, colliders, solids, sites, size: 31 };
}

// Pop targets for the offline shooting range.
export function addRangeTargets(scene, group) {
  const targets = [];
  const postMat = new THREE.MeshStandardMaterial({ color: 0x4a3a2a, roughness: 0.9 });
  const plateMat = new THREE.MeshStandardMaterial({ color: 0xd7d9dc, roughness: 0.6, metalness: 0.2 });
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xc9482f, side: THREE.DoubleSide });
  const spots = [
    [-6, 18, 12], [0, 18, 16], [6, 18, 12],
    [-4, 12, 22], [4, 12, 22],
    [-9, 6, 30], [0, 6, 34], [9, 6, 30],
    [12, 20, 30], [-14, 20, 28],
  ];
  for (let i = 0; i < spots.length; i++) {
    const [x, dist, z] = spots[i];
    const g = new THREE.Group();
    g.position.set(x - 10, 0, 26 - dist);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.5, 0.16), postMat);
    post.position.y = 0.75;
    g.add(post);
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.08, 20), plateMat);
    plate.rotation.x = Math.PI / 2;
    plate.position.y = 1.6;
    plate.userData.targetIndex = i;
    g.add(plate);
    const inner = new THREE.Mesh(new THREE.CircleGeometry(0.2, 16), ringMat);
    inner.position.set(0, 1.6, 0.05);
    g.add(inner);
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: textTexture(`${dist} M`, '#93a1ae'), transparent: true, opacity: 0.75, depthWrite: false }));
    label.position.set(0, 2.35, 0);
    label.scale.set(0.7, 0.22, 1);
    g.add(label);
    scene.add(g);
    targets.push({ group: g, plate, inner, alive: true, respawn: 0, distance: dist, points: Math.round(40 + dist * 2.2), index: i });
  }
  return targets;
}
