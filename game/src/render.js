// Drawing only: the world's state and the current screen in, pixels out. The 1280x720 playfield
// is scaled to fit the window and centred, the margin filled with the backdrop colour. Everything
// is canvas vector shapes — the turkey with its fanned tail, the farmer behind it, fences, hay
// bales, pitchforks, the dinner sign, barrels and corn — over a parallax farm that changes palette
// with the zone. Text that holds a number is rebuilt only when the number changes.
import { FIELD, FONT, LIVES, PALETTE, PLAYER, ZONES } from './config.js';
import {
  KIND_BARREL, KIND_BLOCK, KIND_FENCE, KIND_HAY, KIND_PITCHFORK, KIND_SIGN,
  PARTICLE_DUST, PARTICLE_FEATHER, signBoard,
} from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

function cachedLabel(prefix) {
  let value = -1;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

/** A deterministic 0..1 hash of an integer, so scenery varies without a random stream. */
function hash(index) {
  const s = Math.sin(index * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const scoreLabel = cachedLabel('SCORE ');
  const finalLabel = cachedLabel('Final score  ');
  const bestLabel = cachedLabel('Best  ');
  const cornLabel = cachedLabel('🌽 × ');
  const distLabel = cachedLabel('');
  const skyGradients = new Map();

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align, weight = '') {
    const key = `${weight}${size}`;
    if (!fonts.has(key)) fonts.set(key, `${weight} ${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
  }

  function roundRect(x, y, w, h, r) {
    context.beginPath();
    context.moveTo(x + r, y);
    context.lineTo(x + w - r, y);
    context.arcTo(x + w, y, x + w, y + r, r);
    context.lineTo(x + w, y + h - r);
    context.arcTo(x + w, y + h, x + w - r, y + h, r);
    context.lineTo(x + r, y + h);
    context.arcTo(x, y + h, x, y + h - r, r);
    context.lineTo(x, y + r);
    context.arcTo(x, y, x + r, y, r);
    context.closePath();
  }

  function skyGradient(zone) {
    if (!skyGradients.has(zone.name)) {
      const g = context.createLinearGradient(0, 0, 0, FIELD.groundY);
      g.addColorStop(0, zone.skyTop);
      g.addColorStop(0.55, zone.skyMid);
      g.addColorStop(1, zone.skyLow);
      skyGradients.set(zone.name, g);
    }
    return skyGradients.get(zone.name);
  }

  /** A rolling hill ridge: a filled sine skyline at a parallax offset. */
  function ridge(baseY, amp, wavelength, offset, color) {
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(-4, FIELD.groundY);
    for (let x = -4; x <= FIELD.width + 40; x += 36) {
      const y = baseY - Math.sin((x + offset) / wavelength) * amp - Math.sin((x + offset) / (wavelength * 0.37)) * amp * 0.3;
      context.lineTo(x, y);
    }
    context.lineTo(FIELD.width + 4, FIELD.groundY);
    context.closePath();
    context.fill();
  }

  /** Zone scenery silhouettes on the far ridge: a barn, cornstalks' tops, pine trees. */
  function farScenery(state, zone) {
    const offset = state.scrollX * 0.18;
    if (state.zoneIndex === 0) {
      // A red barn every 1500 px of far travel, sitting on the ridge line.
      const spacing = 1500;
      const first = -((offset % spacing) + spacing) % spacing;
      context.fillStyle = zone.hillFar;
      for (let x = first; x < FIELD.width + 200; x += spacing) {
        const y = 488;
        context.fillRect(x, y - 74, 120, 74);
        context.beginPath();
        context.moveTo(x - 10, y - 74);
        context.lineTo(x + 60, y - 118);
        context.lineTo(x + 130, y - 74);
        context.closePath();
        context.fill();
        context.fillRect(x + 46, y - 44, 28, 44);
      }
    } else if (state.zoneIndex === 2) {
      const spacing = 210;
      const first = -((offset % spacing) + spacing) % spacing;
      context.fillStyle = zone.hillFar;
      for (let x = first; x < FIELD.width + 90; x += spacing) {
        const h = 90 + hash(Math.round((x + offset) / spacing)) * 50;
        const y = 500;
        context.beginPath();
        context.moveTo(x, y);
        context.lineTo(x + 30, y - h);
        context.lineTo(x + 60, y);
        context.closePath();
        context.fill();
        context.fillRect(x + 26, y - 8, 8, 12);
      }
    }
  }

  /** Mid-ground, half parallax: fence posts, standing corn, or pines, by zone. */
  function midScenery(state, zone) {
    const offset = state.scrollX * 0.5;
    const gy = FIELD.groundY;
    if (state.zoneIndex === 0) {
      const spacing = 118;
      const first = -((offset % spacing) + spacing) % spacing;
      context.fillStyle = zone.hillNear;
      for (let x = first; x < FIELD.width + spacing; x += spacing) {
        context.fillRect(x, gy - 44, 7, 44);
        context.fillRect(x - 52, gy - 36, 112, 5);
        context.fillRect(x - 52, gy - 18, 112, 5);
      }
    } else if (state.zoneIndex === 1) {
      const spacing = 74;
      const first = -((offset % spacing) + spacing) % spacing;
      for (let x = first; x < FIELD.width + spacing; x += spacing) {
        const i = Math.round((x + offset) / spacing);
        const h = 120 + hash(i) * 60;
        context.strokeStyle = '#7a8c3f';
        context.lineWidth = 5;
        context.beginPath();
        context.moveTo(x, gy);
        context.quadraticCurveTo(x + 4, gy - h * 0.6, x + (hash(i + 9) - 0.5) * 14, gy - h);
        context.stroke();
        context.fillStyle = PALETTE.corn;
        context.beginPath();
        context.ellipse(x + 7, gy - h * 0.62, 6, 13, 0.4, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = '#5d7a3a';
        context.beginPath();
        context.ellipse(x - 8, gy - h * 0.4, 13, 5, -0.6, 0, Math.PI * 2);
        context.ellipse(x + 9, gy - h * 0.3, 12, 5, 0.6, 0, Math.PI * 2);
        context.fill();
      }
      context.lineWidth = 1;
    } else {
      const spacing = 160;
      const first = -((offset % spacing) + spacing) % spacing;
      context.fillStyle = zone.hillNear;
      for (let x = first; x < FIELD.width + spacing; x += spacing) {
        const i = Math.round((x + offset) / spacing);
        const h = 130 + hash(i) * 70;
        for (let tier = 0; tier < 3; tier += 1) {
          const w = 64 - tier * 16;
          const y = gy - h + tier * (h / 3.4);
          context.beginPath();
          context.moveTo(x - w / 2, y + h / 3.2);
          context.lineTo(x, y);
          context.lineTo(x + w / 2, y + h / 3.2);
          context.closePath();
          context.fill();
        }
        context.fillRect(x - 4, gy - 12, 8, 12);
      }
    }
  }

  function drawGround(state, zone) {
    const gy = FIELD.groundY;
    context.fillStyle = zone.ground;
    context.fillRect(0, gy, FIELD.width, FIELD.height - gy);
    context.fillStyle = zone.tuft;
    context.fillRect(0, gy, FIELD.width, 7);
    // Texture dashes and grass tufts scrolling at full speed.
    context.fillStyle = zone.groundDark;
    const dashSpacing = 46;
    const dashFirst = -((state.scrollX % dashSpacing) + dashSpacing) % dashSpacing;
    for (let x = dashFirst; x < FIELD.width + dashSpacing; x += dashSpacing) {
      context.fillRect(x, gy + 26 + hash(Math.round((x + state.scrollX) / dashSpacing)) * 40, 20, 4);
    }
    context.strokeStyle = zone.tuft;
    context.lineWidth = 2;
    const tuftSpacing = 132;
    const tuftFirst = -((state.scrollX % tuftSpacing) + tuftSpacing) % tuftSpacing;
    for (let x = tuftFirst; x < FIELD.width + tuftSpacing; x += tuftSpacing) {
      const i = Math.round((x + state.scrollX) / tuftSpacing);
      if (hash(i + 40) < 0.45) continue;
      context.beginPath();
      context.moveTo(x, gy + 2);
      context.lineTo(x - 4, gy - 8);
      context.moveTo(x + 4, gy + 2);
      context.lineTo(x + 5, gy - 10);
      context.moveTo(x + 8, gy + 2);
      context.lineTo(x + 12, gy - 7);
      context.stroke();
    }
    context.lineWidth = 1;
  }

  /** The turkey, facing right, origin at its feet centre. Legs cycle with the scroll. */
  function drawTurkey(state, screen) {
    const player = state.player;
    const ducking = player.ducking;
    const phase = state.scrollX * 0.055;
    let scaleY = 1;
    if (player.landTimer > 0) scaleY = 0.8 + 0.2 * (1 - player.landTimer / 0.14);
    else if (!player.grounded) scaleY = player.vy < 0 ? 1.07 : 0.95;

    context.save();
    context.translate(PLAYER.x, player.feetY);
    context.scale(1, scaleY);

    // Legs: a running cycle on the ground, tucked trailing in the air, bent low ducking.
    context.strokeStyle = '#d97c2b';
    context.lineWidth = 4;
    context.lineCap = 'round';
    const hipY = ducking ? -16 : -24;
    if (!player.grounded) {
      leg(-4, hipY, -20, -12);
      leg(6, hipY, -12, -5);
    } else if (ducking) {
      leg(-6, hipY, -12, 0);
      leg(8, hipY, 14, 0);
    } else {
      const s1 = Math.sin(phase);
      const s2 = Math.sin(phase + Math.PI);
      leg(-5, hipY, s1 * 17, -Math.max(0, s2) * 8);
      leg(7, hipY, s2 * 17, -Math.max(0, s1) * 8);
    }
    function leg(hx, hy, fx, fy) {
      context.beginPath();
      context.moveTo(hx, hy);
      context.lineTo((hx + fx) / 2 + 2, (hy + fy) / 2);
      context.lineTo(fx, fy);
      context.stroke();
      context.beginPath();
      context.moveTo(fx, fy);
      context.lineTo(fx + 7, fy);
      context.stroke();
    }

    // Tail fan: five autumn feathers spread behind the body, tipped up while ducking.
    const fanX = ducking ? -22 : -25;
    const fanY = ducking ? -31 : -42;
    const fanTilt = ducking ? -0.3 : 0;
    for (let i = 0; i < 5; i += 1) {
      const angle = -Math.PI / 2 + (i - 2) * 0.42 + fanTilt;
      context.save();
      context.translate(fanX, fanY);
      context.rotate(angle);
      context.fillStyle = PALETTE.tail[i];
      context.beginPath();
      context.ellipse(0, -25, 9.5, 27, 0, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = 'rgba(255, 230, 180, 0.55)';
      context.beginPath();
      context.ellipse(0, -42, 6, 10, 0, 0, Math.PI * 2);
      context.fill();
      context.restore();
    }

    // Body, with a darker shade underneath.
    const bodyY = ducking ? -27 : -40;
    context.fillStyle = PALETTE.turkeyBodyDark;
    context.beginPath();
    context.ellipse(1, bodyY + 4, 37, 27, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = PALETTE.turkeyBody;
    context.beginPath();
    context.ellipse(0, bodyY, 36, 26, 0, 0, Math.PI * 2);
    context.fill();

    // Wing: folded on the body's side; flaps hard on a double jump.
    const flap = player.flapTimer > 0 ? Math.sin(state.time * 42) * 0.65 - 0.3 : 0;
    context.save();
    context.translate(-3, bodyY + 1);
    context.rotate(-0.25 + flap);
    context.fillStyle = PALETTE.turkeyBodyDark;
    context.beginPath();
    context.ellipse(0, 0, 21, 13, 0, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = 'rgba(0,0,0,0.18)';
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(-14, 2);
    context.quadraticCurveTo(0, 8, 14, 1);
    context.stroke();
    context.restore();

    // Head on its neck, out front: pale blue-grey, orange beak, red wattle and snood.
    const headX = ducking ? 40 : 33;
    const headY = ducking ? -42 : -68;
    context.strokeStyle = PALETTE.turkeyHead;
    context.lineWidth = 10;
    context.beginPath();
    context.moveTo(20, bodyY - 8);
    context.lineTo(headX - 2, headY + 6);
    context.stroke();
    context.fillStyle = PALETTE.turkeyHead;
    context.beginPath();
    context.arc(headX, headY, 11.5, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = PALETTE.beak;
    context.beginPath();
    context.moveTo(headX + 8, headY - 4);
    context.lineTo(headX + 24, headY + 1);
    context.lineTo(headX + 8, headY + 5);
    context.closePath();
    context.fill();
    context.fillStyle = PALETTE.wattle;
    context.beginPath();
    context.ellipse(headX + 7, headY + 10, 4, 8, 0.2, 0, Math.PI * 2);
    context.fill();
    context.beginPath();
    context.ellipse(headX + 11, headY - 6, 3, 5, 0.7, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#1c1712';
    context.beginPath();
    context.arc(headX + 3, headY - 3, 2.6, 0, Math.PI * 2);
    context.fill();

    context.restore();
    context.lineWidth = 1;
  }

  /** The farmer, chasing from the left; the closer state.farmerGap is to 0, the closer he is. */
  function drawFarmer(state, screen) {
    const gap = screen === SCREEN_OVER ? 0 : state.farmerGap;
    const x = PLAYER.x - 118 - gap * 560;
    if (x < -170) return;
    const gy = FIELD.groundY;
    const caught = screen === SCREEN_OVER;
    const phase = state.scrollX * 0.06 + 2;
    context.save();
    context.translate(x, gy);
    // Legs in overalls, pumping as he runs (still, arms up, once he has caught up).
    context.strokeStyle = PALETTE.farmerPants;
    context.lineWidth = 8;
    context.lineCap = 'round';
    if (caught) {
      leg(-2, -38, -10, 0);
      leg(4, -38, 14, 0);
    } else {
      const s1 = Math.sin(phase);
      const s2 = Math.sin(phase + Math.PI);
      leg(-2, -38, s1 * 20, -Math.max(0, s2) * 9);
      leg(4, -38, s2 * 20, -Math.max(0, s1) * 9);
    }
    function leg(hx, hy, fx, fy) {
      context.beginPath();
      context.moveTo(hx, hy);
      context.lineTo(fx, fy);
      context.stroke();
    }
    // Torso in a red shirt, belt and overall straps.
    context.fillStyle = PALETTE.farmerShirt;
    roundRect(-17, -84, 36, 48, 7);
    context.fill();
    context.fillStyle = PALETTE.farmerPants;
    context.fillRect(-17, -48, 36, 12);
    context.fillRect(-4, -84, 7, 38);
    context.fillRect(11, -84, 7, 38);
    // Back arm pumping; front arm raised with the carving knife.
    context.strokeStyle = PALETTE.farmerShirt;
    context.lineWidth = 7;
    context.beginPath();
    if (caught) { context.moveTo(-12, -76); context.lineTo(-24, -104); }
    else { context.moveTo(-12, -76); context.lineTo(-24, -58 + Math.sin(phase) * 7); }
    context.stroke();
    context.beginPath();
    context.moveTo(16, -78);
    context.lineTo(30, caught ? -108 : -100);
    context.stroke();
    context.strokeStyle = PALETTE.farmerSkin;
    context.lineWidth = 6;
    context.beginPath();
    context.moveTo(30, caught ? -108 : -100);
    context.lineTo(34, caught ? -112 : -104);
    context.stroke();
    // The knife: a silver blade over a brown handle, held high.
    context.save();
    context.translate(35, caught ? -113 : -105);
    context.rotate(0.5);
    context.fillStyle = PALETTE.woodDark;
    context.fillRect(-2.5, -12, 5, 12);
    context.fillStyle = '#c9ced6';
    context.beginPath();
    context.moveTo(-4, -12);
    context.lineTo(4, -12);
    context.lineTo(1, -30);
    context.closePath();
    context.fill();
    context.restore();
    // Head with a straw hat.
    context.fillStyle = PALETTE.farmerSkin;
    context.beginPath();
    context.arc(2, -96, 11, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = PALETTE.farmerHat;
    context.beginPath();
    context.ellipse(2, -103, 19, 5, 0, 0, Math.PI * 2);
    context.fill();
    context.beginPath();
    context.ellipse(2, -108, 10, 7, 0, Math.PI, 0);
    context.fill();
    context.restore();
    context.lineWidth = 1;
  }

  function woodBox(x, y, w, h) {
    context.fillStyle = PALETTE.wood;
    context.fillRect(x, y, w, h);
    context.strokeStyle = PALETTE.woodDark;
    context.lineWidth = 2;
    context.strokeRect(x + 1, y + 1, w - 2, h - 2);
    context.lineWidth = 1;
  }

  function drawObstacle(state, ob) {
    const gy = FIELD.groundY;
    if (ob.kind === KIND_FENCE) {
      const top = gy - ob.h;
      woodBox(ob.x, top + 12, ob.w, 9);
      woodBox(ob.x, top + 44, ob.w, 9);
      woodBox(ob.x + 2, top, 9, ob.h);
      woodBox(ob.x + ob.w - 11, top, 9, ob.h);
      context.fillStyle = PALETTE.woodDark;
      context.fillRect(ob.x + 5, top + 15, 3, 3);
      context.fillRect(ob.x + ob.w - 8, top + 47, 3, 3);
    } else if (ob.kind === KIND_HAY) {
      const cx = ob.x + ob.w / 2;
      const cy = gy - ob.h / 2;
      context.fillStyle = PALETTE.hay;
      context.beginPath();
      context.arc(cx, cy, ob.h / 2, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = PALETTE.hayDark;
      context.lineWidth = 3;
      for (const r of [ob.h * 0.36, ob.h * 0.22, ob.h * 0.09]) {
        context.beginPath();
        context.arc(cx, cy, r, 0, Math.PI * 2);
        context.stroke();
      }
      context.lineWidth = 4;
      context.beginPath();
      context.moveTo(ob.x + 8, gy - ob.h + 4);
      context.lineTo(ob.x + 8, gy - 4);
      context.moveTo(ob.x + ob.w - 8, gy - ob.h + 4);
      context.lineTo(ob.x + ob.w - 8, gy - 4);
      context.stroke();
      context.lineWidth = 1;
    } else if (ob.kind === KIND_PITCHFORK) {
      const cx = ob.x + ob.w / 2;
      const top = gy - ob.h;
      context.strokeStyle = PALETTE.woodDark;
      context.lineWidth = 7;
      context.lineCap = 'round';
      context.beginPath();
      context.moveTo(cx - 7, top + 14);
      context.lineTo(cx + 7, gy - 2);
      context.stroke();
      context.strokeStyle = '#8d939e';
      context.lineWidth = 3.5;
      for (const dx of [-8, 0, 8]) {
        context.beginPath();
        context.moveTo(cx - 7 + dx * 0.4, top + 16);
        context.lineTo(cx - 9 + dx, top - 4);
        context.stroke();
      }
      context.beginPath();
      context.moveTo(cx - 13, top + 15);
      context.lineTo(cx - 1, top + 15);
      context.stroke();
      context.lineWidth = 1;
    } else if (ob.kind === KIND_BLOCK) {
      const top = gy - ob.h;
      woodBox(ob.x, top + 8, ob.w, ob.h - 8);
      context.fillStyle = '#cfa96e';
      context.beginPath();
      context.ellipse(ob.x + ob.w / 2, top + 8, ob.w / 2, 9, 0, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = PALETTE.woodDark;
      context.lineWidth = 2;
      context.beginPath();
      context.ellipse(ob.x + ob.w / 2, top + 8, ob.w * 0.28, 5, 0, 0, Math.PI * 2);
      context.stroke();
      // The carving knife, stuck in the block, blade up with a glint.
      context.save();
      context.translate(ob.x + ob.w / 2 + 6, top + 6);
      context.rotate(0.28);
      context.fillStyle = '#7a4a26';
      context.fillRect(-3, -16, 6, 14);
      context.fillStyle = '#dfe4ec';
      context.beginPath();
      context.moveTo(-5, -16);
      context.lineTo(5, -16);
      context.lineTo(2, -44);
      context.closePath();
      context.fill();
      context.strokeStyle = 'rgba(255,255,255,0.85)';
      context.lineWidth = 1.5;
      context.beginPath();
      context.moveTo(0, -40);
      context.lineTo(1, -22);
      context.stroke();
      context.restore();
      context.lineWidth = 1;
    } else if (ob.kind === KIND_SIGN) {
      const board = signBoard(ob);
      context.fillStyle = PALETTE.woodDark;
      context.fillRect(ob.x + 14, board.y + board.h, 9, gy - board.y - board.h);
      context.fillRect(ob.x + ob.w - 23, board.y + board.h, 9, gy - board.y - board.h);
      woodBox(board.x, board.y, board.w, board.h);
      // A soft pulsing outline, so the one obstacle you must not jump reads at a glance.
      context.strokeStyle = `rgba(255, 197, 61, ${0.28 + 0.22 * Math.sin(state.time * 5)})`;
      context.lineWidth = 3;
      context.strokeRect(board.x - 2, board.y - 2, board.w + 4, board.h + 4);
      context.lineWidth = 1;
      context.fillStyle = '#fff6e8';
      context.textBaseline = 'middle';
      text('TURKEY DINNER', board.x + 10, board.y + board.h / 2 + 1, 15.5, '#fff6e8', 'left', 'bold');
      // A painted arrow pointing the way the farmer wants the turkey to go: the kitchen.
      const ax = board.x + board.w - 30;
      const ay = board.y + board.h / 2;
      context.fillStyle = PALETTE.wattle;
      context.fillRect(ax - 12, ay - 3.5, 18, 7);
      context.beginPath();
      context.moveTo(ax + 6, ay - 9);
      context.lineTo(ax + 20, ay);
      context.lineTo(ax + 6, ay + 9);
      context.closePath();
      context.fill();
      context.textBaseline = 'alphabetic';
    } else if (ob.kind === KIND_BARREL) {
      const cx = ob.x + ob.w / 2;
      const cy = gy - 29;
      context.save();
      context.beginPath();
      context.arc(cx, cy, 29, 0, Math.PI * 2);
      context.clip();
      context.fillStyle = PALETTE.wood;
      context.fillRect(cx - 29, cy - 29, 58, 58);
      context.strokeStyle = PALETTE.woodDark;
      context.lineWidth = 3;
      for (let k = 0; k < 3; k += 1) {
        const a = ob.rot + (k * Math.PI) / 3;
        context.beginPath();
        context.moveTo(cx - Math.cos(a) * 30, cy - Math.sin(a) * 30);
        context.lineTo(cx + Math.cos(a) * 30, cy + Math.sin(a) * 30);
        context.stroke();
      }
      context.fillStyle = 'rgba(255,235,200,0.25)';
      context.fillRect(cx - 29, cy - 29, 58, 14);
      context.restore();
      context.strokeStyle = '#5b6068';
      context.lineWidth = 4;
      for (const dx of [-17, 17]) {
        context.beginPath();
        context.arc(cx, cy, 29, Math.PI * 0.5 + dx * 0.012 - 0.5, Math.PI * 0.5 + dx * 0.012 + 0.5);
        context.stroke();
      }
      context.beginPath();
      context.arc(cx, cy, 29, 0, Math.PI * 2);
      context.strokeStyle = PALETTE.woodDark;
      context.lineWidth = 2;
      context.stroke();
      context.lineWidth = 1;
    }
  }

  function drawCorn(state, cob) {
    const y = cob.y + Math.sin(state.time * 3 + cob.phase) * 4;
    context.save();
    context.translate(cob.x, y);
    context.rotate(Math.sin(state.time * 2 + cob.phase) * 0.18 + 0.35);
    if (cob.golden) {
      context.fillStyle = 'rgba(255, 224, 102, 0.3)';
      context.beginPath();
      context.arc(0, 0, 24, 0, Math.PI * 2);
      context.fill();
    }
    context.fillStyle = cob.golden ? PALETTE.golden : PALETTE.corn;
    context.beginPath();
    context.ellipse(0, 0, 10, 16, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = cob.golden ? '#e0aa3e' : PALETTE.cornDark;
    for (let row = -2; row <= 2; row += 1) {
      for (let col = -1; col <= 1; col += 1) {
        context.beginPath();
        context.arc(col * 5.5, row * 6, 1.7, 0, Math.PI * 2);
        context.fill();
      }
    }
    context.fillStyle = PALETTE.husk;
    context.beginPath();
    context.moveTo(-9, 8);
    context.lineTo(-14, 20);
    context.lineTo(-2, 13);
    context.closePath();
    context.fill();
    context.beginPath();
    context.moveTo(9, 8);
    context.lineTo(14, 20);
    context.lineTo(2, 13);
    context.closePath();
    context.fill();
    if (cob.golden) {
      context.strokeStyle = '#fff3b0';
      context.lineWidth = 2;
      const s = 6 + Math.sin(state.time * 6 + cob.phase) * 2;
      context.beginPath();
      context.moveTo(-s - 12, -14);
      context.lineTo(-12, -14);
      context.moveTo(-12 - s / 2, -14 - s / 2);
      context.lineTo(-12 - s / 2, -14 + s / 2);
      context.stroke();
    }
    context.restore();
    context.lineWidth = 1;
  }

  function drawParticles(state) {
    for (const p of state.particles) {
      if (!p.active) continue;
      const fade = Math.max(0, p.life / p.maxLife);
      if (p.kind === PARTICLE_DUST) {
        context.fillStyle = `rgba(217, 185, 140, ${0.32 * fade})`;
        context.beginPath();
        context.arc(p.x, p.y, p.size * (1.6 - fade * 0.6), 0, Math.PI * 2);
        context.fill();
      } else if (p.kind === PARTICLE_FEATHER) {
        context.save();
        context.translate(p.x, p.y);
        context.rotate(p.rot);
        context.fillStyle = p.color;
        context.globalAlpha = fade;
        context.beginPath();
        context.ellipse(0, 0, p.size, p.size * 0.45, 0, 0, Math.PI * 2);
        context.fill();
        context.restore();
        context.globalAlpha = 1;
      } else {
        context.fillStyle = p.color;
        context.globalAlpha = fade;
        context.beginPath();
        context.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        context.fill();
        context.globalAlpha = 1;
      }
    }
  }

  function drawField(state, screen) {
    const zone = ZONES[state.zoneIndex];
    context.fillStyle = skyGradient(zone);
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    // Sun with a soft halo.
    context.fillStyle = zone.sun;
    context.globalAlpha = 0.25;
    context.beginPath();
    context.arc(zone.sunX, zone.sunY, zone.sunR * 1.7, 0, Math.PI * 2);
    context.fill();
    context.globalAlpha = 1;
    context.beginPath();
    context.arc(zone.sunX, zone.sunY, zone.sunR, 0, Math.PI * 2);
    context.fill();

    ridge(496, 24, 340, state.scrollX * 0.12, zone.hillFar);
    farScenery(state, zone);
    midScenery(state, zone);
    drawGround(state, zone);

    // A rolling barrel is the fastest thing on the field: while one is still entering, a
    // flashing marker at the right edge warns that it is coming.
    for (const ob of state.obstacles) {
      if (!ob.active || ob.kind !== KIND_BARREL) continue;
      if (ob.x <= FIELD.width - ob.w - 6 && ob.age >= 0.55) continue;
      const wx = FIELD.width - 26;
      const wy = FIELD.groundY - 96;
      context.globalAlpha = 0.5 + 0.4 * Math.sin(state.time * 14);
      context.fillStyle = PALETTE.wattle;
      context.beginPath();
      context.moveTo(wx, wy - 17);
      context.lineTo(wx + 15, wy + 11);
      context.lineTo(wx - 15, wy + 11);
      context.closePath();
      context.fill();
      context.globalAlpha = 1;
      text('!', wx, wy + 8, 19, '#fff6e8', 'center', 'bold');
    }

    for (const ob of state.obstacles) if (ob.active) drawObstacle(state, ob);
    for (const cob of state.corns) if (cob.active) drawCorn(state, cob);
    if (screen !== SCREEN_TITLE) drawFarmer(state, screen);
    // Blink while invulnerable after a hit: hidden on every other tenth of a second.
    const player = state.player;
    if (player.invulnerable === 0 || Math.floor(player.invulnerable * 10) % 2 === 1) drawTurkey(state, screen);
    drawParticles(state);
    drawPopups(state);
  }

  /** Floating score notes from the world ("+25", "CLOSE! +10", "COMBO x2!"), rising and fading. */
  function drawPopups(state) {
    context.textBaseline = 'middle';
    for (const p of state.popups) {
      if (!p.active) continue;
      const fade = Math.max(0, p.life / p.maxLife);
      context.globalAlpha = Math.min(1, fade * 1.6);
      text(p.text, p.x + 2, p.y + 2, p.size, 'rgba(43, 26, 16, 0.8)', 'center', 'bold');
      text(p.text, p.x, p.y, p.size, p.color, 'center', 'bold');
    }
    context.globalAlpha = 1;
    context.textBaseline = 'alphabetic';
  }

  function drawHud(state, muted) {
    context.fillStyle = PALETTE.panel;
    roundRect(16, 14, 252, 96, 12);
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    roundRect(16, 14, 252, 96, 12);
    context.stroke();
    context.lineWidth = 1;
    context.textBaseline = 'top';
    text(scoreLabel(state.score), 32, 24, 27, PALETTE.text, 'left', 'bold');
    text(`${cornLabel(state.cornCount)}    ${distLabel(state.distanceM)} m`, 32, 58, 21, PALETTE.accent, 'left');
    text(ZONES[state.zoneIndex].name, 32, 84, 15, PALETTE.muted, 'left');
    if (state.comboMult > 1) text(`COMBO ×${state.comboMult}`, 254, 84, 16, PALETTE.accent, 'right', 'bold');
    // Lives as little turkey heads, top right.
    for (let i = 0; i < LIVES; i += 1) {
      const cx = FIELD.width - 36 - i * 46;
      const cy = 38;
      context.globalAlpha = i < state.lives ? 1 : 0.22;
      context.fillStyle = PALETTE.tail[i % PALETTE.tail.length];
      context.beginPath();
      context.arc(cx - 6, cy, 13, Math.PI * 0.7, Math.PI * 1.9);
      context.fill();
      context.fillStyle = PALETTE.turkeyBody;
      context.beginPath();
      context.arc(cx, cy, 11, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = PALETTE.turkeyHead;
      context.beginPath();
      context.arc(cx + 9, cy - 7, 6, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = PALETTE.beak;
      context.beginPath();
      context.moveTo(cx + 13, cy - 8);
      context.lineTo(cx + 20, cy - 5);
      context.lineTo(cx + 13, cy - 3);
      context.closePath();
      context.fill();
      context.globalAlpha = 1;
    }
    if (muted) text('🔇 muted (M)', FIELD.width - 20, FIELD.height - 30, 16, PALETTE.muted, 'right');
  }

  function drawBanner(state) {
    context.textBaseline = 'alphabetic';
    if (state.lifeTimer > 0) {
      context.globalAlpha = Math.min(1, state.lifeTimer);
      text('+1 LIFE!', FIELD.width / 2, 150, 44, PALETTE.accent, 'center', 'bold');
      context.globalAlpha = 1;
    } else if (state.zoneTimer > 0) {
      context.globalAlpha = Math.min(1, state.zoneTimer * 1.2);
      text(ZONES[state.zoneIndex].name, FIELD.width / 2, 150, 40, PALETTE.text, 'center', 'bold');
      context.globalAlpha = 1;
    }
  }

  function drawPanel(x, y, w, h) {
    context.fillStyle = PALETTE.panel;
    roundRect(x, y, w, h, 18);
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 3;
    roundRect(x, y, w, h, 18);
    context.stroke();
    context.lineWidth = 1;
  }

  const TITLE_CONTROLS = [
    'SPACE / ↑ / W or tap right — jump (press again mid-air: double jump)',
    '↓ / S or hold left side — duck · fast-fall in the air',
    'P — pause      M — mute',
  ];

  function drawTitle(state, best) {
    context.textBaseline = 'alphabetic';
    context.fillStyle = 'rgba(43, 26, 16, 0.35)';
    context.fillRect(0, 56, FIELD.width, 168);
    text('TURKEY RUN', FIELD.width / 2, 148, 86, PALETTE.text, 'center', 'bold');
    text('— The Great Escape —', FIELD.width / 2, 196, 34, PALETTE.accent, 'center', 'bold');
    if (best > 0) text(bestLabel(best), FIELD.width / 2, 262, 22, PALETTE.text, 'center');
    drawPanel(300, 452, 680, 158);
    for (let i = 0; i < TITLE_CONTROLS.length; i += 1) {
      text(TITLE_CONTROLS[i], FIELD.width / 2, 496 + i * 32, 19, PALETTE.muted, 'center');
    }
    const pulse = 0.65 + 0.35 * Math.sin(state.time * 4);
    context.globalAlpha = pulse;
    text('Press Space or tap to start', FIELD.width / 2, 592, 24, PALETTE.accent, 'center', 'bold');
    context.globalAlpha = 1;
  }

  function drawOver(state, best) {
    drawPanel(330, 168, 620, 356);
    context.textBaseline = 'alphabetic';
    text('CAUGHT!', FIELD.width / 2, 248, 56, PALETTE.wattle, 'center', 'bold');
    text('The farmer got his Thanksgiving turkey… this time.', FIELD.width / 2, 292, 20, PALETTE.muted, 'center');
    text(finalLabel(state.score), FIELD.width / 2, 348, 30, PALETTE.text, 'center', 'bold');
    text(`${cornLabel(state.cornCount)} corn      ${distLabel(state.distanceM)} m run`, FIELD.width / 2, 390, 22, PALETTE.accent, 'center');
    text(bestLabel(best), FIELD.width / 2, 428, 22, PALETTE.text, 'center');
    const pulse = 0.65 + 0.35 * Math.sin(state.time * 4);
    context.globalAlpha = pulse;
    text('Press Enter to run again', FIELD.width / 2, 486, 24, PALETTE.accent, 'center', 'bold');
    context.globalAlpha = 1;
  }

  /** Paint one frame: the field, then the HUD, banners or a panel for the screen the game is on. */
  function draw(state, screen, best, muted) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    const shakeX = state.shake > 0 ? Math.sin(state.time * 71) * 7 * state.shake : 0;
    const shakeY = state.shake > 0 ? Math.cos(state.time * 89) * 5 * state.shake : 0;
    context.setTransform(view.scale, 0, 0, view.scale, view.x + shakeX * view.scale, view.y + shakeY * view.scale);
    drawField(state, screen);
    if (screen === SCREEN_TITLE) {
      drawTitle(state, best);
      return;
    }
    drawHud(state, muted);
    if (screen === SCREEN_PLAY) {
      drawBanner(state);
      // First-run hints (set by main.js only in a live game, never in staged scenes).
      if (state.hintText) {
        context.globalAlpha = Math.max(0, Math.min(1, state.hintAlpha));
        context.textBaseline = 'middle';
        text(state.hintText, FIELD.width / 2 + 2, 218 + 2, 30, 'rgba(43, 26, 16, 0.85)', 'center', 'bold');
        text(state.hintText, FIELD.width / 2, 218, 30, PALETTE.accent, 'center', 'bold');
        context.globalAlpha = 1;
        context.textBaseline = 'alphabetic';
      }
    }
    else if (screen === SCREEN_PAUSED) {
      drawPanel(440, 268, 400, 150);
      text('Paused', FIELD.width / 2, 336, 40, PALETTE.text, 'center', 'bold');
      text('Press P to resume', FIELD.width / 2, 382, 21, PALETTE.accent, 'center');
    } else if (screen === SCREEN_OVER) {
      drawOver(state, best);
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
