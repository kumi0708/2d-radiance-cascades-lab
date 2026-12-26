// ============================================================================
// アプリ本体: 入力、UI、フレームループ
// ============================================================================
import { Renderer, W, H } from './renderer.js';
import { buildAtlas } from './scenes/sprites.js';
import { alley } from './scenes/alley.js';
import { cave } from './scenes/cave.js';
import { lab } from './scenes/lab.js';
import { T } from './i18n.js';
import { drawProbes } from './overlay.js';

const $ = s => document.querySelector(s), q = new URLSearchParams(location.search);
const SCENES = { alley, cave, lab }, cache = {};
const COLORS = ['#ff9d42', '#ff3d5a', '#ff4fc0', '#9a62ff', '#3f8cff', '#38e6ff', '#48f08a', '#fff0d8'];
const lin = h => [1, 3, 5].map(i => Math.pow(parseInt(h.slice(i, i + 2), 16) / 255, 2.2));
const PARAMS = { light: { fog: [0, .05, .0005], bounce: [0, 1.2, .01], gain: [0, 5, .05], sky: [0, 6, .05] }, look: { normal: [0, 1.5, .01], mist: [0, .6, .005], rain: [0, 1.5, .01], reflect: [0, 1, .01], bloom: [0, .4, .005], exposure: [.3, 2.5, .01] } };

const st = {
  scene: null, view: +(q.get('view') || 0), level: +(q.get('level') || 0), mask: 255, fix: true, occlusion: true, tool: 'hand', color: 0, follow: true,
  probes: q.has('probes'), splitOn: false, splitPos: .5, split: 0, paused: false, time: q.has('t') ? +q.get('t') : 12, groups: new Float32Array(16), on: new Float32Array(16).fill(1),
  sprites: [], orbs: [], lamps: [], pointer: { x: 352, y: 200, seen: false }, paintPower: 5, viewRect: [0, 0, W, H], freeze: false, params: {}, maskLevel: -1,
};
let lang = q.get('lang') || (navigator.language.startsWith('ja') ? 'ja' : 'en'), t = T[lang], R, note = '', refErr = null, userScale = false;
if (q.has('t')) st.paused = true;
if (q.get('ui') === '0') document.body.classList.add('noui');
if (!q.has('panel')) document.body.classList.add('closed');

try { R = new Renderer($('#view')); } catch (e) {
  console.error(e); const f = $('#fatal'); f.hidden = false; $('#ui').hidden = true; f.textContent = t.err[e.message] || t.err.webgl2; throw e;
}
R.loadAtlas(buildAtlas());

function setScene(id) {
  const s = SCENES[id] || alley; st.scene = s; st.params = { ...s.params }; st.on.fill(1); st.lamps = s.lamps.map(l => ({ ...l }));
  R.loadArt(cache[s.id] ||= s.build()); resetRef(); note = ''; buildUI();
}
function resetRef() { R.refN = 0; refErr = null; st.freeze = false; }
function setView(v) { st.view = v; st.mask = v === 7 && st.maskLevel >= 0 ? 1 << st.maskLevel : 255; resetRef(); note = ''; buildUI(); }

// --- フレーム -----------------------------------------------------------------
function resize() {
  const c = $('#view'), d = Math.min(devicePixelRatio || 1, 2), w = Math.round(innerWidth * d), h = Math.round(innerHeight * d);
  for (const x of [c, $('#overlay')]) if (x.width !== w || x.height !== h) { x.width = w; x.height = h; }
  const a = w / h, cover = a > 1.5 && a < 2.2, k = cover ? Math.max(w / W, h / H) : Math.min(w / W, h / H), vw = W * k, vh = H * k;
  st.viewRect = [(w - vw) / 2, a < 1 ? (h - vh) * .3 : (h - vh) / 2, vw, vh];
}
const toArt = (cx, cy) => { const d = $('#view').width / innerWidth, [x, y, w, h] = st.viewRect; return [(cx * d - x) / w * W, (cy * d - y) / h * H]; };

