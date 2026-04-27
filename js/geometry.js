// Line-crossing math.

export function ccw(a, b, c) {
  return (c.y - a.y) * (b.x - a.x) - (b.y - a.y) * (c.x - a.x);
}

export function segmentsIntersect(p0, p1, a, b) {
  const d1 = Math.sign(ccw(a, b, p0));
  const d2 = Math.sign(ccw(a, b, p1));
  const d3 = Math.sign(ccw(p0, p1, a));
  const d4 = Math.sign(ccw(p0, p1, b));
  return d1 !== d2 && d1 !== 0 && d2 !== 0 && d3 !== d4 && d3 !== 0 && d4 !== 0;
}

export function sideOfLine(a, b, p) {
  return Math.sign(ccw(a, b, p));
}

export function crossingMatchesDirection(p0, p1, a, b, requiredSign) {
  if (!segmentsIntersect(p0, p1, a, b)) return false;
  return sideOfLine(a, b, p0) === -requiredSign && sideOfLine(a, b, p1) === requiredSign;
}
