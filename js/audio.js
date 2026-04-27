// Web Audio API beep + vibrate. AudioContext is lazy because of autoplay policy.
let ctx = null;
function getContext() {
  if (!ctx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    ctx = new Ctx();
  }
  return ctx;
}

export function beep({ frequency = 880, durationMs = 120, volume = 0.4, type = 'sine' } = {}) {
  try {
    const audio = getContext();
    if (!audio) return;
    if (audio.state === 'suspended') audio.resume();
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = type;
    osc.frequency.value = frequency;
    const now = audio.currentTime;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.01);
    gain.gain.linearRampToValueAtTime(0, now + durationMs / 1000);
    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start(now);
    osc.stop(now + durationMs / 1000);
  } catch (err) {
    console.warn('beep failed', err);
  }
}

export function vibrate(pattern = 200) {
  if ('vibrate' in navigator) navigator.vibrate(pattern);
}
