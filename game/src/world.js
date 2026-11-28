// The game's rules and state, with no drawing and no browser in it: the running turkey, the
// scrolling world, obstacles and corn in fixed pools, jumping and ducking, collisions, score,
// lives, zones and the farmer closing in from behind. step() advances one fixed step and returns
// what happened as bit flags, so the caller can react (sound, announcements) without the world
// knowing about screens. Nothing here allocates after createWorld returns.
import {
  COMBO, CORN, FIELD, LIFE_EVERY_CORN, LIVES, NEAR_MISS_CLEARANCE, NEAR_MISS_POINTS, OBSTACLE,
  PALETTE, PLAYER, POINTS_PER_10_METRES, PX_PER_METRE, SPEED, WARMUP_GAP_FACTOR, WARMUP_SECONDS,
  ZONE_SECONDS, ZONES,
} from './config.js';

export const KIND_FENCE = 0;
export const KIND_HAY = 1;
export const KIND_PITCHFORK = 2;
export const KIND_BLOCK = 3;
export const KIND_SIGN = 4;
export const KIND_BARREL = 5;

export const EVENT_HIT = 1;
export const EVENT_CORN = 2;
export const EVENT_OVER = 4;
export const EVENT_JUMP = 8;
export const EVENT_DOUBLE = 16;
export const EVENT_LIFE = 32;
export const EVENT_ZONE = 64;
export const EVENT_GOLDEN = 128;
export const EVENT_NEARMISS = 256;
export const EVENT_COMBO = 512;

/** Collision boxes per kind, before the small forgiveness shrink: width and height off the ground. */
const OBSTACLE_SIZE = [
  { w: 30, h: 86 },   // fence: jump it
  { w: 76, h: 68 },   // hay bale: jump it
  { w: 22, h: 96 },   // pitchfork: jump it, tall and thin
  { w: 66, h: 60 },   // chopping block with the carving knife: jump it
  { w: 176, h: 0 },   // dinner sign: the board hangs low, duck under it (see signBoard)
  { w: 58, h: 58 },   // barrel: jump it, it rolls at you
];

/** The sign's board: its bottom edge sits between a standing turkey's head and a ducking one's. */
export function signBoard(ob) {
  return { x: ob.x, y: FIELD.groundY - 122, w: ob.w, h: 58 };
}

const OBSTACLE_POOL = 24;
const CORN_POOL = 110;
const PARTICLE_POOL = 160;
const POPUP_POOL = 24;

const PARTICLE_DUST = 0;
const PARTICLE_FEATHER = 1;
const PARTICLE_SPARK = 2;

function boxHitsCircle(box, cx, cy, r) {
  const nx = Math.max(box.x, Math.min(cx, box.x + box.w));
  const ny = Math.max(box.y, Math.min(cy, box.y + box.h));
  return (cx - nx) ** 2 + (cy - ny) ** 2 < r * r;
}

