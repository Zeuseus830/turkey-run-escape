// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s steps
// (several in a slow frame, none in a fast one), and the renderer paints what is there. The game
// moves between four screens: title, play, paused and game over. World events drive the sound
// and the screen-reader announcements.
//
// ?seed=N fixes the run's pattern. ?shot=start|play|play2|end (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a screenshot.
import { BEST_KEY, LIVES, PLAYER, STEP, ZONES } from './config.js';
import { createRandom } from './random.js';
import {
  createWorld, EVENT_COMBO, EVENT_CORN, EVENT_DOUBLE, EVENT_GOLDEN, EVENT_HIT, EVENT_JUMP,
  EVENT_LIFE, EVENT_NEARMISS, EVENT_OVER, EVENT_ZONE, KIND_SIGN,
} from './world.js';
import { ACTION_CONFIRM, ACTION_JUMP, ACTION_MUTE, ACTION_PAUSE, createInput } from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';
import { createSound } from './sound.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;
const NO_CONTROLS = { jumpPressed: false, duck: false };

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const sound = createSound();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best, false);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let jumpQueued = false;

  // Screen readers (and anyone watching the page's text) hear the screen changes and each hit.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    accumulator = 0;
    jumpQueued = false;
    screen = SCREEN_PLAY;
    announce(`Playing. ${LIVES} lives. Run, turkey, run!`);
  }

  function endGame() {
    screen = SCREEN_OVER;
    if (world.state.score > best) {
      best = world.state.score;
      saveBest(best);
    }
    sound.over();
    announce(`Caught! Game over. Score ${world.state.score}. Corn ${world.state.cornCount}. Distance ${world.state.distanceM} metres. Best ${best}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions !== 0) sound.unlock();
    if (actions & ACTION_MUTE) {
      const muted = sound.setMuted(!sound.isMuted());
      announce(muted ? 'Muted.' : 'Sound on.');
    }
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame();
    else if (actions & ACTION_JUMP && screen === SCREEN_PLAY) jumpQueued = true;
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function react(events) {
    if (events & EVENT_JUMP) sound.jump();
    if (events & EVENT_DOUBLE) sound.doubleJump();
    if (events & EVENT_CORN) sound.corn();
    if (events & EVENT_GOLDEN) sound.golden();
    if (events & EVENT_NEARMISS) sound.corn();
    if (events & EVENT_COMBO) sound.life();
    if (events & EVENT_LIFE) {
      sound.life();
      announce(`Extra life! ${world.state.lives} lives.`);
    }
    if (events & EVENT_ZONE) {
      sound.zone();
      announce(ZONES[world.state.zoneIndex].name);
    }
    if (events & EVENT_HIT) {
      sound.hit();
      if (!(events & EVENT_OVER)) announce(world.state.lives === 1 ? 'Hit! 1 life left.' : `Hit! ${world.state.lives} lives left.`);
    }
  }

  // First-run teaching hints: shown once per session, before the first jumpable obstacle and
  // the first dinner sign, and retired as soon as the player does the thing they teach.
  const hints = { jumpDone: false, duckDone: false };

  function updateHints(events) {
    const state = world.state;
    state.hintText = null;
    state.hintAlpha = 0;
    if (screen !== SCREEN_PLAY) return;
    const front = PLAYER.x + PLAYER.halfWidth;
    let jumpDist = Infinity;
    let signDist = Infinity;
    for (const ob of state.obstacles) {
      if (!ob.active) continue;
      const dist = ob.x - front;
      if (ob.kind === KIND_SIGN) { if (dist < signDist) signDist = dist; }
      else if (dist < jumpDist) jumpDist = dist;
    }
    if (!hints.jumpDone) {
      if (events & EVENT_JUMP) { hints.jumpDone = true; return; }
      if (jumpDist > 120 && jumpDist < 720) {
        state.hintText = 'SPACE / TAP — JUMP!';
        state.hintAlpha = jumpDist < 240 ? Math.max(0.25, jumpDist / 240) : 0.95;
      }
    } else if (!hints.duckDone) {
      if (state.player.ducking && signDist < 340) { hints.duckDone = true; return; }
      if (signDist > 120 && signDist < 720) {
        state.hintText = '↓ — DUCK!';
        state.hintAlpha = signDist < 240 ? Math.max(0.25, signDist / 240) : 0.95;
      }
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, NO_CONTROLS, true);
      return;
    }
    const controls = { jumpPressed: jumpQueued, duck: input.duckHeld() };
    jumpQueued = false;
    const events = world.step(STEP, controls, false);
    react(events);
    updateHints(events);
    if (events & EVENT_OVER) endGame();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best, sound.isMuted());
  }

  // Leaving the tab pauses a running game rather than letting the farmer catch up unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });
  canvas.addEventListener('pointerdown', () => sound.unlock());

  announce('Turkey Run: The Great Escape. Press Space or tap to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
