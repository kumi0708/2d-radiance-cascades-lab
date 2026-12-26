// ============================================================================
// シーン 1: ネオン横丁 — 看板・提灯・自販機だけで照らされる雨の路地
// ============================================================================
import { Painter, rng, hash, noise, fbm, hex, mul, lerp3, mix, clamp, smooth } from '../painter.js';
import { W, H } from '../renderer.js';
import { SRC } from './sprites.js';

const GY = 316;   // 壁と路面の境目

// ネオン文字 (0..1 の升目に置いた折れ線)
const G = {
  ラ: [[[.2, .1], [.8, .1]], [[.1, .38], [.9, .38], [.82, .65], [.6, .86], [.35, .98]]],
  ー: [[[.5, .05], [.5, .95]]],
  メ: [[[.78, .05], [.62, .45], [.4, .75], [.1, .97]], [[.25, .3], [.8, .85]]],
  ン: [[[.12, .15], [.38, .32]], [[.9, .22], [.7, .62], [.42, .85], [.12, .95]]],
  光: [[[.5, 0], [.5, .42]], [[.15, .1], [.28, .32]], [[.86, .1], [.72, .32]], [[.02, .44], [.98, .44]], [[.36, .46], [.32, .75], [.05, 1]], [[.62, .46], [.62, .9], [.7, .98], [.95, .98], [.97, .78]]],
  酒: [[[.04, .1], [.18, .2]], [[0, .38], [.14, .48]], [[.02, .98], [.2, .68]], [[.3, .06], [1, .06]], [[.36, .28], [.36, 1], [.96, 1], [.96, .28], [.36, .28]], [[.55, .06], [.55, .5], [.42, .62]], [[.76, .06], [.76, .56], [.92, .58]], [[.36, .8], [.96, .8]]],
  B: [[[0, 0], [0, 1], [.7, 1], [1, .8], [.9, .55], [.65, .48], [0, .48]], [[.65, .48], [.88, .3], [.7, 0], [0, 0]]],
  A: [[[0, 1], [.5, 0], [1, 1]], [[.2, .65], [.8, .65]]],
  R: [[[0, 1], [0, 0], [.7, 0], [.95, .22], [.7, .5], [0, .5]], [[.5, .5], [1, 1]]],
};

