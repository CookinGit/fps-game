// First person weapon models built from simple parts.
import * as THREE from 'three';

const FLAT = { depthTest: false, depthWrite: false, roughness: 0.55, metalness: 0.3 };

function mat(color, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, ...FLAT, ...extra });
}

export const VIEW = {
  rifle: { pos: [0.25, -0.23, -0.66], ads: [0, -0.14, -0.54], rot: [0, 0.03, 0], scale: 0.9 },
  pistol: { pos: [0.23, -0.22, -0.6], ads: [0, -0.12, -0.5], rot: [0, 0.02, 0], scale: 0.9 },
  sniper: { pos: [0.26, -0.24, -0.74], ads: [0, -0.11, -0.6], rot: [0, 0.02, 0], scale: 0.9 },
  knife: { pos: [0.28, -0.22, -0.56], ads: [0.16, -0.18, -0.5], rot: [0, 0, 0], scale: 0.9 },
  grenade: { pos: [0.3, -0.3, -0.62], ads: [0.2, -0.24, -0.58], rot: [0, 0, 0], scale: 0.9 },
};

export function buildViewModel(id) {
  const group = new THREE.Group();
  group.userData.muzzle = new THREE.Object3D();

  const metal = mat(0x353c44, { metalness: 0.6, roughness: 0.45 });
  const dark = mat(0x1c2025, { metalness: 0.4 });
  const wood = mat(0x5a4330, { roughness: 0.8, metalness: 0.1 });
  const accent = mat(0xb8782c, { emissive: 0x3a2308, emissiveIntensity: 0.5 });
  const bladeMat = mat(0xc8ced6, { metalness: 0.9, roughness: 0.22 });

  if (id === 'rifle') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.13, 0.46), metal);
    body.position.set(0, 0, -0.1);
    group.add(body);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.03, 0.4), dark);
    rail.position.set(0, 0.08, -0.12);
    group.add(rail);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.42, 8), dark);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.02, -0.54);
    group.add(barrel);
    const handguard = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.09, 0.26), dark);
    handguard.position.set(0, 0.01, -0.36);
    group.add(handguard);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.17, 0.09), accent);
    mag.position.set(0, -0.14, -0.06);
    mag.rotation.x = 0.16;
    group.add(mag);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.19, 0.09), dark);
    grip.position.set(0, -0.15, 0.13);
    grip.rotation.x = -0.24;
    group.add(grip);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.11, 0.26), dark);
    stock.position.set(0, 0.01, 0.24);
    group.add(stock);
    const sight = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.07), dark);
    sight.position.set(0, 0.115, -0.02);
    group.add(sight);
    const sightGlass = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.035, 0.01), mat(0x7ec8d8, { emissive: 0x1a6a7a, emissiveIntensity: 0.8 }));
    sightGlass.position.set(0, 0.115, -0.056);
    group.add(sightGlass);
    group.userData.muzzle.position.set(0, 0.02, -0.76);
    group.userData.magMesh = mag;
    group.userData.scopeEye = new THREE.Vector3(0, 0.115, -0.02);
  } else if (id === 'pistol') {
    const slide = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.08, 0.3), metal);
    slide.position.set(0, 0.04, -0.12);
    group.add(slide);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.09, 8), dark);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.04, -0.3);
    group.add(barrel);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.22, 0.1), dark);
    grip.position.set(0, -0.11, 0.005);
    grip.rotation.x = -0.2;
    group.add(grip);
    const trigger = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.05, 0.05), metal);
    trigger.position.set(0, -0.045, -0.04);
    group.add(trigger);
    const dots = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 0.012), accent);
    dots.position.set(0, 0.085, -0.24);
    group.add(dots);
    group.userData.muzzle.position.set(0, 0.04, -0.36);
    group.userData.magMesh = grip;
  } else if (id === 'sniper') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.11, 0.5), metal);
    body.position.set(0, 0, -0.08);
    group.add(body);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.55, 8), dark);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.015, -0.6);
    group.add(barrel);
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.26, 10), dark);
    scope.rotation.x = Math.PI / 2;
    scope.position.set(0, 0.12, -0.11);
    group.add(scope);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.042, 12), mat(0x6fb6c4, { emissive: 0x1c5560, emissiveIntensity: 1 }));
    lens.position.set(0, 0.12, 0.02);
    lens.rotation.y = Math.PI;
    group.add(lens);
    const lensMat = new THREE.MeshStandardMaterial({ color: 0x6fb6c4, emissive: 0x1c5560, emissiveIntensity: 1, side: THREE.DoubleSide });
    lens.material = lensMat;
    const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.12, 6), metal);
    bolt.rotation.z = Math.PI / 2;
    bolt.position.set(0.07, 0.03, 0.02);
    group.add(bolt);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.12, 0.12), accent);
    mag.position.set(0, -0.1, -0.06);
    group.add(mag);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.3), wood);
    stock.position.set(0, -0.02, 0.3);
    group.add(stock);
    const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.07, 0.2), wood);
    cheek.position.set(0, 0.06, 0.22);
    group.add(cheek);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.18, 0.09), dark);
    grip.position.set(0, -0.14, 0.1);
    grip.rotation.x = -0.2;
    group.add(grip);
    group.userData.muzzle.position.set(0, 0.015, -0.9);
    group.userData.magMesh = mag;
  } else if (id === 'knife') {
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, 0.2), dark);
    handle.position.set(0, -0.02, 0.02);
    group.add(handle);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.03, 0.04), accent);
    guard.position.set(0, 0, -0.09);
    group.add(guard);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.07, 0.32), bladeMat);
    blade.position.set(0, 0.015, -0.25);
    group.add(blade);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.14, 4), bladeMat);
    tip.rotation.x = -Math.PI / 2;
    tip.rotation.y = Math.PI / 4;
    tip.position.set(0, 0.05, -0.44);
    group.add(tip);
    group.userData.muzzle.position.set(0, 0, -0.4);
    group.userData.magMesh = handle;
  } else {
    // grenade
    const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.085, 1), mat(0x4a5a3a, { roughness: 0.7 }));
    body.position.set(0, 0, -0.05);
    group.add(body);
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.02, 0.19), accent);
    band.position.set(0, 0, -0.05);
    group.add(band);
    const pin = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.008, 5, 8), metal);
    pin.position.set(0.06, 0.09, -0.05);
    pin.rotation.y = Math.PI / 2;
    group.add(pin);
    const spoon = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.12, 0.03), metal);
    spoon.position.set(-0.06, 0.06, -0.05);
    group.add(spoon);
    group.userData.muzzle.position.set(0, 0, -0.05);
    group.userData.magMesh = body;
  }

  group.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = false;
      o.receiveShadow = false;
      o.frustumCulled = false;
      o.renderOrder = 998;
    }
  });
  group.userData.muzzleObj = group.userData.muzzle;
  group.add(group.userData.muzzle);
  group.scale.setScalar((VIEW[id] || VIEW.rifle).scale || 1);
  return group;
}
