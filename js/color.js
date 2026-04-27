// HSV utilities. H is 0–360 (degrees), S/V are 0–255.

export function rgbToHsv(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const v = max;
  const d = max - min;
  const s = max === 0 ? 0 : (d * 255) / max;
  let h = 0;
  if (d !== 0) {
    if (max === r) h = 60 * (((g - b) / d) % 6);
    else if (max === g) h = 60 * ((b - r) / d + 2);
    else h = 60 * ((r - g) / d + 4);
  }
  if (h < 0) h += 360;
  return { h, s, v };
}

export function inHsvRange(h, s, v, target, tol) {
  if (s < Math.max(40, target.s - tol.s)) return false;
  if (v < Math.max(40, target.v - tol.v)) return false;
  const dh = Math.min(Math.abs(h - target.h), 360 - Math.abs(h - target.h));
  return dh <= tol.h;
}

export function medianHsv(samples) {
  if (samples.length === 0) return { h: 0, s: 0, v: 0 };
  const sSorted = samples.map((s) => s.s).sort((a, b) => a - b);
  const vSorted = samples.map((s) => s.v).sort((a, b) => a - b);
  const mid = Math.floor(samples.length / 2);
  let sumX = 0;
  let sumY = 0;
  for (const s of samples) {
    const rad = (s.h * Math.PI) / 180;
    sumX += Math.cos(rad);
    sumY += Math.sin(rad);
  }
  let h = (Math.atan2(sumY, sumX) * 180) / Math.PI;
  if (h < 0) h += 360;
  return { h, s: sSorted[mid], v: vSorted[mid] };
}
