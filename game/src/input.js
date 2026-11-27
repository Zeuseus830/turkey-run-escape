// Keyboard and touch input. Held keys give the duck state; one-shot presses (jump, start or
// restart, pause, mute) are queued as bit flags and taken once by the loop, so a press between
// two frames is never lost and never counted twice. Touch: the right half of the screen jumps,
// the left half ducks for as long as it is held; any touch also confirms (start / restart).

export const ACTION_JUMP = 1;
export const ACTION_CONFIRM = 2;
export const ACTION_PAUSE = 4;
export const ACTION_MUTE = 8;

const JUMP = new Set(['Space', 'ArrowUp', 'KeyW']);
const CONFIRM = new Set(['Space', 'Enter']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const PAUSE = new Set(['KeyP', 'Escape']);
const MUTE = new Set(['KeyM']);

export function createInput(target) {
  let duck = false;
  let actions = 0;
  let touchDuckId = null;

  window.addEventListener('keydown', (event) => {
    if (DOWN.has(event.code)) duck = true;
    else if (JUMP.has(event.code) || CONFIRM.has(event.code)) {
      if (!event.repeat) {
        if (JUMP.has(event.code)) actions |= ACTION_JUMP;
        if (CONFIRM.has(event.code)) actions |= ACTION_CONFIRM;
      }
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (MUTE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_MUTE;
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (DOWN.has(event.code)) duck = false;
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    duck = false;
    touchDuckId = null;
  });

  target.addEventListener('pointerdown', (event) => {
    actions |= ACTION_CONFIRM;
    if (event.clientX < window.innerWidth / 2) {
      touchDuckId = event.pointerId;
    } else {
      actions |= ACTION_JUMP;
    }
  });
  const releaseTouch = (event) => {
    if (event.pointerId === touchDuckId) touchDuckId = null;
  };
  target.addEventListener('pointerup', releaseTouch);
  target.addEventListener('pointercancel', releaseTouch);

  return {
    /** True while a duck key or a left-half touch is held. */
    duckHeld() {
      return duck || touchDuckId !== null;
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
