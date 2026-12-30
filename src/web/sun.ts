export type Sun = { x: number; y: number; r: number };
/** Where the orange circle of the logo is, as parts of its width, or null when the logo has none. */
export function sunOf(px: ArrayLike<number>, n: number): Sun | null {
  let c = 0, sx = 0, sy = 0, x0 = n, x1 = 0, y0 = n, y1 = 0;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = (y * n + x) * 4; if (px[i + 3] < 200 || Math.abs(px[i] - 253) > 26 || Math.abs(px[i + 1] - 131) > 34 || px[i + 2] > 80) continue;
    c++; sx += x; sy += y; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  const w = x1 - x0 + 1, h = y1 - y0 + 1, r = Math.sqrt(c / Math.PI);
  return c > n * n * 0.01 && Math.abs(w - h) < w * 0.15 && Math.abs(w - 2 * r) < w * 0.15 ? { x: (sx / c + 0.5) / n, y: (sy / c + 0.5) / n, r: w / 2 / n } : null;
}
export function readSun(img: HTMLImageElement): Sun | null {
  try {
    const n = 192, c = document.createElement('canvas'), g = c.getContext('2d')!, k = n / Math.max(img.naturalWidth, img.naturalHeight), w = img.naturalWidth * k, h = img.naturalHeight * k; c.width = c.height = n;
    g.drawImage(img, (n - w) / 2, (n - h) / 2, w, h); return sunOf(g.getImageData(0, 0, n, n).data, n);
  } catch { return null; }
}
