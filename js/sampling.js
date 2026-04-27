import { medianHsv, rgbToHsv } from './color.js';

// Sample a small patch from a video frame at normalized (x,y) and return a robust HSV target.
export function sampleHsvFromVideo(video, norm, patch = 5) {
  const w = video.videoWidth;
  const h = video.videoHeight;
  if (w === 0 || h === 0) return { h: 0, s: 0, v: 0 };
  const cx = Math.round(norm.x * w);
  const cy = Math.round(norm.y * h);
  const half = Math.floor(patch / 2);
  const x = Math.max(0, cx - half);
  const y = Math.max(0, cy - half);
  const px = Math.min(patch, w - x);
  const py = Math.min(patch, h - y);

  const canvas = document.createElement('canvas');
  canvas.width = px;
  canvas.height = py;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { h: 0, s: 0, v: 0 };
  ctx.drawImage(video, x, y, px, py, 0, 0, px, py);
  const data = ctx.getImageData(0, 0, px, py).data;

  const samples = [];
  for (let i = 0; i < data.length; i += 4) {
    samples.push(rgbToHsv(data[i], data[i + 1], data[i + 2]));
  }
  return medianHsv(samples);
}
