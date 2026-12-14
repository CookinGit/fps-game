// Bullet tracers, impacts, muzzle flashes, explosions and particles.
import * as THREE from 'three';

function flashTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,250,220,1)');
  grad.addColorStop(0.35, 'rgba(255,190,80,0.85)');
  grad.addColorStop(1, 'rgba(255,120,10,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

const particleGeo = new THREE.BoxGeometry(1, 1, 1);
const flashTex = flashTexture();

export class Effects {
  constructor(scene, settings) {
    this.scene = scene;
    this.settings = settings;
    this.items = [];
    this.flashSprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: flashTex, color: 0xffd9a0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true,
    }));
    this.flashSprite.scale.set(0.55, 0.55, 0.55);
    this.flashSprite.visible = false;
    scene.add(this.flashSprite);
    this.flashLight = new THREE.PointLight(0xffb060, 0, 9, 2);
    scene.add(this.flashLight);
  }

  add(mesh, life, update) {
    this.scene.add(mesh);
    this.items.push({ mesh, life, max: life, update });
  }

  tracer(from, to, color = 0xffd9a0) {
    const geo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(from.x, from.y, from.z),
      new THREE.Vector3(to.x, to.y, to.z),
    ]);
    const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.6 });
    const line = new THREE.Line(geo, mat);
    this.add(line, 0.09, (it, dt, k) => { mat.opacity = 0.6 * k; });
  }

  particle(pos, vel, color, size, life, gravity = 12) {
    if (this.items.length > 240) return;
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true });
    const mesh = new THREE.Mesh(particleGeo, mat);
    mesh.scale.setScalar(size);
    mesh.position.set(pos.x, pos.y, pos.z);
    this.add(mesh, life, (it, dt, k) => {
      it.vel = it.vel || vel.clone();
      it.vel.y -= gravity * dt;
      mesh.position.addScaledVector(it.vel, dt);
      mesh.scale.setScalar(size * (0.4 + k * 0.6));
      mat.opacity = k;
    });
  }

  impact(point, normal, kind = 'wall') {
    const n = normal || new THREE.Vector3(0, 1, 0);
    const color = kind === 'blood' && this.settings.get('blood') ? 0x9e2a24 : 0xffcb7a;
    for (let i = 0; i < 5; i++) {
      const vel = n.clone().multiplyScalar(1.5 + Math.random() * 2.4)
        .add(new THREE.Vector3((Math.random() - 0.5) * 2.4, Math.random() * 2.4, (Math.random() - 0.5) * 2.4));
      this.particle(point, vel, i % 2 ? color : 0xdedede, 0.035 + Math.random() * 0.03, 0.35 + Math.random() * 0.3);
    }
    const puff = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 5), new THREE.MeshBasicMaterial({
      color: kind === 'blood' ? 0x661a14 : 0x8e8a80, transparent: true, opacity: 0.55,
    }));
    puff.position.copy(point);
    this.add(puff, 0.3, (it, dt, k) => { puff.scale.setScalar(0.09 + (1 - k) * 0.16); puff.material.opacity = 0.5 * k; });
  }

  headBurst(point) {
    for (let i = 0; i < 14; i++) {
      const vel = new THREE.Vector3((Math.random() - 0.5) * 4.5, Math.random() * 4, (Math.random() - 0.5) * 4.5);
      this.particle(point, vel, i % 3 === 0 ? 0xffd27a : 0xc23a2c, 0.045 + Math.random() * 0.04, 0.5 + Math.random() * 0.4);
    }
  }

  muzzle(pos) {
    if (!pos) return;
    this.flashSprite.position.copy(pos);
    this.flashSprite.material.rotation = Math.random() * Math.PI * 2;
    this.flashSprite.scale.setScalar(0.42 + Math.random() * 0.22);
    this.flashSprite.visible = true;
    this.flashLight.position.copy(pos);
    this.flashLight.intensity = 8;
    clearTimeout(this.flashTimer);
    this.flashTimer = setTimeout(() => { this.flashSprite.visible = false; this.flashLight.intensity = 0; }, 55);
  }

  explosion(pos, radius = 5) {
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshBasicMaterial({
      color: 0xffa348, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    sphere.position.copy(pos);
    this.add(sphere, 0.55, (it, dt, k) => {
      sphere.scale.setScalar(radius * (1.15 - k * 0.9));
      sphere.material.opacity = 0.75 * k;
    });
    const light = new THREE.PointLight(0xffa040, 90, radius * 4, 2);
    light.position.copy(pos);
    light.position.y += 0.7;
    this.add(light, 0.45, (it, dt, k) => { light.intensity = 90 * k; });
    for (let i = 0; i < 26; i++) {
      const dir = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.9, Math.random() - 0.5).normalize();
      this.particle(pos, dir.multiplyScalar(2 + Math.random() * 7), i % 4 === 0 ? 0xffd27a : 0x6b6259, 0.06 + Math.random() * 0.09, 0.6 + Math.random() * 0.7, 6);
    }
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.6, 0.9, 32), new THREE.MeshBasicMaterial({
      color: 0xffc07a, transparent: true, opacity: 0.6, side: THREE.DoubleSide,
    }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.copy(pos);
    ring.position.y = Math.max(0.05, pos.y - 0.5);
    this.add(ring, 0.5, (it, dt, k) => {
      ring.scale.setScalar(radius * (1.6 - k * 1.2));
      ring.material.opacity = 0.6 * k;
    });
  }

  update(dt) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.life -= dt;
      const k = Math.max(0, it.life / it.max);
      if (it.update) it.update(it, dt, k);
      if (it.life <= 0) {
        this.scene.remove(it.mesh);
        if (it.mesh.geometry && it.mesh.geometry !== particleGeo) it.mesh.geometry.dispose();
        if (it.mesh.material) it.mesh.material.dispose();
        this.items.splice(i, 1);
      }
    }
  }
}
