// Sound, synthesised with WebAudio: no audio files, nothing loads. The context is created on the
// first user gesture (browser autoplay rules), so every call is a no-op until unlock() has run.
// M toggles a mute flag the caller owns; setMuted is the only way in.

export function createSound() {
  let context = null;
  let master = null;
  let muted = false;

  function unlock() {
    if (context !== null) {
      if (context.state === 'suspended') context.resume();
      return;
    }
    try {
      context = new (window.AudioContext || window.webkitAudioContext)();
      master = context.createGain();
      master.gain.value = muted ? 0 : 0.5;
      master.connect(context.destination);
    } catch {
      context = null;
    }
  }

  function setMuted(next) {
    muted = next;
    if (master !== null) master.gain.value = muted ? 0 : 0.5;
    return muted;
  }

  /** One oscillator note: frequency glides from `from` to `to` over `seconds`, then fades out. */
  function blip(from, to, seconds, type, volume, delay = 0) {
    if (context === null || muted) return;
    const start = context.currentTime + delay;
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, to), start + seconds);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + seconds);
    osc.connect(gain);
    gain.connect(master);
    osc.start(start);
    osc.stop(start + seconds + 0.02);
  }

  /** A short filtered noise burst, for thuds and flaps. */
  function noise(seconds, volume, delay = 0) {
    if (context === null || muted) return;
    const start = context.currentTime + delay;
    const length = Math.max(1, Math.floor(context.sampleRate * seconds));
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = context.createBufferSource();
    source.buffer = buffer;
    const gain = context.createGain();
    gain.gain.value = volume;
    source.connect(gain);
    gain.connect(master);
    source.start(start);
  }

  return {
    unlock,
    setMuted,
    isMuted: () => muted,
    jump() { blip(300, 640, 0.14, 'square', 0.16); },
    doubleJump() { noise(0.12, 0.12); blip(420, 820, 0.13, 'square', 0.13, 0.02); },
    corn() { blip(880, 1320, 0.09, 'sine', 0.2); },
    golden() { blip(784, 784, 0.08, 'sine', 0.2); blip(988, 988, 0.08, 'sine', 0.2, 0.07); blip(1319, 1319, 0.14, 'sine', 0.22, 0.14); },
    hit() { noise(0.2, 0.3); blip(160, 60, 0.22, 'sawtooth', 0.2); },
    life() { blip(523, 523, 0.09, 'triangle', 0.22); blip(659, 659, 0.09, 'triangle', 0.22, 0.08); blip(784, 784, 0.16, 'triangle', 0.24, 0.16); },
    zone() { blip(660, 990, 0.1, 'triangle', 0.16); blip(990, 1320, 0.12, 'triangle', 0.14, 0.08); },
    over() {
      blip(392, 392, 0.16, 'triangle', 0.22);
      blip(330, 330, 0.16, 'triangle', 0.22, 0.16);
      blip(262, 196, 0.34, 'triangle', 0.24, 0.32);
    },
  };
}