function frameState() {
  const s = st.scene, p = st.params, now = st.time; st.sprites = []; st.orbs = [];
  s.groups(now, st.on, st.groups); s.actors(now, st);
  for (const l of st.lamps) st.orbs.push(l);
  if (!st.pointer.seen) { st.pointer.x = W * (.5 + .36 * Math.sin(now * .23 + .4)); st.pointer.y = H * (.55 + .2 * Math.sin(now * .41)); }
  if (st.follow && st.tool === 'hand') st.orbs.push({ ...s.pointer, x: st.pointer.x, y: st.pointer.y });
  const split = st.view && st.splitOn ? st.splitPos * R.canvas.width : 0;
  return { ...st, ...p, split, sky: s.sky.map(v => v * p.sky), side: s.side, ambColor: s.ambColor, mistColor: s.mistColor, mirrorY: s.mirrorY, stretch: s.stretch, vignette: s.vignette, emiShow: s.emiShow };
}
function renderFrame() {
  resize(); R.render(frameState());
  const ctx = $('#overlay').getContext('2d'); ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  if (st.probes) drawProbes(ctx, st, R.C, R.lscale);
  if (st.view === 8) {
    st.freeze = true;
    if (R.refN * 16 >= 1024 && refErr === null) { refErr = R.measureError(); caption(); } else if (refErr === null) caption();
  }
}
let last = 0, fps = 60, slow = 0, tick = 0;
function loop(ts) {
  const dt = Math.min(.1, (ts - last) / 1000 || .016); last = ts;
  if (!st.paused && st.view !== 8) st.time += dt;
  renderFrame(); fps += (1 / dt - fps) * .05;
  if (!userScale && R.lscale === 1 && st.view !== 8 && !document.hidden && ts > 3000) { slow = fps < 42 ? slow + 1 : 0; if (slow > 60) { R.setLightScale(2); note = t.lowres; buildUI(); } }
  if (++tick % 20 === 0) $('#stats').textContent = `${fps.toFixed(0)} fps  ${R.lw}×${R.lh}  C0–C${R.C - 1}  ${R.passes} passes`;
  requestAnimationFrame(loop);
}

// --- 操作 --------------------------------------------------------------------
const stage = $('#stage'); let drag = null;
const lampAt = (x, y) => { let b = null, bd = 14; for (const l of st.lamps) { const d = Math.hypot(l.x - x, l.y - y); if (d < Math.max(bd, l.r + 5)) { b = l; bd = d; } } return b; };
const paint = (a, b) => { const c = lin(COLORS[st.color]).map(v => Math.pow(v, 1 / 2.2)); if (st.tool === 'light') R.brush(...a, ...b, 1.6, [...c, 1]); else if (st.tool === 'wall') R.brush(...a, ...b, 4.5, [0, 0, 0, .5]); else R.brush(...a, ...b, 11, [0, 0, 0, 0]); };
stage.addEventListener('pointermove', e => {
  if (e.target.id === 'split' || st.view === 8) return; const [x, y] = toArt(e.clientX, e.clientY);
  if (drag?.paint) paint([drag.x, drag.y].map(Math.round), [x, y].map(Math.round));
  if (drag) { drag.moved ||= Math.hypot(e.clientX - drag.cx, e.clientY - drag.cy) > 5; if (drag.lamp) { drag.lamp.x = x; drag.lamp.y = y; } drag.x = x; drag.y = y; }
  st.pointer.x = x; st.pointer.y = y; st.pointer.seen = true;
  const sw = st.tool === 'hand' && (lampAt(x, y) || hit(x, y)); stage.style.cursor = sw ? 'pointer' : '';
});
const hit = (x, y) => st.scene.switches.find(s => x >= s[0] && y >= s[1] && x < s[0] + s[2] && y < s[1] + s[3]);
stage.addEventListener('pointerdown', e => {
  if (e.target.id === 'split' || e.button || st.view === 8) return; stage.setPointerCapture(e.pointerId); const [x, y] = toArt(e.clientX, e.clientY);
  st.pointer.x = x; st.pointer.y = y; st.pointer.seen = true; drag = { x, y, cx: e.clientX, cy: e.clientY };
  if (st.tool === 'hand') drag.lamp = lampAt(x, y);
  else if (st.tool === 'lamp') { drag.lamp = lampAt(x, y); if (!drag.lamp) { drag.lamp = { x, y, r: 4, color: lin(COLORS[st.color]), power: 8 }; st.lamps.push(drag.lamp); if (st.lamps.length > 24) st.lamps.shift(); } }
  else { drag.paint = true; paint([x, y].map(Math.round), [x, y].map(Math.round)); if (st.tool === 'erase') st.lamps = st.lamps.filter(l => l !== lampAt(x, y)); }
});
addEventListener('pointerup', () => {
  if (drag && !drag.moved && !drag.lamp && st.tool === 'hand') { const s = hit(drag.x, drag.y); if (s) for (const g of s.slice(4)) st.on[g] = st.on[g] ? 0 : 1; }
  drag = null;
});
addEventListener('pointercancel', () => { drag = null; });
const sp = $('#split'); sp.addEventListener('pointerdown', e => { sp.setPointerCapture(e.pointerId); sp.dataset.d = 1; }); sp.addEventListener('pointerup', () => { delete sp.dataset.d; });
sp.addEventListener('pointermove', e => { if (sp.dataset.d) moveSplit(e.clientX / innerWidth); });
sp.addEventListener('keydown', e => { const d = { ArrowLeft: -.02, ArrowRight: .02 }[e.key]; if (d) moveSplit(st.splitPos + d); });
const moveSplit = v => { st.splitPos = Math.min(.97, Math.max(.03, v)); sp.style.left = st.splitPos * 100 + '%'; sp.setAttribute('aria-valuenow', Math.round(st.splitPos * 100)); };
addEventListener('keydown', e => {
  if (e.target.matches('input') || e.metaKey || e.ctrlKey) return; const k = e.key.toLowerCase(), tools = Object.keys(t.tools);
  if (k === 'h') document.body.classList.toggle('noui'); else if (k === 'p') { st.paused = !st.paused; buildUI(); } else if (k >= '1' && k <= '5') { st.tool = tools[k - 1]; buildUI(); }
});

