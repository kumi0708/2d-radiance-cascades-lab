// プローブとレイの重ね描き: カーソル位置で各カスケードの配置を見せる
export const LEVEL_COLORS = ['#ff5d6c', '#ffa53d', '#ffe75a', '#5df08a', '#4fc8ff', '#b98aff'];

export function drawProbes(ctx, st, C, lscale) {
  const { viewRect: [vx, vy, vw], pointer } = st, k = vw / 704 * lscale, px = pointer.x / lscale, py = pointer.y / lscale;
  const X = x => vx + x * k, Y = y => vy + y * k, lw = Math.max(1, k * .45);
  ctx.lineCap = 'butt';
  for (let i = C - 1; i >= 0; i--) {
    const sp = 1 << i, N = 4 << (2 * i), a = ((1 << 2 * i) - 1) / 3, b = ((1 << 2 * i + 2) - 1) / 3;
    const cx = (Math.floor(px / sp) + .5) * sp, cy = (Math.floor(py / sp) + .5) * sp;
    ctx.strokeStyle = LEVEL_COLORS[i]; ctx.fillStyle = LEVEL_COLORS[i]; ctx.globalAlpha = i > 3 ? .3 : .85; ctx.lineWidth = lw * (i > 3 ? .6 : 1);
    ctx.beginPath();
    for (let r = 0; r < N; r += i > 3 ? 4 : 1) { const t = (r + .5) / N * Math.PI * 2, c = Math.cos(t), s = Math.sin(t); ctx.moveTo(X(cx + c * a), Y(cy + s * a)); ctx.lineTo(X(cx + c * b), Y(cy + s * b)); }
    ctx.stroke();
    if (i >= 3) {   // 粗い段のプローブ格子
      ctx.globalAlpha = .85; const R = [0, 0, 0, 9, 9, 7][i] * sp;
      for (let y = cy - R; y <= cy + R; y += sp) for (let x = cx - R; x <= cx + R; x += sp) { const d = Math.hypot(x - cx, y - cy); if (d > R) continue; const s = Math.max(2, k * (.5 + i * .35)); ctx.fillRect(X(x) - s / 2, Y(y) - s / 2, s, s); }
    }
  }
  ctx.globalAlpha = 1;
}
