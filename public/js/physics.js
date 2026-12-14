// Box collision for a cylinder-ish player, with stair stepping.
export const RADIUS = 0.36;
export const HEIGHT = 1.82;
export const EYE = 1.66;
export const GRAVITY = 24;

const EPS = 0.001;

function overlapsXZ(pos, box, r) {
  return pos[0] + r > box.min[0] && pos[0] - r < box.max[0] &&
         pos[2] + r > box.min[2] && pos[2] - r < box.max[2];
}

export function movePlayer(pos, vel, colliders, dt, canStep = true) {
  const r = RADIUS;
  const feetY = pos[1];
  const headY = feetY + HEIGHT;

  // horizontal X
  let nx = pos[0] + vel[0] * dt;
  for (const c of colliders) {
    if (headY <= c.min[1] + EPS || feetY + 0.18 >= c.max[1] - EPS) continue;
    if (!overlapsXZ([nx, pos[1], pos[2]], c, r)) continue;
    const step = c.max[1] - feetY;
    if (canStep && step > 0 && step <= 0.55) {
      pos[1] = c.max[1];
      continue;
    }
    if (nx > pos[0]) nx = c.min[0] - r - EPS;
    else if (nx < pos[0]) nx = c.max[0] + r + EPS;
    vel[0] = 0;
  }
  pos[0] = nx;

  // horizontal Z
  let nz = pos[2] + vel[2] * dt;
  for (const c of colliders) {
    if (pos[1] + HEIGHT <= c.min[1] + EPS || pos[1] + 0.18 >= c.max[1] - EPS) continue;
    if (!overlapsXZ([pos[0], pos[1], nz], c, r)) continue;
    const step = c.max[1] - pos[1];
    if (canStep && step > 0 && step <= 0.55) {
      pos[1] = c.max[1];
      continue;
    }
    if (nz > pos[2]) nz = c.min[2] - r - EPS;
    else if (nz < pos[2]) nz = c.max[2] + r + EPS;
    vel[2] = 0;
  }
  pos[2] = nz;

  // vertical
  const oldY = pos[1];
  vel[1] -= GRAVITY * dt;
  let ny = oldY + vel[1] * dt;

  if (vel[1] <= 0) {
    let ground = 0;
    for (const c of colliders) {
      if (!overlapsXZ(pos, c, r * 0.92)) continue;
      if (c.max[1] <= oldY + 0.35 && c.max[1] > ground) ground = c.max[1];
    }
    if (ny <= ground && oldY >= ground - 0.4) {
      ny = ground;
      vel[1] = 0;
      return { grounded: true, hitCeiling: false };
    }
  } else {
    for (const c of colliders) {
      if (!overlapsXZ(pos, c, r * 0.9)) continue;
      if (oldY + HEIGHT <= c.min[1] + EPS && ny + HEIGHT > c.min[1]) {
        ny = c.min[1] - HEIGHT - EPS;
        vel[1] = 0;
        return { grounded: false, hitCeiling: true };
      }
    }
  }
  pos[1] = ny;
  return { grounded: vel[1] === 0 && ny <= 0.01, hitCeiling: false };
}

export function groundHeightAt(pos, colliders, r = RADIUS) {
  let ground = 0;
  for (const c of colliders) {
    if (!overlapsXZ(pos, c, r)) continue;
    if (c.max[1] <= pos[1] + 0.6 && c.max[1] > ground) ground = c.max[1];
  }
  return ground;
}

export function clampToMap(pos, size = 30.5) {
  pos[0] = Math.max(-size, Math.min(size, pos[0]));
  pos[2] = Math.max(-size, Math.min(size, pos[2]));
  if (pos[1] < 0) pos[1] = 0;
}
