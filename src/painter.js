// ============================================================================
// 手続き的ドット絵ペインター
// アルベド・発光・遮蔽・高さ・光沢・発光グループを同時に描き、最後に法線へ変換する
// ============================================================================
export function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const hash = (x, y, s = 0) => { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 2147483647 ^ 0x5bd1e995); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export function noise(x, y, s = 0) {
  const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  return mix(mix(hash(i, j, s), hash(i + 1, j, s), u), mix(hash(i, j + 1, s), hash(i + 1, j + 1, s), u), v);
}
export function fbm(x, y, s = 0, o = 4) { let r = 0, a = .5; for (let i = 0; i < o; i++) { r += a * noise(x, y, s + i); x = x * 2.03 + 11.3; y = y * 2.03 + 7.7; a *= .5; } return r; }
export const hex = h => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
export const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
export const lerp3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

export class Painter {
  constructor(w, h) {
    this.w = w; this.h = h; const n = w * h;
    this.c = new Float32Array(n * 3); this.cov = new Uint8Array(n); this.recv = new Float32Array(n).fill(1);
    this.e = new Float32Array(n * 3); this.occ = new Uint8Array(n); this.ht = new Float32Array(n); this.gl = new Float32Array(n);
    this.g = new Uint8Array(n); this.front = new Uint8Array(n); this.nx = new Float32Array(n); this.ny = new Float32Array(n);
  }
  /** m: { c:色, e:発光, occ:遮蔽, h:高さ, gloss:光沢, g:発光グループ, recv:受光, front:手前フラグ } */
  px(x, y, m) {
    x |= 0; y |= 0; if (!m || x < 0 || y < 0 || x >= this.w || y >= this.h) return; const i = y * this.w + x, k = i * 3;
    if (m.c) { this.c[k] = m.c[0]; this.c[k + 1] = m.c[1]; this.c[k + 2] = m.c[2]; this.cov[i] = 1; if (!m.keep) { this.e[k] = this.e[k + 1] = this.e[k + 2] = 0; this.occ[i] = 0; this.gl[i] = 0; this.front[i] = 0; this.nx[i] = this.ny[i] = 0; this.recv[i] = 1; } }
    if (m.e) { this.e[k] = m.e[0]; this.e[k + 1] = m.e[1]; this.e[k + 2] = m.e[2]; }
    if (m.occ !== undefined) this.occ[i] = m.occ; if (m.h !== undefined) this.ht[i] = m.h; if (m.gloss !== undefined) this.gl[i] = m.gloss;
    if (m.g !== undefined) this.g[i] = m.g; if (m.recv !== undefined) this.recv[i] = m.recv; if (m.front !== undefined || m.occ) this.front[i] = m.front ?? 1;
    if (m.n) { this.nx[i] = m.n[0]; this.ny[i] = m.n[1]; }
  }
  rect(x, y, w, h, m) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.px(x + i, y + j, typeof m === 'function' ? m(i, j, x + i, y + j) : m); }
  disc(cx, cy, rx, ry, m) { for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) { const u = (x + .5 - cx) / rx, v = (y + .5 - cy) / ry; if (u * u + v * v <= 1) this.px(x, y, typeof m === 'function' ? m(u, v, x, y) : m); } }
  poly(pts, m) {
    let y0 = 1e9, y1 = -1e9; for (const p of pts) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
    for (let y = Math.floor(y0); y <= y1; y++) {
      const xs = [], yy = y + .5;
      for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; if ((a[1] <= yy) !== (b[1] <= yy)) xs.push(a[0] + (yy - a[1]) / (b[1] - a[1]) * (b[0] - a[0])); }
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) for (let x = Math.ceil(xs[i] - .5); x + .5 < xs[i + 1]; x++) this.px(x, y, typeof m === 'function' ? m(x, y) : m);
    }
  }
  line(x0, y0, x1, y1, m, th = 1) {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
    for (let i = 0; i <= n; i++) { const x = Math.round(x0 + (x1 - x0) * i / n), y = Math.round(y0 + (y1 - y0) * i / n); for (let a = 0; a < th; a++) for (let b = 0; b < th; b++) this.px(x + a - (th >> 1), y + b - (th >> 1), typeof m === 'function' ? m(x, y, i / n) : m); }
  }
  /** たるんだケーブル */
  cable(x0, y0, x1, y1, sag, m) { let px = x0, py = y0; const n = Math.ceil(Math.abs(x1 - x0) / 2); for (let i = 1; i <= n; i++) { const t = i / n, x = mix(x0, x1, t), y = mix(y0, y1, t) + sag * 4 * t * (1 - t); this.line(px, py, x, y, m); px = x; py = y; } }
  /** ネオン管: 折れ線の集まりで文字や図形を描く (管の下に暗い台座の影も描く) */
  neon(strokes, x, y, sx, sy, color, g, th = 2) {
    const dark = { c: [.05, .045, .07], front: 0, h: 0 };
    for (const s of strokes) for (let i = 0; i + 1 < s.length; i++) this.line(x + s[i][0] * sx + 1, y + s[i][1] * sy + 2, x + s[i + 1][0] * sx + 1, y + s[i + 1][1] * sy + 2, dark, th);
    const m = { c: lerp3(color, [1, 1, 1], .35), e: color, occ: 1, front: 0, h: 2, g, gloss: 1 };
    for (const s of strokes) for (let i = 0; i + 1 < s.length; i++) this.line(x + s[i][0] * sx, y + s[i][1] * sy, x + s[i + 1][0] * sx, y + s[i + 1][1] * sy, m, th);
  }
  /** 文字列配列のドット絵を貼る */
  bitmap(rows, x, y, pal) { rows.forEach((r, j) => { for (let i = 0; i < r.length; i++) { const m = pal[r[i]]; if (m) this.px(x + i, y + j, m); } }); }

  /** 手前の物の周囲の壁を暗くする (擬似 AO) */
  ao(r = 5, k = .45, dx = 2, dy = 4) {
    const { w, h } = this, src = this.front, a = new Float32Array(w * h), b = new Float32Array(w * h), n = 2 * r + 1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let i = -r; i <= r; i++) s += src[y * w + clamp(x + i - dx, 0, w - 1)]; a[y * w + x] = s / n; }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let i = -r; i <= r; i++) s += a[clamp(y + i - dy, 0, h - 1) * w + x]; b[y * w + x] = s / n; }
    for (let i = 0; i < w * h; i++) if (!src[i] && this.recv[i] > .5) { const f = 1 - k * b[i]; for (let c = 0; c < 3; c++) this.c[i * 3 + c] *= f; }
  }

  /** GPU へ渡す 3 枚の RGBA8 に変換 */
  bake(ns = .5) {
    const { w, h } = this, n = w * h, alb = new Uint8Array(n * 4), emi = new Uint8Array(n * 4), nrm = new Uint8Array(n * 4), q = v => Math.round(clamp(v) * 255);
    const H = (x, y) => this.ht[clamp(y, 0, h - 1) * w + clamp(x, 0, w - 1)];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, k = i * 3, j = i * 4;
      for (let c = 0; c < 3; c++) { alb[j + c] = q(this.c[k + c]); emi[j + c] = q(this.e[k + c]); }
      alb[j + 3] = this.atlas ? (this.cov[i] ? 255 : 0) : q(this.recv[i]); emi[j + 3] = this.occ[i] ? 255 : 0;
      const cl = v => clamp(v * ns, -.9, .9);
      nrm[j] = q(.5 + .5 * clamp(this.nx[i] - cl((H(x + 1, y) - H(x - 1, y)) * .5), -1, 1)); nrm[j + 1] = q(.5 + .5 * clamp(this.ny[i] - cl((H(x, y + 1) - H(x, y - 1)) * .5), -1, 1));
      nrm[j + 2] = q(this.gl[i]); nrm[j + 3] = this.g[i];
    }
    return { w, h, alb, emi, nrm };
  }
}
