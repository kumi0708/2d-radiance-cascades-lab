// 動くスプライト (傘の通行人・猫・探検家) のアトラス
import { Painter, hex, mul } from '../painter.js';

const FRAMES = 6, CW = 32, CH = 44;
export const SRC = {
  walker: i => [(i % FRAMES) * CW, 0, CW, CH],
  explorer: i => [(i % FRAMES) * CW, 44, CW, CH],
  cat: i => [(i % 4) * 24, 88, 24, 18],
};

export function buildAtlas() {
  const p = new Painter(192, 112); p.atlas = true;
  const solid = (c, h = 1) => ({ c, occ: 1, h });
  for (let f = 0; f < FRAMES; f++) {
    const a = f / FRAMES * Math.PI * 2, bob = Math.abs(Math.sin(a)) > .6 ? 1 : 0;
    const legs = (ox, oy, c, boot) => {
      for (const s of [-1, 1]) {
        const sw = Math.sin(a) * s, lift = Math.max(0, Math.cos(a) * s) * 2;
        const m = solid(mul(c, s < 0 ? .7 : 1)), x = ox + sw * 4, y = oy + 9 - lift;
        p.line(ox, oy, ox + sw * 2 + .5, oy + 4, m, 3); p.line(ox + sw * 2 + .5, oy + 4, x, y, m, 2);
        p.rect(Math.round(x) - 1, Math.round(y), 4, 2, solid(mul(boot, s < 0 ? .7 : 1)));
      }
    };
    { // 傘の通行人
      const x = f * CW, y = bob, coat = hex('#c9a24a'), dk = hex('#8c6a34'), skin = hex('#d9a488'), hair = hex('#33262e');
      legs(x + 15, 32, hex('#3a3f5c'), hex('#7c3b36'));
      p.poly([[x + 11, y + 20], [x + 19, y + 20], [x + 21, y + 34], [x + 9, y + 34]], (X, Y) => solid(X < x + 13 ? dk : X > x + 18 ? hex('#e2bf68') : coat, 3 - Math.abs(X - x - 15) * .4));
      p.rect(x + 12, y + 12, 7, 8, solid(skin, 2)); p.rect(x + 11, y + 11, 8, 4, solid(hair, 3)); p.rect(x + 11, y + 14, 3, 6, solid(hair, 3)); p.px(x + 17, y + 16, solid(hex('#1d1720')));
      p.rect(x + 11, y + 19, 9, 2, solid(hex('#b8434f'), 3));
      p.line(x + 17, y + 24, x + 21, y + 22, solid(dk), 2); p.line(x + 21, y + 6, x + 21, y + 26, solid(hex('#6c7488')));
      // LED の縁取りがある傘
      for (let X = -13; X <= 13; X++) { const t = X / 13.5, top = Math.round(10 - Math.sqrt(1 - t * t) * 8); for (let Y = top; Y < 10; Y++) p.px(x + 17 + X, y + Y, solid(hex(Math.abs(X + 7) < 4 || Math.abs(X - 6) < 4 ? '#5a7fb0' : '#41618f'), (10 - Y) * .5)); }
      for (let X = -13; X <= 13; X++) p.px(x + 17 + X, y + 10, { c: [.8, 1, 1], e: hex('#4fe6ff'), occ: 1 });
    }
    { // ランタンを持つ探検家
      const x = f * CW, y = 44 + bob, cl = hex('#7a4a3a'), hat = hex('#b08a54');
      legs(x + 14, 76, hex('#54483e'), hex('#3c2c26'));
      p.rect(x + 6, y + 20, 5, 11, solid(hex('#5d6b48'), 3)); p.poly([[x + 10, y + 19], [x + 18, y + 19], [x + 19, y + 33], [x + 9, y + 33]], X => solid(X > x + 16 ? hex('#9a6248') : cl, 3 - Math.abs(X - x - 14) * .4));
      p.rect(x + 11, y + 12, 7, 7, solid(hex('#d9a488'), 2)); p.rect(x + 8, y + 11, 13, 2, solid(hat, 3)); p.rect(x + 11, y + 7, 7, 4, solid(mul(hat, .85), 4)); p.rect(x + 11, y + 10, 7, 1, solid(hex('#5a3527'), 4)); p.px(x + 16, y + 15, solid(hex('#1d1720')));
      p.line(x + 16, y + 22, x + 24, y + 20, solid(mul(cl, .8)), 2); p.line(x + 24, y + 20, x + 24, y + 23, solid(hex('#77705f')));
      p.rect(x + 22, y + 23, 5, 1, solid(hex('#77705f'))); p.rect(x + 22, y + 24, 5, 5, { c: [1, .9, .7], e: hex('#ffb04a'), occ: 1 }); p.rect(x + 22, y + 29, 5, 1, solid(hex('#77705f')));
    }
  }
  for (let f = 0; f < 4; f++) { // 猫
    const x = f * 24, y = 88, c = hex('#3c3a4a'), m = solid(c, 2), t = [0, 1, 2, 1][f];
    p.disc(x + 11, y + 13, 5, 5, m); p.rect(x + 13, y + 9, 3, 9, m); p.disc(x + 15, y + 6.5, 4, 3.5, solid(c, 3)); p.poly([[x + 11, y + 5], [x + 12, y], [x + 15, y + 4]], m); p.poly([[x + 15, y + 4], [x + 18, y], [x + 19, y + 5]], m);
    p.rect(x + 7, y + 16, 10, 2, m); p.line(x + 7, y + 16, x + 3, y + 14 - t, m, 2); p.line(x + 3, y + 14 - t, x + 2 + t, y + 8 - t, m, 2);
    if (f !== 3) { p.px(x + 14, y + 6, { c: [1, 1, .6], e: hex('#ffe45a'), occ: 1 }); p.px(x + 17, y + 6, { c: [1, 1, .6], e: hex('#ffe45a'), occ: 1 }); }
  }
  return p.bake(.5);
}