// --- UI ----------------------------------------------------------------------
const ICON = {
  hand: 'M3 1h2v8h2V7h2v1h2v1h2v4h-1v2H5v-2H4v-2H3z', lamp: 'M5 1h6v1h1v7h-1v1H5V9H4V2h1zM6 11h4v1H6zM6 13h4v1H6z', light: 'M11 1h3v3h-1v2h-1v1h-1v1h-1v1H8v2H7v2H5v1H2v-3h1V9h2V8h1V6h2V5h1V4h1V3h1z', wall: 'M1 3h6v3H1zM9 3h6v3H9zM1 11h6v3H1zM9 11h6v3H9zM4 7h8v3H4zM1 7h2v3H1zM13 7h2v3h-2z', erase: 'M8 2h3v1h1v1h1v1h1v3h-1v1h-1v1h-1v1h-1v1H9v1H5v-1H4v-1H3v-1H2V8h1V7h1V6h1V5h1V4h1V3h1zM5 8v2h1v1h2v-1H7V9H6V8z',
};
const el = (tag, o = {}, ...kids) => { const n = document.createElement(tag); for (const k in o) k in n ? n[k] = o[k] : n.setAttribute(k, o[k]); n.append(...kids); return n; };
const btn = (label, on, fn, html) => { const b = el('button', { onclick: fn }); if (on !== null) b.setAttribute('aria-pressed', !!on); html ? b.innerHTML = html : b.textContent = label; return b; };
const seg = items => el('div', { className: 'seg' }, ...items.map(([l, on, fn]) => btn(l, on, fn)));
const chk = (label, on, fn) => el('label', { className: 'chk' }, el('input', { type: 'checkbox', checked: on, onchange: e => fn(e.target.checked) }), label);

