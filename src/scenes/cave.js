// ============================================================================
// シーン 2: 水晶洞窟 — 結晶・光るキノコ・溶岩が照らす地底湖
// ============================================================================
import { Painter, rng, hash, noise, fbm, hex, mul, lerp3, mix, clamp, smooth } from '../painter.js';
import { W, H } from '../renderer.js';
import { SRC } from './sprites.js';

const WY = 322;   // 水面
const floorY = x => 278 + Math.sin(x * .021 + 1) * 8 + (fbm(x * .03, 2, 4) - .5) * 30 + smooth(236, 276, x) * smooth(548, 500, x) * 66 - smooth(560, 640, x) * 22;
const ceilY = x => 30 + (fbm(x * .018, 9, 5) - .5) * 70 + Math.pow(Math.abs(x - 372) / 372, 2) * 26 - smooth(90, 20, Math.abs(x - 392)) * 70;
// 岩盤の中の小さな空洞 [x, y, 横半径, 縦半径]
const POCKETS = [[92, 340, 58, 20], [186, 350, 20, 12], [612, 336, 60, 22]];

export function buildCave() {
  const p = new Painter(W, H), R = rng(5);
  // 奥の岩壁
  p.rect(0, 0, W, H, (x, y) => {
    // ボロノイ分割した岩のブロック。ブロックごとに傾いた面の法線を持つ
    const w = fbm(x * .02, y * .02, 1) * 26, sx = (x + w) / 34, sy = (y - w) / 25; let d1 = 9, d2 = 9, id = 0, cx = 0, cy = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const a = Math.floor(sx) + i, b = Math.floor(sy) + j, qx = a + hash(a, b, 1), qy = b + hash(a, b, 2), d = Math.hypot(qx - sx, qy - sy); if (d < d1) { d2 = d1; d1 = d; id = hash(a, b, 3); cx = sx - qx; cy = sy - qy; } else if (d < d2) d2 = d; }
    const e = d2 - d1, n = fbm(x * .05, y * .07, 2, 5), crack = e < .075 * smooth(.38, .62, fbm(x * .03, y * .03, 21)), c = lerp3(hex('#4e4668'), hex('#8d7a90'), n * .7 + id * .5);
    return { c: mul(c, (crack ? .5 : .62 + id * .22 + n * .3) * (.94 + hash(x, y) * .12)), h: crack ? 0 : Math.min(e, .3) * 7 + n * 5, n: crack ? [0, 0] : [cx * .5 + (id - .5) * .5, cy * .5 + (hash(id * 999, 1) - .6) * .5], gloss: .55 };
  });
  // 天井の穴の向こうの夜空
  const hole = (x, y) => Math.hypot((x - 392) / 46, (y + 6) / 44) + (noise(x * .11, y * .11, 3) - .5) * .5;
  p.rect(320, 0, 150, 60, (i, j, x, y) => hole(x, y) < .86 ? { c: lerp3(hex('#5678b4'), hex('#1c2c5c'), clamp(j / 46)), recv: 0 } : null);
  p.rect(330, 0, 120, 40, (i, j, x, y) => hole(x, y) < .8 && hash(x, y, 4) > .985 ? { c: [.9, .95, 1], recv: 0 } : null);

  // 手前の岩 (遮蔽物)。端は明るい縁取り、内側ほど暗い
  const isRock = (x, y) => {
    for (const [px, py, rx, ry] of POCKETS) if (Math.hypot((x - px) / rx, (y - py) / ry) + (noise(x * .08, y * .12, 12) - .5) * .5 < 1) return false;
    if (y < ceilY(x)) return true; if (y > floorY(x)) return true;
    const c1 = Math.abs(x - 214 - Math.sin(y * .03) * 9) - 13 - Math.pow(Math.abs(y - 150) / 90, 2) * 20 + (noise(x * .1, y * .1, 6) - .5) * 9; if (c1 < 0 && y > 0) return true;
    const led = Math.hypot((x - 610) / 74, (y - 176) / 13) + (noise(x * .09, y * .16, 8) - .5) * .5; return led < 1;
  };
  const m = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) m[y * W + x] = isRock(x, y) ? 1 : 0;
  // 鍾乳石
  for (let i = 0; i < 46; i++) { const x = R() * W, y0 = ceilY(x) - 4, l = 12 + R() * 46, w = 3 + R() * 6; if (Math.abs(x - 392) < 62) continue; for (let j = 0; j < l; j++) { const hw = w * Math.pow(1 - j / l, 1.3); for (let a = -hw; a <= hw; a++) { const X = Math.round(x + a), Y = Math.round(y0 + j); if (X >= 0 && X < W && Y >= 0) m[Y * W + X] = 1; } } }
  const dist = new Float32Array(W * H);   // 縁からの距離 (近似)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; dist[i] = m[i] ? Math.min(20, (x ? dist[i - 1] : 20) + 1, (y ? dist[i - W] : 20) + 1) : 0; }
  for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) { const i = y * W + x; if (m[i]) dist[i] = Math.min(dist[i], (x < W - 1 ? dist[i + 1] : 20) + 1, (y < H - 1 ? dist[i + W] : 20) + 1); }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; if (!m[i]) continue; const d = dist[i], n = fbm(x * .07, y * .09, 11), top = y > 1 && !m[i - W * Math.min(y, 3)] && y > 180;
    let c = mul(lerp3(hex('#7a6a88'), hex('#a58c92'), n), .62 + n * .4 + (hash(x, y) - .5) * .1 + (d < 2 ? .22 : 0));
    if (top || (d < 5 && y > 180 && !m[Math.max(0, i - W * 5)] && hash(x, y >> 1) > .45)) c = mul(lerp3(hex('#3f8a6a'), hex('#8fc06a'), hash(x, y, 2)), .9);
    p.px(x, y, { c, h: Math.sqrt(Math.min(d, 9)) * 3 + n * 9, occ: 1, gloss: .45 });
  }
  // 地底湖
  p.rect(0, WY, W, H - WY, (x, j) => {
    if (x < 238 || x > 546 || m[(j + WY) * W + x] && floorY(x) < WY - 4) return null; const d = j / (H - WY), r = noise(x * .05, (j + WY) * .6, 31);
    return { c: lerp3(hex('#2c6a80'), hex('#10243c'), clamp(d * 1.2) + (r - .5) * .3), h: r * 2, gloss: mix(.8, .95, r) };
  });

  // --- 結晶 ---
  const crystal = (x, y, len, w, ang, col, g) => {
    const dx = Math.sin(ang), dy = -Math.cos(ang), nx = -dy, ny = dx, a = [x + nx * w, y + ny * w], b = [x - nx * w, y - ny * w], k = .76;
    const s1 = [a[0] + dx * len * k, a[1] + dy * len * k], s2 = [b[0] + dx * len * k, b[1] + dy * len * k], tip = [x + dx * len, y + dy * len];
    const face = (off, br) => (X, Y) => { const t = clamp(((X - x) * dx + (Y - y) * dy) / len); return { c: lerp3(col, [1, 1, 1], .4), e: mul(lerp3(col, [1, 1, 1], (off > 0 ? .22 : 0) + (hash(X >> 1, Y >> 2, 3) > .94 ? .3 : 0)), br * mix(.42, 1, t)), occ: 1, g, h: 2 + off * 2 }; };
    p.poly([a, s1, tip, s2, b], face(0, .62)); const ma = [mix(a[0], b[0], .38), mix(a[1], b[1], .38)], ms = [mix(s1[0], s2[0], .38), mix(s1[1], s2[1], .38)];
    p.poly([ma, ms, tip, s2, b], face(1, .95)); p.line(ma[0], ma[1], ms[0], ms[1], { c: [1, 1, 1], e: lerp3(col, [1, 1, 1], .55), occ: 1, g, h: 3 });
  };
  const cluster = (x, y, n, L, up, col, g, seed) => { const r = rng(seed), a = []; for (let i = 0; i < n; i++) a.push([(r() - .5) * 2, r()]); a.sort((u, v) => u[1] - v[1]); for (const [t, q] of a) crystal(x + t * L * .42, y + 2, L * (.42 + .6 * q) * (1 - Math.abs(t) * .35), 2.4 + q * L * .055, up + t * .72, lerp3(col, hex('#ffffff'), 0), g); };
  const cy = hex('#38d6ff'), vi = hex('#9a5cff'), pk = hex('#ff4fa6'), gr = hex('#46ffb0');
  cluster(150, floorY(150) + 2, 8, 62, .05, vi, 2, 11); cluster(566, floorY(566) + 3, 8, 58, -.05, cy, 3, 23); cluster(622, 166, 6, 34, .1, pk, 4, 9);
  cluster(470, ceilY(470) - 2, 6, 48, Math.PI - .1, cy, 3, 31); cluster(296, ceilY(296) - 2, 6, 46, Math.PI + .15, vi, 2, 17); cluster(28, floorY(28) + 2, 6, 40, .3, gr, 5, 41); cluster(205, 132, 4, 26, 1.35, pk, 4, 15);
  // 空洞の中: 左は紅水晶、右は溶岩だまり
  cluster(70, 356, 6, 26, .1, pk, 10, 51); cluster(116, 356, 5, 22, -.2, vi, 10, 52); cluster(188, 360, 4, 14, 0, cy, 10, 53);
  for (let x = 548; x < 678; x++) { let on = false; for (let y = 338; y < H; y++) { if (m[y * W + x]) { if (on) break; continue; } on = true; const top = y < 341, n = fbm(x * .09, y * .2, 44); p.px(x, y, { c: [1, .5, .2], e: top ? hex('#ffd468') : lerp3(hex('#ff3a10'), hex('#ffb030'), smooth(.4, .62, n)), occ: 1, g: 11, h: n * 3 }); } }
  // 湖の中の大結晶
  for (let x = 366; x < 430; x++) { const h = 12 * Math.sqrt(Math.max(0, 1 - Math.pow((x - 398) / 32, 2))) + noise(x * .3, 1) * 4; for (let y = WY - h; y < WY + 3; y++) p.px(x, y, { c: mul(hex('#8a7a94'), .7 + hash(x, y | 0) * .3), occ: 1, h: 4 }); }
  crystal(382, WY - 6, 48, 6, -.36, cy, 6); crystal(414, WY - 6, 54, 6, .34, vi, 6); crystal(398, WY - 5, 104, 11, .02, hex('#58b8ff'), 6); crystal(390, WY - 4, 34, 4, -.7, pk, 6); crystal(408, WY - 4, 30, 4, .8, cy, 6);

  // --- 光るキノコ ---
  const mush = (x, h, r, col, g) => {
    const y = Math.round(floorY(x)) + 1; for (let j = 0; j < h; j++) p.rect(Math.round(x + Math.sin(j * .12) * 2), y - j, r > 6 ? 3 : 2, 1, { c: hex('#d8cdb8'), front: 1, h: 2 });
    const tx = x + Math.sin(h * .12) * 2 + 1; for (let X = -r; X <= r; X++) { const t = X / (r + .3), top = Math.round(Math.sqrt(1 - t * t) * r * .72); for (let j = 0; j <= top; j++) p.px(tx + X, y - h - j, { c: hash(X >> 1, j >> 1, x) > .82 ? [1, 1, .9] : mul(col, .75 + j / r * .4), h: j, occ: 1 }); p.px(tx + X, y - h + 1, { c: col, e: col, occ: 1, g }); if (Math.abs(X) < r - 1) p.px(tx + X, y - h + 2, { c: col, e: mul(col, .7), occ: 1, g }); }
  };
  const org = hex('#ff9a3c'), tq = hex('#36f2d0');
  mush(74, 30, 12, tq, 7); mush(96, 18, 7, tq, 7); mush(58, 14, 6, tq, 7); mush(184, 15, 6, org, 8); mush(532, 26, 10, org, 8); mush(660, 24, 10, tq, 7); mush(678, 14, 6, tq, 7); mush(640, 12, 5, tq, 7);
  // 古い石門
  const gx = 452, gy = Math.round(floorY(610)); void gx;
  for (const s of [588, 626]) p.rect(s, gy - 46, 8, 50, (i, j) => ({ c: mul(hex('#a89a9c'), j % 12 === 0 ? .5 : .75 + hash(i, j, s) * .22), h: j % 12 === 0 ? 0 : 3, n: [(i - 3.5) * .2, 0], front: 1 }));
  p.rect(582, gy - 54, 58, 8, (i, j) => ({ c: mul(hex('#b4a6a6'), i % 15 === 0 ? .5 : .85), h: 7 - j, occ: 1 }));
  p.neon([[[.5, 0], [1, .5], [.5, 1], [0, .5], [.5, 0]]], 605, gy - 36, 12, 16, hex('#ffd05a'), 9, 1);
  // 苔とつる
  for (let i = 0; i < 40; i++) { const x = R() * W | 0, y = Math.round(ceilY(x)), l = 8 + R() * 34; if (Math.abs(x - 392) < 58) continue; for (let j = -2; j < l; j++) p.px(x + Math.round(Math.sin(j * .2 + i)), y + j, { c: mul(hex('#5c9a62'), .7 + hash(x, j) * .5), h: 2, front: 1 }); }
  p.ao(7, .8, 0, 3);
  return p.bake(.30);
}