export function createWorld(random) {
  const player = {
    feetY: FIELD.groundY, vy: 0, grounded: true, jumpsUsed: 0, ducking: false,
    coyoteTimer: 0, bufferTimer: 0, invulnerable: 0, flapTimer: 0, landTimer: 0,
  };
  const obstacles = [];
  for (let i = 0; i < OBSTACLE_POOL; i += 1) obstacles.push({ active: false, kind: 0, x: 0, w: 0, h: 0, rot: 0, age: 0, passed: false, minClear: Infinity });
  const corns = [];
  for (let i = 0; i < CORN_POOL; i += 1) corns.push({ active: false, golden: false, x: 0, y: 0, phase: 0 });
  const popups = [];
  for (let i = 0; i < POPUP_POOL; i += 1) popups.push({ active: false, x: 0, y: 0, life: 0, maxLife: 1, text: '', color: '#ffffff', size: 20 });
  const particles = [];
  for (let i = 0; i < PARTICLE_POOL; i += 1) {
    particles.push({ active: false, kind: 0, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 3, color: '#ffffff', rot: 0 });
  }
  const state = {
    player, obstacles, corns, particles, popups,
    score: 0, cornScore: 0, cornCount: 0, lives: LIVES, lifeTier: 0,
    combo: 0, comboMult: 1, bonusScore: 0,
    hintText: null, hintAlpha: 0,
    distancePx: 0, distanceM: 0, elapsed: 0, time: 0, scrollX: 0, speed: SPEED.start,
    zoneIndex: 0, zoneTimer: 0, lifeTimer: 0, shake: 0, farmerGap: 1,
    spawnCooldown: 420, lineTimer: 3, dustTimer: 0,
  };

  function reset() {
    player.feetY = FIELD.groundY;
    player.vy = 0;
    player.grounded = true;
    player.jumpsUsed = 0;
    player.ducking = false;
    player.coyoteTimer = 0;
    player.bufferTimer = 0;
    player.invulnerable = 0;
    player.flapTimer = 0;
    player.landTimer = 0;
    for (const ob of obstacles) ob.active = false;
    for (const cob of corns) cob.active = false;
    for (const p of particles) p.active = false;
    for (const p of popups) p.active = false;
    state.score = 0;
    state.cornScore = 0;
    state.cornCount = 0;
    state.combo = 0;
    state.comboMult = 1;
    state.bonusScore = 0;
    state.hintText = null;
    state.hintAlpha = 0;
    state.lives = LIVES;
    state.lifeTier = 0;
    state.distancePx = 0;
    state.distanceM = 0;
    state.elapsed = 0;
    state.scrollX = 0;
    state.speed = SPEED.start;
    state.zoneIndex = 0;
    state.zoneTimer = 0;
    state.lifeTimer = 0;
    state.shake = 0;
    // The farmer starts a little behind and falls back as the run goes clean; a hit lets him close in.
    state.farmerGap = 0.3;
    // No obstacle spawns during the first ~1.5 s: the turkey gets a clean break from the gate.
    state.spawnCooldown = 420;
    state.lineTimer = 3;
    state.dustTimer = 0;
  }

  function freeOf(pool) {
    for (const item of pool) if (!item.active) return item;
    return null;
  }

  function spawnParticle(kind, x, y, vx, vy, life, size, color) {
    const p = freeOf(particles);
    if (p === null) return;
    p.active = true;
    p.kind = kind;
    p.x = x; p.y = y; p.vx = vx; p.vy = vy;
    p.life = life; p.maxLife = life; p.size = size; p.color = color;
    p.rot = random() * Math.PI * 2;
  }

  /** A floating score note ("+25", "CLOSE! +10", "COMBO x2!") that rises and fades. */
  function spawnPopup(text, x, y, color, size = 20) {
    const p = freeOf(popups);
    if (p === null) return;
    p.active = true;
    p.x = x; p.y = y;
    p.life = 0.9; p.maxLife = 0.9;
    p.text = text; p.color = color; p.size = size;
  }

  /** The corn multiplier a combo count earns: x2 from five straight pickups, up to x5 from twenty-four. */
  function comboMultFor(combo) {
    if (combo >= COMBO.fiveAt) return 5;
    if (combo >= COMBO.fourAt) return 4;
    if (combo >= COMBO.threeAt) return 3;
    if (combo >= COMBO.twoAt) return 2;
    return 1;
  }

  function dustBurst(count, spread) {
    for (let i = 0; i < count; i += 1) {
      spawnParticle(PARTICLE_DUST, PLAYER.x - 24 + random() * 20, FIELD.groundY - 2,
        -state.speed * 0.22 - random() * spread, -26 - random() * 54, 0.4 + random() * 0.25,
        3 + random() * 4, '#d9b98c');
    }
  }

  function featherBurst() {
    for (let i = 0; i < 13; i += 1) {
      const color = i % 3 === 0 ? PALETTE.turkeyBody : PALETTE.tail[i % PALETTE.tail.length];
      spawnParticle(PARTICLE_FEATHER, PLAYER.x + (random() - 0.5) * 40, player.feetY - 40 + (random() - 0.5) * 30,
        (random() - 0.5) * 320, -60 - random() * 190, 0.8 + random() * 0.6, 5 + random() * 5, color);
    }
  }

  function sparkBurst(x, y, golden) {
    for (let i = 0; i < (golden ? 10 : 6); i += 1) {
      const angle = (i / (golden ? 10 : 6)) * Math.PI * 2;
      spawnParticle(PARTICLE_SPARK, x, y, Math.cos(angle) * 90, Math.sin(angle) * 90,
        0.35, 2.5 + random() * 2, golden ? PALETTE.golden : PALETTE.corn);
    }
  }

  function spawnCorn(x, y, golden) {
    const cob = freeOf(corns);
    if (cob === null) return;
    cob.active = true;
    cob.golden = golden;
    cob.x = x;
    cob.y = y;
    cob.phase = random() * Math.PI * 2;
  }

  /** An arc of corn over a jumpable obstacle, its middle cob sometimes golden. */
  function cornArc(ob) {
    const count = 5;
    const span = ob.w + 180;
    const goldenMiddle = random() < CORN.goldenChance;
    for (let i = 0; i < count; i += 1) {
      const t = i / (count - 1);
      const x = ob.x + ob.w / 2 + (t - 0.5) * span;
      const y = FIELD.groundY - 62 - Math.sin(Math.PI * t) * 108;
      spawnCorn(x, y, goldenMiddle && i === 2);
    }
  }

  function cornLine(x, count, y) {
    for (let i = 0; i < count; i += 1) spawnCorn(x + i * 46, y, false);
  }

  function pickKind() {
    // In the warm-up only the two classic jumpables appear: no signs, no barrels, no surprises.
    if (state.elapsed < WARMUP_SECONDS) return random() < 0.5 ? KIND_FENCE : KIND_HAY;
    const roll = random();
    if (roll < 0.20) return KIND_FENCE;
    if (roll < 0.39) return KIND_HAY;
    if (roll < 0.54) return KIND_PITCHFORK;
    if (roll < 0.68) return KIND_BLOCK;
    if (roll < 0.85) return KIND_SIGN;
    return KIND_BARREL;
  }

  function spawnObstacle() {
    const ob = freeOf(obstacles);
    if (ob === null) return;
    let kind = pickKind();
    if (kind === KIND_BARREL) {
      let barrels = 0;
      for (const other of obstacles) if (other.active && other.kind === KIND_BARREL) barrels += 1;
      if (barrels >= 2) kind = KIND_FENCE;
    }
    const size = OBSTACLE_SIZE[kind];
    ob.active = true;
    ob.kind = kind;
    ob.x = FIELD.width + 70;
    ob.w = size.w;
    ob.h = size.h;
    ob.rot = 0;
    ob.age = 0;
    ob.passed = false;
    ob.minClear = Infinity;
    // The gap until the next obstacle: enough travel to land, recover and jump again, always.
    // The warm-up stretches every gap so the opening run breathes.
    const stretch = state.elapsed < WARMUP_SECONDS ? WARMUP_GAP_FACTOR : 1;
    if (kind === KIND_SIGN) {
      state.spawnCooldown = (state.speed * OBSTACLE.afterSignSeconds + OBSTACLE.afterSignPixels + random() * OBSTACLE.gapJitter) * stretch;
      if (random() < 0.55) cornLine(ob.x - 30, 4, FIELD.groundY - 26);
    } else {
      state.spawnCooldown = (state.speed * OBSTACLE.gapSeconds + OBSTACLE.gapPixels + size.w + random() * OBSTACLE.gapJitter) * stretch;
      if (kind !== KIND_BARREL && random() < 0.5) cornArc(ob);
    }
  }

  function playerBox() {
    const height = player.ducking ? PLAYER.duckHeight : PLAYER.standHeight;
    return { x: PLAYER.x - PLAYER.halfWidth, y: player.feetY - height, w: PLAYER.halfWidth * 2, h: height };
  }

  function obstacleBox(ob) {
    if (ob.kind === KIND_SIGN) return signBoard(ob);
    // Forgiving: the drawn edges are a few pixels wider than the bite.
    return { x: ob.x + 5, y: FIELD.groundY - ob.h + 6, w: ob.w - 10, h: ob.h - 6 };
  }

  function overlaps(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  function updateParticles(dt) {
    for (const p of particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) { p.active = false; continue; }
      if (p.kind === PARTICLE_FEATHER) {
        p.vy += 300 * dt;
        p.vx *= 1 - 1.6 * dt;
        p.rot += dt * 6;
      } else if (p.kind === PARTICLE_DUST) {
        p.vy -= 40 * dt;
        p.vx *= 1 - 1.2 * dt;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }

  /**
   * One fixed step. `controls` is { jumpPressed, duck } for this step. With `harmless` set (the
   * title screen's backdrop) the world scrolls and the turkey runs in place, but nothing spawns,
   * nothing collides and nothing scores.
   */
  function step(dt, controls, harmless) {
    let events = 0;
    state.time += dt;
    if (!harmless) state.elapsed += dt;
    state.speed = harmless ? SPEED.start : Math.min(SPEED.max, SPEED.start + SPEED.perSecond * state.elapsed);
    const move = state.speed * dt;
    state.scrollX += move;
    if (!harmless) state.distancePx += move;

    // Zones: a new palette and name every ZONE_SECONDS, cycling through the three.
    const zoneCount = Math.floor(state.elapsed / ZONE_SECONDS);
    const zone = zoneCount % ZONES.length;
    if (!harmless && zone !== state.zoneIndex) {
      state.zoneIndex = zone;
      state.zoneTimer = 2;
      events |= EVENT_ZONE;
    }
    if (state.zoneTimer > 0) state.zoneTimer = Math.max(0, state.zoneTimer - dt);
    if (state.lifeTimer > 0) state.lifeTimer = Math.max(0, state.lifeTimer - dt);
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 1.5);
    if (player.invulnerable > 0) player.invulnerable = Math.max(0, player.invulnerable - dt);
    if (player.flapTimer > 0) player.flapTimer = Math.max(0, player.flapTimer - dt);
    if (player.landTimer > 0) player.landTimer = Math.max(0, player.landTimer - dt);
    state.farmerGap = Math.min(1, state.farmerGap + dt * 0.03);

    // Jumping: a buffered press, a coyote window, and one double jump with a wing-flap.
    if (!harmless) {
      if (controls.jumpPressed) player.bufferTimer = PLAYER.jumpBuffer;
      if (player.bufferTimer > 0) {
        if (player.grounded || player.coyoteTimer > 0) {
          player.vy = -PLAYER.jumpVelocity;
          player.grounded = false;
          player.jumpsUsed = 1;
          player.bufferTimer = 0;
          player.coyoteTimer = 0;
          events |= EVENT_JUMP;
        } else if (player.jumpsUsed === 1) {
          player.vy = -PLAYER.doubleJumpVelocity;
          player.jumpsUsed = 2;
          player.flapTimer = 0.32;
          player.bufferTimer = 0;
          events |= EVENT_DOUBLE;
        }
      }
      if (player.bufferTimer > 0) player.bufferTimer = Math.max(0, player.bufferTimer - dt);
      if (player.grounded) player.coyoteTimer = PLAYER.coyote;
      else if (player.coyoteTimer > 0) player.coyoteTimer = Math.max(0, player.coyoteTimer - dt);

      const gravity = controls.duck && !player.grounded ? PLAYER.fastFallGravity : PLAYER.gravity;
      if (!player.grounded) {
        player.vy += gravity * dt;
        player.feetY += player.vy * dt;
        if (player.feetY >= FIELD.groundY) {
          player.feetY = FIELD.groundY;
          player.grounded = true;
          player.jumpsUsed = 0;
          if (player.vy > 420) {
            player.landTimer = 0.14;
            dustBurst(5, 60);
          }
          player.vy = 0;
        }
      }
      player.ducking = controls.duck && player.grounded;
    }

    // Running kicks up dust, on the title screen too.
    state.dustTimer -= dt;
    if (player.grounded && state.dustTimer <= 0) {
      dustBurst(1, 30);
      state.dustTimer = 0.09;
    }

    // Spawning, on a distance cooldown so the gaps scale with the speed.
    if (!harmless) {
      state.spawnCooldown -= move;
      if (state.spawnCooldown <= 0) spawnObstacle();
      state.lineTimer -= dt;
      if (state.lineTimer <= 0) {
        state.lineTimer = CORN.lineEveryMin + random() * (CORN.lineEveryMax - CORN.lineEveryMin);
        let clear = true;
        for (const ob of obstacles) {
          if (ob.active && ob.x > FIELD.width - 160 && ob.x < FIELD.width + 460) { clear = false; break; }
        }
        if (clear) cornLine(FIELD.width + 60, 5 + Math.floor(random() * 3), FIELD.groundY - 24);
      }
    }

    for (const ob of obstacles) {
      if (!ob.active) continue;
      ob.x -= move;
      ob.age += dt;
      if (ob.kind === KIND_BARREL) {
        ob.x -= OBSTACLE.barrelExtraSpeed * dt;
        ob.rot += (move + OBSTACLE.barrelExtraSpeed * dt) / 29;
      }
      if (ob.x + ob.w < -90) { ob.active = false; continue; }
      if (!harmless) {
        // Near miss: while a jumpable obstacle overlaps the turkey's column, remember the
        // smallest clearance over it; once it is fully past, a whisker earns the bonus.
        const pb = playerBox();
        const bb = obstacleBox(ob);
        if (ob.kind !== KIND_SIGN && pb.x < bb.x + bb.w && pb.x + pb.w > bb.x) {
          const clear = bb.y - (pb.y + pb.h);
          if (clear < ob.minClear) ob.minClear = clear;
        }
        if (!ob.passed && ob.x + ob.w < pb.x) {
          ob.passed = true;
          if (ob.minClear > 0 && ob.minClear <= NEAR_MISS_CLEARANCE) {
            state.bonusScore += NEAR_MISS_POINTS;
            spawnPopup(`CLOSE! +${NEAR_MISS_POINTS}`, PLAYER.x + 14, player.feetY - 118, PALETTE.accent, 21);
            events |= EVENT_NEARMISS;
          }
        }
      }
      if (harmless || player.invulnerable > 0) continue;
      if (overlaps(playerBox(), obstacleBox(ob))) {
        ob.active = false;
        state.lives -= 1;
        state.combo = 0;
        state.comboMult = 1;
        player.invulnerable = PLAYER.invulnerable;
        state.shake = 0.45;
        state.farmerGap = Math.max(0, state.farmerGap - 0.5);
        featherBurst();
        events |= EVENT_HIT;
        if (state.lives === 0) {
          state.farmerGap = 0;
          events |= EVENT_OVER;
        }
      }
    }

    for (const cob of corns) {
      if (!cob.active) continue;
      cob.x -= move;
      if (cob.x < -40) { cob.active = false; continue; }
      if (harmless) continue;
      const bobY = cob.y + Math.sin(state.time * 3 + cob.phase) * 4;
      if (boxHitsCircle(playerBox(), cob.x, bobY, CORN.radius + 9)) {
        cob.active = false;
        state.cornCount += 1;
        state.combo += 1;
        const multBefore = state.comboMult;
        state.comboMult = comboMultFor(state.combo);
        const gained = (cob.golden ? CORN.goldenPoints : CORN.points) * state.comboMult;
        state.cornScore += gained;
        spawnPopup(`+${gained}`, cob.x, bobY - 26, cob.golden ? PALETTE.golden : PALETTE.corn, cob.golden ? 24 : 19);
        if (state.comboMult > multBefore) {
          spawnPopup(`COMBO x${state.comboMult}!`, PLAYER.x + 10, player.feetY - 132, PALETTE.accent, 23);
          events |= EVENT_COMBO;
        }
        sparkBurst(cob.x, bobY, cob.golden);
        events |= cob.golden ? EVENT_GOLDEN : EVENT_CORN;
        // An extra life every LIFE_EVERY_CORN pickups, however the combo scored them.
        const tier = Math.floor(state.cornCount / LIFE_EVERY_CORN);
        if (tier > state.lifeTier) {
          state.lifeTier = tier;
          if (state.lives < LIVES) {
            state.lives += 1;
            state.lifeTimer = 2;
            events |= EVENT_LIFE;
          }
        }
      }
    }

    updateParticles(dt);
    for (const p of popups) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) { p.active = false; continue; }
      p.y -= 44 * dt;
    }
    state.distanceM = Math.floor(state.distancePx / PX_PER_METRE);
    state.score = Math.floor(state.distancePx / (PX_PER_METRE * 10)) * POINTS_PER_10_METRES + state.cornScore + state.bonusScore;
    return events;
  }

  reset();
  return { state, reset, step };
}

export { PARTICLE_DUST, PARTICLE_FEATHER, PARTICLE_SPARK };
