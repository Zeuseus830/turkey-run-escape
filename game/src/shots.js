// The screenshot scenes behind ?shot=start|play|play2|end. Each one plays the real rules forward
// from a fresh world for a fixed number of steps, steered by an autopilot that looks at the
// nearest obstacle ahead and times a jump or a duck the way a player would, so the frame is what
// a real run looks like and the same seed always gives the same frame. The play scenes then run
// on until the exact moment they are named for (mid-jump over a fence; ducking under the sign).
import { FIELD, PLAYER, STEP } from './config.js';
import { EVENT_OVER, KIND_BARREL, KIND_FENCE, KIND_SIGN } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 5;
const PLAY_SECONDS = 22;
/** The second play scene is staged in the Cornfield, the zone from 25 to 50 seconds. */
const PLAY2_SECONDS = 30;
const SEARCH_SECONDS = 14;
const PLAY2_SEARCH_SECONDS = 19;
const END_LIMIT_SECONDS = 600;
/** How long before an obstacle reaches the turkey a careful pilot jumps: time to be well clear. */
const JUMP_TIME = 0.31;
/** The end scene's pilot jumps far too late and never ducks, so the farmer catches up. */
const CARELESS_JUMP_TIME = 0.055;
const NO_CONTROLS = { jumpPressed: false, duck: false };

/** The nearest obstacle still ahead of the turkey, or null. */
function nextObstacle(state) {
  const front = PLAYER.x + PLAYER.halfWidth;
  let best = null;
  for (const ob of state.obstacles) {
    if (!ob.active) continue;
    if (ob.x + ob.w < PLAYER.x - PLAYER.halfWidth) continue;
    if (best === null || ob.x < best.x) best = ob;
  }
  return best === null ? null : { ob: best, dist: best.x - front };
}

/**
 * One step of pilot decisions. A careful pilot ducks under signs and jumps everything else with
 * time to spare, double-jumping only if it is coming down on top of something; the careless one
 * jumps at the last instant and never ducks.
 */
function pilotControls(state, careless, memory) {
  const controls = { jumpPressed: false, duck: false };
  const player = state.player;
  const next = nextObstacle(state);
  if (next === null) return controls;
  const { ob, dist } = next;
  const closing = state.speed + (ob.kind === KIND_BARREL ? 135 : 0);
  if (ob.kind === KIND_SIGN) {
    if (!careless && dist < state.speed * 0.55 && ob.x + ob.w > PLAYER.x - PLAYER.halfWidth) controls.duck = true;
    return controls;
  }
  const jumpAt = closing * (careless ? CARELESS_JUMP_TIME : JUMP_TIME);
  let wantJump = false;
  if (player.grounded && dist <= jumpAt && dist > -12) wantJump = true;
  // Coming down onto the obstacle with the first jump spent: flap again.
  if (!careless && !player.grounded && player.jumpsUsed === 1 && player.vy > 140 && dist < closing * 0.3 && dist > -ob.w) wantJump = true;
  if (wantJump && !memory.jumpHeld) controls.jumpPressed = true;
  memory.jumpHeld = wantJump;
  return controls;
}

function runPilot(world, seconds, careless, memory) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    if (world.step(STEP, pilotControls(world.state, careless, memory), false) & EVENT_OVER) return true;
  }
  return world.state.lives === 0;
}

/** Keep playing until `done(state)` holds, at most `seconds` more; returns whether it held. */
function runUntil(world, careless, memory, seconds, done) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    if (done(world.state)) return true;
    if (world.step(STEP, pilotControls(world.state, careless, memory), false) & EVENT_OVER) return false;
  }
  return done(world.state);
}

function overFence(state) {
  if (state.player.grounded) return false;
  const height = FIELD.groundY - state.player.feetY;
  if (height < 70 || height > 210) return false;
  let corns = 0;
  for (const cob of state.corns) if (cob.active && cob.x > 0 && cob.x < 1280) corns += 1;
  if (corns < 2) return false;
  for (const ob of state.obstacles) {
    if (ob.active && ob.kind === KIND_FENCE && Math.abs(ob.x + ob.w / 2 - PLAYER.x) < 38) return true;
  }
  return false;
}

function underSign(state) {
  if (!state.player.ducking) return false;
  for (const ob of state.obstacles) {
    if (ob.active && ob.kind === KIND_SIGN && ob.x < PLAYER.x + 16 && ob.x + ob.w > PLAYER.x - 16) return true;
  }
  return false;
}

/**
 * Set `world` to the named scene (start, play, play2 or end; any other name is start) and return
 * the screen to draw over it and the best score to show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'play' && name !== 'play2' && name !== 'end') {
    for (let i = 0; i < Math.round(START_SECONDS / STEP); i += 1) world.step(STEP, NO_CONTROLS, true);
    return { screen: SCREEN_TITLE, best: 0 };
  }
  const memory = { jumpHeld: false };
  if (name === 'end') {
    runPilot(world, END_LIMIT_SECONDS, true, memory);
    const over = world.state.lives === 0;
    if (over) {
      // The still frame is the moment after the catch: turkey on the ground, farmer beside it,
      // the burst of feathers still in the air. Settle the body so the frame reads at a glance.
      const player = world.state.player;
      player.feetY = FIELD.groundY;
      player.vy = 0;
      player.grounded = true;
      player.ducking = false;
      player.invulnerable = 0;
      player.flapTimer = 0;
    }
    return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best: world.state.score };
  }
  if (name === 'play') {
    runPilot(world, PLAY_SECONDS, false, memory);
    runUntil(world, false, memory, SEARCH_SECONDS, overFence);
    return { screen: SCREEN_PLAY, best: world.state.score };
  }
  runPilot(world, PLAY2_SECONDS, false, memory);
  // Search the rest of the Cornfield for a duck under the sign; the Forest Edge will do if none comes.
  if (!runUntil(world, false, memory, PLAY2_SEARCH_SECONDS, underSign)) {
    runUntil(world, false, memory, SEARCH_SECONDS, underSign);
  }
  return { screen: SCREEN_PLAY, best: world.state.score };
}