let capTimer;
function caption() {
  // シーンの案内は数秒で引っ込める。パスの説明は出したままにする
  clearTimeout(capTimer); $('#caption').hidden = false; if (!st.view) capTimer = setTimeout(() => { $('#caption').hidden = true; }, 9000);
  const [h, p] = st.view ? t.views[st.view] : t.hint[st.scene.id];
  const extra = st.view === 8 ? (refErr === null ? t.refRun(R.refN * 16) : t.refDone((refErr * 100).toFixed(1))) : note;
  $('#caption').replaceChildren(el('h2', { textContent: h }), el('p', { textContent: p }), ...(extra ? [el('p', { textContent: extra, style: 'color:var(--lamp)' })] : []));
}
function buildUI() {
  document.documentElement.lang = lang;
  $('#scenes').replaceChildren(...Object.keys(SCENES).map(id => btn(t.scenes[id], st.scene.id === id, () => setScene(id))));
  $('#tools').replaceChildren(...Object.keys(t.tools).map((k, i) => { const b = btn('', st.tool === k, () => { st.tool = k; buildUI(); }, `<svg viewBox="0 0 16 16"><path fill-rule="evenodd" d="${ICON[k]}"/></svg><span>${t.tools[k]}</span>`); b.title = `${t.tools[k]} (${i + 1})`; b.setAttribute('aria-label', t.tools[k]); return b; }));
  const col = $('#colors'); col.hidden = !['lamp', 'light'].includes(st.tool);
  col.replaceChildren(...COLORS.map((c, i) => { const b = btn('', st.color === i, () => { st.color = i; buildUI(); }); b.style.setProperty('--c', c); b.setAttribute('aria-label', c); return b; }));
  const closed = document.body.classList.contains('closed'), pt = $('#panelToggle'); pt.textContent = t.panel[closed ? 1 : 0]; pt.setAttribute('aria-expanded', !closed);
  sp.hidden = !(st.view && st.splitOn); moveSplit(st.splitPos);
  const row = (k, [a, b, s]) => { const o = el('output', { textContent: st.params[k] }); return el('label', { className: 'row' }, t.params[k], o, el('input', { type: 'range', min: a, max: b, step: s, value: st.params[k], oninput: e => { st.params[k] = +e.target.value; o.textContent = +e.target.value; if (st.view === 8) resetRef(); } })); };
  const h3 = x => el('h3', { textContent: x }), order = [0, 1, 3, 2, 4, 5, 6, 7, 8], panel = $('#panel'), top = panel.scrollTop;
  const lv = Array.from({ length: R.C }, (_, i) => i);
  panel.replaceChildren(
    h3(t.view), el('div', { className: 'views' }, ...order.map((v, i) => btn('', st.view === v, () => setView(v), `<small>${i}</small>${t.views[v][0]}`))),
    ...(st.view === 6 ? [seg(lv.map(i => ['C' + i, st.level === i, () => { st.level = i; buildUI(); }]))] : []),
    ...(st.view === 7 ? [seg([-1, ...lv].map(i => [i < 0 ? t.all : 'C' + i, st.maskLevel === i, () => { st.maskLevel = i; setView(7); }]))] : []),
    ...(st.view ? [chk(t.split, st.splitOn, v => { st.splitOn = v; buildUI(); })] : []), chk(t.probes, st.probes, v => { st.probes = v; }),
    h3(t.light), ...Object.entries(PARAMS.light).map(e => row(...e)), chk(t.follow, st.follow, v => { st.follow = v; }), chk(t.occ, st.occlusion, v => { st.occlusion = v; resetRef(); }),
    h3(t.calc), seg([[t.full, R.lscale === 1, () => scale(1)], [t.half, R.lscale === 2, () => scale(2)]]), chk(t.fix, st.fix, v => { st.fix = v; resetRef(); }),
    h3(t.look), ...Object.entries(PARAMS.look).map(e => row(...e)),
    h3(t.etc), el('div', { className: 'acts' }, btn(t.clear, null, () => { R.clearPaint(); st.lamps = st.scene.lamps.map(l => ({ ...l })); }), btn(t.reset, null, () => { st.params = { ...st.scene.params }; resetRef(); buildUI(); }), btn(st.paused ? t.play : t.pause, null, () => { st.paused = !st.paused; buildUI(); }), btn(t.hide, null, () => document.body.classList.add('noui')), btn(t.lang, null, () => { lang = lang === 'ja' ? 'en' : 'ja'; t = T[lang]; note = ''; buildUI(); }), el('a', { href: 'https://github.com/kumi0708/2d-radiance-cascades-lab', textContent: 'GitHub' })),
  );
  panel.scrollTop = top; caption();
}
const scale = s => { userScale = true; note = ''; R.setLightScale(s); resetRef(); buildUI(); };
$('#panelToggle').onclick = () => { document.body.classList.toggle('closed'); buildUI(); };

setScene(q.get('scene') || 'alley');
// 撮影・検証用のフック
window.rclab = { st, R, setScene, setView, renderFrame, scale, buildUI, moveSplit };
if (!q.has('manual')) requestAnimationFrame(loop);