export function buildAlley() {
  const p = new Painter(W, H), R = rng(77);

  // --- 空と遠景 (受光しない = 自分の色で見える) ---
  const sky = [hex('#0a0c22'), hex('#1b1840'), hex('#41265c'), hex('#7c3a66')];
  p.rect(0, 0, W, GY, (x, y) => {
    const t = clamp(y / 270) * 3 + (hash(x & 3, y & 3) - .5) * .22, i = clamp(Math.floor(t), 0, 2); let c = lerp3(sky[i], sky[i + 1], clamp(t - i));
    const cl = fbm(x * .012, y * .045, 3); c = lerp3(c, hex('#5b3a72'), smooth(.48, .75, cl) * .42);
    if (hash(x, y, 9) > .9975 && y < 150 && cl < .5) c = lerp3(c, [1, 1, 1], .3 + .6 * hash(y, x));
    return { c, recv: 0 };
  });
  p.disc(376, 58, 17, 17, (u, v, x, y) => ({ c: lerp3(hex('#fff2cf'), hex('#d9bfa6'), smooth(.5, .75, fbm(x * .13, y * .13, 5)) * .8), recv: 0 }));
  for (let L = 0; L < 3; L++) {   // 遠くのビル群
    const base = [hex('#33214f'), hex('#231840'), hex('#150f2b')][L]; let x = 250;
    while (x < 480) { const w = 12 + R() * 22 | 0, y0 = 118 + L * 34 + R() * 56 | 0; p.rect(x, y0, w, GY - y0, (i, j) => { const win = (i % 4 === 1 || i % 4 === 2) && j % 6 > 1 && j % 6 < 4 && i < w - 1 && hash((x + i) >> 2, (y0 + j) / 6 | 0, L) > .78 && y0 + j < 262; return { c: win ? lerp3(base, hash(i >> 2, j / 6 | 0, 4) > .4 ? hex('#ffc46b') : hex('#7fd0ff'), .35 + L * .2) : lerp3(base, hex('#6b3563'), clamp(j / 260) * .5), recv: 0 }; }); if (R() > .5) p.line(x + w / 2, y0 - 9, x + w / 2, y0, { c: base, recv: 0 }); x += w - 2; }
  }

  // --- 建物の外壁 ---
  const brick = (c1, c2, s) => (i, j) => {
    const row = Math.floor(j / 5), o = row & 1 ? 5 : 0, bx = Math.floor((i + o) / 10), mx = (i + o) % 10 === 0 || j % 5 === 0, v = hash(bx, row, s), g = fbm(i * .03, j * .02, s + 3);
    return { c: mul(mx ? mul(c1, .55) : lerp3(c1, c2, v * .9), .72 + g * .5 + (hash(i, j, s) - .5) * .07), h: mx ? 0 : 1.4 + v * .6, gloss: mx ? .1 : .3 + g * .3 };
  };
  const concrete = (c, s) => (i, j) => {
    const seam = i % 46 === 0 || j % 40 === 0, st = smooth(.35, .8, noise(i * .13, j * .012, s)) * smooth(0, 60, j % 90 + 20);
    return { c: mul(c, (seam ? .6 : 1) * (.86 + fbm(i * .06, j * .06, s) * .34 - st * .24)), h: seam ? 0 : 1 + fbm(i * .2, j * .2, s) * 1.1, gloss: .35 };
  };
  const wood = (c, s) => (i, j) => { const pl = Math.floor(i / 7), e = i % 7 === 0, g = noise(i * .8, j * .06, s + pl); return { c: mul(c, e ? .5 : .75 + g * .35 + hash(pl, 0, s) * .2), h: e ? 0 : 1 + g * .4, gloss: .25 }; };
  const tile = (c, s) => (i, j) => { const m = i % 8 === 0 || j % 8 === 0, v = hash(i >> 3, j >> 3, s); return { c: mul(c, m ? .5 : .82 + v * .3), h: m ? 0 : 1.2, gloss: m ? .1 : .8 }; };

  const wall = (x0, x1, y0, m, cap = '#4d4660') => {
    p.rect(x0, y0, x1 - x0, GY - y0, m);
    p.rect(x0 - 2, y0 - 5, x1 - x0 + 4, 5, (i, j) => ({ c: mul(hex(cap), j === 0 ? 1.3 : .9), h: 5 - j, occ: 1 }));
    p.rect(x0, y0, 3, GY - y0, (i, j) => ({ c: mul(m(i, j).c, 1.1), h: i }));
  };
  wall(-4, 128, 40, brick(hex('#6e4a4c'), hex('#93605a'), 1));
  wall(128, 306, 88, concrete(hex('#6f7288'), 2));
  wall(442, 584, 64, brick(hex('#4c5270'), hex('#6d7497'), 4));
  wall(584, 710, 110, tile(hex('#667f86'), 5));
  // 路地の奥へ続く壁
  p.poly([[306, 160], [322, 180], [322, GY], [306, GY]], (x, y) => ({ c: mul(hex('#4b4560'), .8 + noise(x * .5, y * .2) * .3), h: 1, n: [.7, 0] }));
  p.poly([[442, 150], [424, 176], [424, GY], [442, GY]], (x, y) => ({ c: mul(hex('#4b4560'), .8 + noise(x * .5, y * .2) * .3), h: 1, n: [-.7, 0] }));
  for (let i = 0; i < 9; i++) { const y = GY - 1 - i * 3, m = 6 + i * 4; p.rect(322 + m, y - 3, 102 - m * 2, 3, (x, j) => ({ c: mul(hex('#5b5570'), j === 0 ? 1.25 : .72 - i * .03), h: 3 - j, gloss: .5 })); }   // 石段

  // --- 部品 ---
  const window_ = (x, y, w, h, col, seed) => {
    p.rect(x - 2, y - 2, w + 4, h + 4, (i, j) => ({ c: mul(hex('#4a4558'), j < 2 ? .6 : 1), h: 2 }));
    p.rect(x, y, w, h, (i, j) => {
      const bar = i === (w >> 1) || j === (h * .45 | 0); if (bar) return { c: hex('#2c2838'), h: 1.5 };
      if (!col) return { c: mul(hex('#2a3350'), .7 + (i + j) % 11 / 18), h: 0, gloss: 1 };
      const blind = seed % 3 === 0 && j % 3 === 0 && j < h * .7 ? .55 : 1, cur = seed % 3 === 1 && (i < 4 || i > w - 5) ? .6 : 1, k = (.95 - j / h * .35) * blind * cur * (.9 + hash(i, j, seed) * .12);
      const sil = seed % 4 === 2 && Math.hypot(i - w * .7, (j - h * .55) * .9) < 3.4 || seed % 4 === 2 && j > h * .7 && Math.abs(i - w * .7) < 5;
      return { c: mul(col, .5), e: mul(col, sil ? .22 : k * .82), h: 0, g: 1 };
    });
    p.rect(x - 3, y + h + 2, w + 6, 3, (i, j) => ({ c: mul(hex('#69627c'), 1.1 - j * .25), h: 4 - j, occ: 1 }));
  };
  const ac = (x, y) => {
    p.rect(x, y, 24, 16, (i, j) => { const d = Math.hypot(i - 9, j - 8), f = d < 6.5; return { c: mul(hex('#a8a7ad'), f ? (d < 1.6 ? .7 : (Math.floor(Math.atan2(j - 8, i - 9) * 2.6 + d * .4) & 1) ? .32 : .46) : .82 + (j < 2 ? .25 : 0) - (i > 17 && j % 3 === 0 ? .3 : 0)), h: f ? 0 : 3 - (i === 0 || i === 23 || j === 0 || j === 15 ? 1.5 : 0), occ: 1 }; });
    p.rect(x + 2, y + 16, 2, 4, { c: hex('#4a4656'), occ: 1 }); p.rect(x + 20, y + 16, 2, 4, { c: hex('#4a4656'), occ: 1 });
  };
  const pipe = (x, y0, y1, w = 4, c = '#6d5a5c') => { p.rect(x, y0, w, y1 - y0, (i, j) => { const u = (i + .5) / w * 2 - 1, jn = j % 44 < 3; return { c: mul(hex(c), (jn ? 1.2 : .95) * (.85 + noise(j * .1, x) * .3)), h: jn ? 4 : 3, n: [u * .8, 0], gloss: .6, front: 1 }; }); };
  const balcony = (x, y, w) => {
    p.rect(x, y, w, 5, (i, j) => ({ c: mul(hex('#7d768c'), 1.15 - j * .13), h: 6 - j, occ: 1 }));
    p.rect(x, y - 20, w, 2, { c: hex('#8b8496'), h: 4, occ: 1 });
    for (let i = 1; i < w; i += 5) p.rect(x + i, y - 18, 1, 18, { c: hex('#77708a'), h: 3, front: 1 });
  };
  const awning = (x, y, w, c1, c2, d = 13) => { for (let j = 0; j < d; j++) { const e = j * .55 | 0; p.rect(x - e, y + j, w + e * 2, 1, i => { const s = Math.floor((i - e) / (w / 12)) & 1; return { c: mul(hex(s ? c1 : c2), 1.05 - j * .02), h: d - j, occ: 1, n: [0, -.4] }; }); } for (let i = -7; i < w + 7; i++) { const s = Math.floor(i / (w / 12)) & 1; p.rect(x + i, y + d, 1, 2 + (((i % 8) + 8) % 8 > 1 && ((i % 8) + 8) % 8 < 6 ? 2 : 0), { c: mul(hex(s ? c1 : c2), .8), h: 2, occ: 1 }); } };
  const lantern = (x, y, g, c = '#ff5a26', r = 7) => { p.rect(x - 3, y - r - 4, 6, 2, { c: hex('#2a2028'), occ: 1 }); p.disc(x, y, r, r + 1.5, (u, v, X, Y) => ({ c: hex('#ffb27a'), e: mul(lerp3(hex(c), hex('#ffd07a'), clamp(.75 - Math.hypot(u, v) * .9)), ((Y - y | 0) % 3 === 0 ? .62 : 1)), occ: 1, g, h: 2 })); p.rect(x - 3, y + r + 1, 6, 2, { c: hex('#2a2028'), occ: 1 }); p.rect(x, y + r + 3, 1, 4, { c: hex('#b33a2a'), front: 1 }); };
  const signFrame = (x, y, w, h, c = '#1b1826') => p.rect(x, y, w, h, (i, j) => { const e = i < 2 || j < 2 || i >= w - 2 || j >= h - 2; return { c: e ? hex('#56506a') : mul(hex(c), .9 + hash(i, j) * .15), h: e ? 4 : 1, front: 1, gloss: e ? .6 : .9 }; });
  const crate = (x, y, w, h, c = '#8a6440') => p.rect(x, y, w, h, (i, j) => { const e = i < 2 || j < 2 || i >= w - 2 || j >= h - 2, d = Math.abs(i / w - j / h) < .09; return { c: mul(hex(c), (e ? 1.15 : d ? 1 : .68) * (.85 + noise(i * .3, j * 1.2, x) * .3)), h: e ? 4 : d ? 3 : 1, occ: 1 }; });

  // 1F: 左の酒場
  const warm = hex('#ffbe6a'), cool = hex('#8fd8ff'), pink = hex('#ff8fc4');
  window_(22, 74, 26, 30, warm, 3); window_(74, 74, 26, 30, null, 1); window_(22, 138, 26, 30, null, 4); window_(74, 138, 26, 30, warm, 6);
  p.rect(10, 226, 104, GY - 226, wood(hex('#8a5a3c'), 8));
  for (const x of [18, 44, 70]) p.rect(x, 240, 22, 60, (i, j) => { const b = i % 7 === 0 || j % 10 === 0; return b ? { c: hex('#4b2f22'), h: 2 } : { c: hex('#77502c'), e: mul(hex('#ffb75e'), .78 - j * .004 + hash(i, j) * .05), g: 1, h: 0 }; });
  for (let i = 0; i < 4; i++) p.rect(14 + i * 21, 232, 19, 20, (a, j) => ({ c: mul(hex('#27406e'), .9 + Math.sin(a * .7 + i) * .16), h: 2 + Math.sin(a * .7 + i), front: 1 }));  // 暖簾
  awning(8, 208, 108, '#a8433f', '#d8c7a4');
  signFrame(104, 116, 30, 74); p.neon(G.酒, 109, 123, 19, 25, hex('#ff3b5c'), 2); p.neon([[[.5, .05], [.12, .55], [.2, .9], [.5, 1], [.8, .9], [.88, .55], [.5, .05]]], 111, 157, 15, 25, hex('#46d9ff'), 3);
  ac(48, 182); pipe(6, 45, 226);

  // 2F: ラーメン屋
  window_(212, 108, 30, 26, cool, 4); window_(262, 108, 30, 26, null, 2); window_(212, 160, 30, 26, warm, 10); window_(262, 160, 30, 26, pink, 7);
  balcony(202, 198, 98);
  p.rect(140, 232, 160, GY - 232, wood(hex('#75452f'), 12));
  p.rect(156, 244, 82, 46, (i, j) => { const shelf = j === 14 || j === 15; const bottle = j > 4 && j < 14 && i % 7 > 1 && i % 7 < 5; const sil = Math.hypot(i - 54, j - 24) < 5 || (j > 28 && Math.abs(i - 54) < 9); const k = .8 - j * .005; return { c: hex('#6b4526'), e: mul(hex('#ffb259'), sil ? .16 : shelf ? .3 : bottle ? .45 : k), g: 1, h: 0 }; });
  p.rect(150, 288, 96, 5, (i, j) => ({ c: mul(hex('#a06a3e'), 1.2 - j * .12), h: 6 - j, occ: 1 })); p.rect(150, 293, 96, GY - 293, (i, j) => ({ c: mul(hex('#7a4a30'), i % 12 === 0 ? .5 : .9), h: i % 12 === 0 ? 0 : 2, front: 1 }));
  for (const x of [168, 192, 216]) { p.rect(x, 303, 11, 3, { c: hex('#a54337'), occ: 1, h: 4 }); p.rect(x + 4, 306, 3, 10, { c: hex('#5c5868'), front: 1 }); }   // 椅子
  p.rect(256, 246, 32, 70, (i, j) => { const b = i < 2 || i > 29 || j < 2 || i === 16 || j === 40; return b ? { c: hex('#4e3022'), h: 2 } : { c: hex('#6b4a30'), e: mul(hex('#ffc06e'), .56 - j * .004), g: 1, h: 0 }; });
  for (let i = 0; i < 5; i++) p.rect(156 + i * 17, 240, 16, 15, (a, j) => ({ c: mul(hex('#b23a34'), .9 + Math.sin(a * .8 + i) * .14), h: 2 + Math.sin(a * .8 + i), front: 1 }));
  awning(144, 218, 150, '#c24a35', '#e3cda4');
  signFrame(150, 96, 34, 118); [...'ラーメン'].forEach((c, i) => p.neon(G[c], 157, 102 + i * 27, 19, 21, hex(i & 1 ? '#ffb02e' : '#ff8a1e'), 4));
  lantern(142, 252, 5); lantern(304, 252, 6); lantern(250, 250, 5, '#ff4a2a', 5);

  // 路地の上の提灯の列と電線
  p.cable(300, 120, 446, 132, 16, { c: hex('#14101e'), front: 1 }); p.cable(300, 102, 446, 96, 22, { c: hex('#14101e') }); p.cable(126, 62, 446, 84, 26, { c: hex('#14101e') });
  for (let i = 1; i < 6; i++) { const t = i / 6, x = mix(300, 446, t), y = mix(120, 132, t) + 16 * 4 * t * (1 - t); lantern(Math.round(x), Math.round(y) + 13, i & 1 ? 7 : 8, i & 1 ? '#ff6a2c' : '#ffa63c', 5); }
  // 小さな鳥居と石灯籠 (奥)
  const red = hex('#b4392f'); p.rect(338, 232, 70, 5, (i, j) => ({ c: mul(red, 1.1 - j * .1), h: 5 - j, occ: 1 })); p.rect(344, 244, 58, 3, { c: mul(red, .9), h: 3, occ: 1 }); p.rect(350, 237, 5, 52, i => ({ c: red, h: 3, n: [(i - 2) * .35, 0], front: 1 })); p.rect(391, 237, 5, 52, i => ({ c: red, h: 3, n: [(i - 2) * .35, 0], front: 1 }));

  // 3F: BAR
  window_(462, 88, 24, 28, null, 5); window_(504, 88, 24, 28, pink, 9); window_(546, 88, 24, 28, cool, 6);
  balcony(500, 146, 82); ac(548, 126);
  signFrame(456, 158, 78, 38); [...'BAR'].forEach((c, i) => p.neon(G[c], 465 + i * 22, 165, 15, 22, hex('#ff2fa8'), 9));
  p.neon([[[0, 0], [1, 0], [.5, .5], [0, 0]], [[.5, .5], [.5, 1]], [[.2, 1], [.8, 1]], [[.62, -.1], [.9, -.45]]], 547, 172, 22, 26, hex('#38f0c8'), 10);
  p.rect(462, 230, 40, GY - 230, (i, j) => { const e = i < 3 || i > 36 || j < 3; const w = i > 9 && i < 31 && j > 10 && j < 40; return e ? { c: hex('#5b4a78'), h: 4 } : w ? { c: hex('#402348'), e: mul(hex('#c65cff'), .5 + .2 * Math.sin(i * .5)), g: 1, h: 0 } : { c: mul(hex('#3a2c50'), i % 9 === 0 ? .7 : 1), h: 2, gloss: .8 }; });
  p.rect(498, 272, 2, 10, { c: hex('#d8b46a'), h: 4 });
  p.rect(518, 236, 58, 48, (i, j) => { const e = i < 2 || i > 55 || j < 2 || j > 45; const sh = j === 24 || j === 25, bt = i % 6 > 1 && i % 6 < 5 && ((j > 10 && j < 24) || (j > 32 && j < 46)); const hues = [hex('#ff70b0'), hex('#68d8ff'), hex('#ffd070'), hex('#98ff9c')]; return e ? { c: hex('#5b4a78'), h: 3 } : { c: hex('#37264a'), e: sh ? mul(hex('#a05cff'), .7) : bt ? mul(hues[(i / 6 | 0) % 4], .62) : mul(hex('#6a2c9a'), .42), g: 1, h: 0 }; });
  awning(456, 212, 124, '#3a3568', '#7a5aa8', 11); pipe(576, 70, 316, 4, '#5f6478');

  // 4F: 光の看板と自販機
  window_(602, 134, 28, 24, cool, 12); window_(656, 134, 28, 24, warm, 7);
  signFrame(596, 170, 36, 36); p.neon(G.光, 602, 176, 23, 22, hex('#4fd2ff'), 11);
  balcony(642, 200, 66);
  p.rect(664, 184, 14, 14, { c: hex('#7a5a44'), occ: 1, h: 3 }); p.disc(671, 180, 11, 8, (u, v, x, y) => hash(x, y) > .25 ? { c: mul(hex('#4f8a55'), .7 + hash(x, y, 2) * .6), occ: 1, h: 3 * (1 - u * u - v * v) } : null);
  const vend = (x, y, body, g, tint) => {
    p.rect(x, y, 34, 72, (i, j) => { const e = i < 2 || i > 31 || j < 2; return { c: mul(hex(body), e ? 1.15 : .9), h: e ? 2 : 4, front: 1, gloss: .7 }; }); p.rect(x - 1, y - 3, 36, 3, { c: mul(hex(body), .7), occ: 1, h: 3 });
    p.rect(x + 3, y + 5, 28, 38, (i, j) => { const row = j % 12, can = row > 2 && row < 10 && i % 5 > 0 && i % 5 < 4, h = [hex('#ff5d5d'), hex('#5dc8ff'), hex('#ffd95d'), hex('#7dff9a'), hex('#ffffff')][hash(i / 5 | 0, j / 12 | 0, g) * 5 | 0]; return { c: hex('#dfefff'), e: can ? mul(h, .5) : row >= 10 ? mul(tint, .35) : tint, occ: 1, g, h: 1 }; });
    p.rect(x + 3, y + 46, 18, 7, { c: hex('#2c3142'), h: 1 }); p.rect(x + 24, y + 46, 6, 3, { c: [.2, .5, .3], e: hex('#4dff9a'), occ: 1, g, h: 2 }); p.rect(x + 5, y + 57, 24, 9, { c: hex('#1b1e2c'), h: 0, gloss: .9 });
  };
  vend(596, 243, '#c23c42', 12, hex('#dff2ff')); vend(634, 243, '#3a62b0', 13, hex('#c8fff0'));
  p.rect(586, 226, 122, 6, (i, j) => ({ c: mul(hex('#8b93a4'), 1.1 - j * .1), h: 6 - j, occ: 1 }));

  // --- 地面 ---
  p.rect(0, GY, W, H - GY, (x, j) => {
    const y = j + GY, d = j / (H - GY); if (j < 4) return { c: mul(hex('#8a8698'), j === 0 ? 1.15 : .7 + (x % 40 === 0 ? -.3 : 0)), h: 4 - j, gloss: .35 };
    const n = fbm(x * .035, y * .11, 21), pud = smooth(.50, .56, n), gr = hash(x, y, 6);
    const row = Math.floor(Math.pow(d, .7) * 7), of = row & 1 ? 14 : 0, jx = (x + of + (x - W / 2) * d * .15) % 28, jo = Math.abs(Math.pow(d, .7) * 7 % 1) < .09 || Math.abs(jx) < 1.2;
    const c = mul(hex('#565468'), (jo ? .55 : .78 + hash(Math.floor((x + of) / 28), row, 3) * .25) + (gr - .5) * .13);
    return { c: lerp3(c, hex('#20212f'), pud * .72), h: pud > .5 ? 0 : (jo ? 0 : 1) + gr * .3, gloss: mix(jo ? .22 : .40, .97, pud) };
  });
  p.disc(410, 352, 21, 6, (u, v, x, y) => ({ c: mul(hex('#6a6878'), (x + y * 2) % 5 < 2 ? .6 : 1), h: 1, gloss: .55 }));

  // --- 手前の小物 ---
  crate(20, 294, 26, 24); crate(48, 298, 22, 20, '#7a5a44'); crate(28, 274, 22, 20, '#96704a');
  p.rect(112, 288, 16, 30, (i, j) => ({ c: mul(hex('#5d7a8c'), (j % 9 < 2 ? 1.25 : .9)), h: 4, n: [((i + .5) / 8 - 1) * .8, 0], occ: 1, gloss: .5 }));
  p.rect(530, 292, 18, 26, (i, j) => ({ c: mul(hex('#4f6a58'), j < 3 ? 1.3 : i % 4 === 0 ? .7 : .95), h: 4, n: [((i + .5) / 9 - 1) * .7, 0], occ: 1 }));
  crate(676, 296, 26, 22, '#6e5c80');
  // 立て看板
  p.poly([[316, 286], [338, 286], [341, 318], [313, 318]], (x, y) => { const e = y < 289 || y > 314 || x < 318 || x > 336; return e ? { c: hex('#8a5c3c'), occ: 1, h: 3 } : { c: hex('#2a3a34'), h: 1, front: 1 }; });
  p.line(321, 294, 332, 294, { c: hex('#ffe9b0') }); p.line(321, 299, 329, 299, { c: hex('#ff9db0') }); p.line(321, 304, 333, 304, { c: hex('#b0f0ff') }); p.line(321, 309, 327, 309, { c: hex('#ffe9b0') });

  p.ao(6, .75);
  return p.bake(.42);
}