const BASE = [1, 1, 4.0, 4.0, 3.8, 3.6, 5.0, 4.2, 4.4, 6.0, 3.6, 3.6, 1, 1, 1, 1];
export const cave = {
  id: 'cave', build: buildCave,
  params: { fog: .009, bounce: .85, gain: 1.9, mist: .13, rain: 0, bloom: .13, exposure: 1.0, normal: 1.0, reflect: .85, ambient: 1, sky: 1 },
  sky: [.42, .66, 1.2], side: [0, 0, 0], ambColor: [.03, .032, .06], mistColor: [.85, 1, 1.15], mirrorY: WY, stretch: 1.6, vignette: .6, emiShow: .55,
  lamps: [], pointer: { color: [1, .7, .36], power: 7, r: 3 },
  switches: [[112, 186, 76, 76, 2], [520, 186, 76, 72, 3], [600, 130, 46, 38, 4], [8, 220, 44, 44, 5], [360, 210, 76, 112, 6], [62, 214, 30, 46, 7], [494, 230, 34, 36, 8], [600, 196, 24, 30, 9]],
  groups(t, on, out) { for (let i = 0; i < 16; i++) out[i] = BASE[i] * on[i] * (i > 1 ? .84 + .16 * Math.sin(t * (.7 + i * .11) + i * 2) : 1); },
  actors(t, st) {
    const a = (t * 14 + 40) % 260, r = a > 130, x = 10 + (r ? 260 - a : a);
    st.sprites.push({ src: SRC.explorer(Math.floor(t * 6)), x, y: Math.round(floorY(x + 15)) - 43, flip: r, power: 7 });
    for (let i = 0; i < 26; i++) {   // 蛍
      const s = i * 7.31, x = 60 + hash(i, 1) * 600 + Math.sin(t * .31 + s) * 34 + Math.sin(t * .83 + s * 2) * 9, y = 130 + hash(i, 2) * 170 + Math.cos(t * .37 + s) * 20, b = Math.max(0, Math.sin(t * 1.3 + s * 3));
      st.orbs.push({ x, y, r: 1, color: i % 3 ? [.75, 1, .35] : [.4, .9, 1], power: b * b * 9 + .05 });
    }
  },
};
