// ============================================================================
// シーン 3: 光の実験室 — 見下ろし視点の部屋。半影・ピンホール・色の混合を試す
// ============================================================================
import { Painter, hash, fbm, hex, mul, smooth } from '../painter.js';
import { W, H } from '../renderer.js';

export function buildLab() {
  const p = new Painter(W, H);
  p.rect(0, 0, W, H, (x, y) => {   // 床タイル
    const tx = Math.floor(x / 32), ty = Math.floor(y / 32), i = x % 32, j = y % 32, e = i < 1 || j < 1, v = hash(tx, ty, 2), in_ = Math.max(Math.abs(i - 16), Math.abs(j - 16));
    const orn = (tx + ty) % 4 === 0 && Math.abs(in_ - 9) < 1, n = fbm(x * .06, y * .06, 3);
    return { c: mul(hex((tx + ty) & 1 ? '#8f8c98' : '#a19c9f'), e ? .5 : orn ? .72 : .78 + v * .14 + n * .16), h: e ? 0 : orn ? .6 : 1.6 + n * 1.2, gloss: .5 };
  });
  const wall = (x, y, w, h, c = '#77728a') => p.rect(x, y, w, h, (i, j) => { const d = Math.min(i, j, w - 1 - i, h - 1 - j), s = ((i + ((j >> 3) & 1) * 8) % 16 === 0 || j % 8 === 0) && d > 1; return { c: mul(hex(c), (d < 2 ? 1.25 : s ? .55 : .86) + (hash(x + i, y + j) - .5) * .1), h: Math.min(d, 4) * 1.4 - (s ? 1 : 0), occ: 1 }; });
  wall(0, 0, W, 12); wall(0, H - 12, W, 12); wall(0, 0, 12, H); wall(W - 12, 0, 12, H);
  // 左: スリットの壁
  wall(176, 12, 10, 70); for (let i = 0; i < 5; i++) wall(176, 98 + i * 32, 10, 18); wall(176, 258, 10, 114);
  // 右: 小部屋 (ピンホール)
  wall(520, 96, 172, 10); wall(520, 96, 10, 84); wall(520, 190, 10, 96); wall(520, 276, 172, 10);
  const pillar = (x, y, r, c) => p.disc(x, y, r, r, (u, v) => { const d = Math.hypot(u, v); return { c: mul(hex(c), d > .78 ? 1.15 : .8), h: 5, n: [u * d * .9, v * d * .9], occ: 1, gloss: .6 }; });
  pillar(270, 92, 15, '#9a6a58'); pillar(270, 292, 15, '#58809a'); pillar(446, 92, 15, '#7a9a62'); pillar(446, 292, 15, '#9a8a50');
  for (let i = 0; i < 6; i++) pillar(306 + i * 21, 330, 4, '#a8a0b0'); for (let i = 0; i < 6; i++) pillar(306 + i * 21, 46, 4, '#a8a0b0');
  // 色を跳ね返す壁 (バウンス光の観察用)
  p.rect(12, 200, 40, 10, (i, j) => ({ c: hex('#e04038'), h: 3, occ: 1 })); p.rect(12, 312, 60, 10, () => ({ c: hex('#3ac060'), h: 3, occ: 1 })); p.rect(600, 330, 80, 10, () => ({ c: hex('#4070e8'), h: 3, occ: 1 }));
  void smooth; p.ao(5, .7, 0, 0); return p.bake(.4);
}

export const lab = {
  id: 'lab', build: buildLab,
  params: { fog: .0055, bounce: .8, gain: 1.7, mist: .03, rain: 0, bloom: .1, exposure: 1.0, normal: .8, reflect: 0, ambient: 1, sky: 0 },
  sky: [0, 0, 0], side: [0, 0, 0], ambColor: [.012, .012, .018], mistColor: [1, 1, 1], mirrorY: 9999, stretch: 1, vignette: .5, emiShow: .6,
  lamps: [
    { x: 92, y: 150, r: 7, color: [1, .55, .2], power: 7 }, { x: 358, y: 116, r: 5, color: [1, .18, .32], power: 8 },
    { x: 300, y: 236, r: 5, color: [.16, .5, 1], power: 9 }, { x: 424, y: 236, r: 5, color: [.2, 1, .42], power: 7 }, { x: 620, y: 190, r: 6, color: [.75, .4, 1], power: 9 },
  ],
  pointer: { color: [1, .92, .8], power: 6, r: 3 }, switches: [],
  groups(t, on, out) { out.fill(1); },
  actors(t, st) { st.orbs.push({ x: 358, y: 190, r: 36, bar: true, color: [.55, .5, .46], angle: t * .5 }); },
};
