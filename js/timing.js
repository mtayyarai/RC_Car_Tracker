// Lap-timing math. Pure functions only.

export function formatLapTime(ms) {
  if (ms < 0 || !Number.isFinite(ms)) return '--:--.---';
  const minutes = Math.floor(ms / 60000);
  const seconds = Math.floor((ms % 60000) / 1000);
  const millis = Math.floor(ms % 1000);
  return `${minutes}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

export function bestLap(laps) {
  if (!laps.length) return null;
  return laps.reduce((best, l) => (l.durationMs < best.durationMs ? l : best));
}

export function averageLap(laps) {
  if (!laps.length) return null;
  return laps.reduce((a, l) => a + l.durationMs, 0) / laps.length;
}

export function shouldDebounce(newCrossingTs, lastCrossingTs, minLapTimeMs) {
  if (lastCrossingTs == null) return false;
  return newCrossingTs - lastCrossingTs < minLapTimeMs;
}