// グループごとの基準の明るさ
const BASE = [1, 1.15, 5.2, 5.0, 6.2, 4.6, 4.6, 4.2, 4.2, 5.8, 5.0, 5.6, 1.7, 1.6, 1, 1];

export const alley = {
  id: 'alley', build: buildAlley,
  params: { fog: .013, bounce: .8, gain: 2.2, mist: .11, rain: .8, bloom: .13, exposure: 1.0, normal: .8, reflect: .8, ambient: 1, sky: 1 },
  sky: [.045, .05, .12], side: [0, 0, 0], ambColor: [.020, .022, .045], mistColor: [.9, .95, 1.1], mirrorY: GY, stretch: 1.9, vignette: .55, emiShow: .62,
  lamps: [], pointer: { color: [1, .62, .28], power: 7, r: 3 },
  // クリックで点けたり消したりできる看板
  switches: [[104, 116, 30, 36, 2], [104, 154, 30, 36, 3], [150, 96, 34, 118, 4], [134, 240, 16, 24, 5], [296, 240, 16, 24, 6], [308, 130, 130, 48, 7, 8], [456, 158, 78, 38, 9], [542, 158, 32, 44, 10], [596, 170, 36, 36, 11], [596, 240, 34, 72, 12], [634, 240, 34, 72, 13]],
  groups(t, on, out) {
    for (let i = 0; i < 16; i++) out[i] = BASE[i] * on[i];
    const n = noise(t * 9, 3), f = noise(t * 1.3, 8);
    if (f > .66) out[9] *= n > .42 ? 1 : .18;                                // BAR は接触不良
    out[4] *= .94 + .06 * Math.sin(t * 40); out[5] *= .9 + .2 * noise(t * 3, 1); out[6] *= .9 + .2 * noise(t * 3, 2); out[7] *= .9 + .2 * noise(t * 2.4, 4); out[8] *= .9 + .2 * noise(t * 2.4, 5);
    out[10] *= .75 + .25 * Math.sin(t * 2.2);
  },
  actors(t, st) {
    const span = W + 60, a = (t * 24 + 330) % (span * 2), r = a > span, x = r ? span * 2 - a - 40 : a - 40;
    st.sprites.push({ src: SRC.walker(Math.floor(t * 8)), x, y: 296, flip: r, power: 5 });
    st.sprites.push({ src: SRC.cat(t % 5 > 4.8 ? 3 : Math.floor(t * 2.5) % 3), x: 27, y: 256, power: 1.6 });
  },
};
