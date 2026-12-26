// ============================================================================
// WebGL2 レンダラー: Radiance Cascades のパスを順に実行する
// ============================================================================
import * as S from './shaders.js';

export const W = 704, H = 384;        // アートの解像度 (2^(C-1)=32 の倍数)

/** カスケード数: 最上位の区間が画面の対角線を超えるまで重ねる */
export const cascadeCount = (w, h) => Math.ceil(Math.log(3 * Math.hypot(w, h) + 1) / Math.log(4));

export class Renderer {
  constructor(canvas) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    if (!gl) throw new Error('webgl2');
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('float');
    this.gl = gl; this.canvas = canvas;
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.bindVertexArray(gl.createVertexArray());
    this.passes = 0;

    const f = (fs, vs = S.VS_FULL) => this.program(vs, fs);
    this.p = {
      compose: f(S.FS_COMPOSE), brush: f(S.FS_BRUSH), sprite: f(S.FS_SPRITE, S.VS_QUAD), orb: f(S.FS_ORB, S.VS_QUAD),
      scene: f(S.FS_LIGHTSCENE), seed: f(S.FS_SEED), jfa: f(S.FS_JFA), dist: f(S.FS_DIST), cascade: f(S.FS_CASCADE),
      split: f(S.FS_SPLIT), surface: f(S.FS_SURFACE), lit: f(S.FS_LIT), reflect: f(S.FS_REFLECT),
      down: f(S.FS_DOWN), up: f(S.FS_UP), final: f(S.FS_FINAL), ref: f(S.FS_REFERENCE),
    };

    // アート解像度のバッファ
    this.gbuf = this.target(W, H, [gl.RGBA16F, gl.RGBA16F, gl.RGBA8]);
    this.paint = this.target(W, H, [gl.RGBA8]);
    this.lit = this.target(W, H, [gl.RGBA16F], true);
    this.litR = this.target(W, H, [gl.RGBA16F], true);
    this.bloom = []; this.bloomUp = [];
    for (let i = 1; i <= 6; i++) {
      const w = Math.max(1, W >> i), h = Math.max(1, H >> i);
      this.bloom.push(this.target(w, h, [gl.RGBA16F], true));
      this.bloomUp.push(this.target(w, h, [gl.RGBA16F], true));
    }
    this.setLightScale(1);
  }

  // --- GL の小道具 -----------------------------------------------------------
  program(vs, fs) {
    const gl = this.gl, pr = gl.createProgram();
    for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) + '\n' + src.slice(0, 400));
      gl.attachShader(pr, s);
    }
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
    const u = {}, n = gl.getProgramParameter(pr, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const a = gl.getActiveUniform(pr, i), name = a.name.replace('[0]', '');
      u[name] = { loc: gl.getUniformLocation(pr, a.name), type: a.type, size: a.size };
    }
    return { pr, u };
  }

  tex(w, h, fmt, linear = false, data = null, mips = 1) {
    const gl = this.gl, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, mips, fmt, w, h);
    if (data) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips > 1 ? gl.LINEAR_MIPMAP_LINEAR : linear ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, linear ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  target(w, h, fmts, linear = false, mips = 1) {
    const gl = this.gl, fbo = gl.createFramebuffer(), t = fmts.map(f => this.tex(w, h, f, linear, null, mips));
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    t.forEach((x, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, x, 0));
    gl.drawBuffers(t.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('float');
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    return { fbo, t, w, h };
  }

  free(...ts) { for (const x of ts) if (x) { x.t.forEach(t => this.gl.deleteTexture(t)); this.gl.deleteFramebuffer(x.fbo); } }

  /** 1 パス実行。dst=null ならキャンバスへ */
  pass(prog, dst, uniforms, quad = false) {
    const gl = this.gl; gl.useProgram(prog.pr);
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst ? dst.fbo : null);
    gl.viewport(0, 0, dst ? dst.w : this.canvas.width, dst ? dst.h : this.canvas.height);
    let unit = 0;
    for (const k in uniforms) {
      const u = prog.u[k], v = uniforms[k]; if (!u) continue;
      switch (u.type) {
        case gl.SAMPLER_2D: gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, v); gl.uniform1i(u.loc, unit++); break;
        case gl.FLOAT: u.size > 1 ? gl.uniform1fv(u.loc, v) : gl.uniform1f(u.loc, v); break;
        case gl.FLOAT_VEC2: gl.uniform2fv(u.loc, v); break;
        case gl.FLOAT_VEC3: gl.uniform3fv(u.loc, v); break;
        case gl.FLOAT_VEC4: gl.uniform4fv(u.loc, v); break;
        case gl.INT: gl.uniform1i(u.loc, v); break;
        case gl.INT_VEC2: gl.uniform2iv(u.loc, v); break;
      }
    }
    if (quad) gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); else gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.passes++;
  }

  /** ライト計算の解像度を切り替える (1=等倍, 2=半分) */
  setLightScale(s) {
    if (this.lscale === s) return;
    const gl = this.gl; this.lscale = s; const w = this.lw = W / s, h = this.lh = H / s;
    this.free(this.lscene, this.jfaA, this.jfaB, this.dist, this.split, this.surf, this.refA, this.refB, ...(this.cas || []));
    this.C = cascadeCount(w, h);
    this.lscene = this.target(w, h, [gl.RGBA16F]);
    this.jfaA = this.target(w, h, [gl.RG16F]); this.jfaB = this.target(w, h, [gl.RG16F]);
    this.dist = this.target(w, h, [gl.R16F]);
    this.cas = Array.from({ length: this.C }, () => this.target(w * 2, h * 2, [gl.RGBA16F]));
    const F = gl.RGBA16F;
    this.split = this.target(w, h, [F, F, F, F], true, 6);
    this.surf = this.target(w, h, [F, F, F, F], true);
    this.refA = this.target(w, h, [F]); this.refB = this.target(w, h, [F]); this.refN = 0;
    this.hasPrev = false;
  }

  /** シーンのアート (Painter の出力) を GPU へ */
  loadArt(art) {
    const gl = this.gl; if (this.art) this.art.forEach(t => gl.deleteTexture(t));
    this.art = [art.alb, art.emi, art.nrm].map(d => this.tex(art.w, art.h, gl.RGBA8, false, d));
    this.clearPaint(); this.hasPrev = false;
  }
  loadAtlas(a) { this.atlas = [a.alb, a.emi, a.nrm].map(d => this.tex(a.w, a.h, this.gl.RGBA8, false, d)); }
  clearPaint() { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, this.paint.fbo); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
  brush(x0, y0, x1, y1, r, rgba) { this.pass(this.p.brush, this.paint, { uSeg: [x0, y0, x1, y1], uRadius: r, uColor: rgba }); }

  // --- フレーム ---------------------------------------------------------------
  render(st) {
    const gl = this.gl, P = this.p; this.passes = 0;
    if (!st.freeze) { this.drawGBuffer(st); this.drawLightInput(st); }
    this.drawCascades(st);
    this.drawImage(st);
    if (st.view === 8) this.drawReference(st);
    const cas = this.cas[Math.min(st.level, this.C - 1)].t[0], s = this.surf.t;
    this.pass(P.final, null, {
      uImg: this.litR.t[0], uBloom: this.bloomUp[0].t[0], uAlb: this.gbuf.t[0], uEmi: this.gbuf.t[1], uNrm: this.gbuf.t[2],
      uScene: this.lscene.t[0], uJfa: this.jfa.t[0], uDist: this.dist.t[0], uCas: cas, uS0: s[0], uS1: s[1], uS2: s[2], uS3: s[3], uRef: this.refA.t[0],
      uViewRect: st.viewRect, uCanvasH: this.canvas.height, uBloomAmt: st.bloom, uExposure: st.exposure, uVignette: st.vignette, uTime: st.time,
      uSplit: st.split, uASize: [W, H], uView: st.view,
    });
  }

  drawGBuffer(st) {
    const P = this.p, g = this.gbuf, [a, e, n] = this.art;
    this.pass(P.compose, g, { uAlb: a, uEmi: e, uNrm: n, uPaint: this.paint.t[0], uGroup: st.groups, uPaintPower: st.paintPower });
    for (const s of st.sprites) this.pass(P.sprite, g, {
      uAlb: this.atlas[0], uEmi: this.atlas[1], uNrm: this.atlas[2], uRect: [Math.round(s.x), Math.round(s.y), s.src[2], s.src[3]],
      uSize: [W, H], uSrc: s.src, uFlip: s.flip ? 1 : 0, uPower: s.power ?? 1,
    }, true);
    for (const o of st.orbs) {
      const d = o.r * 2;
      this.pass(P.orb, g, { uRect: [Math.round(o.x - o.r), Math.round(o.y - o.r), d, d], uSize: [W, H], uColor: o.color, uPower: o.power, uKind: o.bar ? 1 : 0, uAngle: o.angle || 0 }, true);
    }
  }

  drawLightInput(st) {
    const P = this.p, s = this.surf.t;
    this.pass(P.scene, this.lscene, {
      uAlb: this.gbuf.t[0], uEmi: this.gbuf.t[1], uSurf0: s[0], uSurf1: s[1], uSurf2: s[2], uSurf3: s[3],
      uScale: this.lscale, uBounce: st.bounce, uOcclusion: st.occlusion ? 1 : 0, uHasPrev: this.hasPrev ? 1 : 0,
    });
    this.pass(P.seed, this.jfaA, { uScene: this.lscene.t[0] });
    let a = this.jfaA, b = this.jfaB, step = 1; while (step * 2 < Math.max(this.lw, this.lh)) step *= 2;
    for (; step >= 1; step >>= 1) { this.pass(P.jfa, b, { uSrcTex: a.t[0], uStep: step, uSize2: [this.lw, this.lh] });[a, b] = [b, a]; }
    this.jfa = a;
    this.pass(P.dist, this.dist, { uSrcTex: a.t[0] });
  }

  marchUniforms(st) {
    const k = this.lscale;
    return { uScene: this.lscene.t[0], uDist: this.dist.t[0], uLSize: [this.lw, this.lh], uFog: st.fog * k, uSky: st.sky, uSide: st.side };
  }

  drawCascades(st) {
    const gl = this.gl, P = this.p, m = this.marchUniforms(st);
    for (let i = this.C - 1; i >= 0; i--) {                       // 遠い段から近い段へマージ
      const top = i === this.C - 1;
      this.pass(P.cascade, this.cas[i], { ...m, uUpper: top ? this.lscene.t[0] : this.cas[i + 1].t[0], uLevel: i, uTop: top ? 1 : 0, uFix: st.fix ? 1 : 0, uMask: st.mask });
    }
    this.pass(P.split, this.split, { uC0: this.cas[0].t[0], uScene: this.lscene.t[0] });
    for (const t of this.split.t) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.generateMipmap(gl.TEXTURE_2D); }
    const q = this.split.t;
    this.pass(P.surface, this.surf, { uS0: q[0], uS1: q[1], uS2: q[2], uS3: q[3] });
    this.hasPrev = true;
  }

  drawImage(st) {
    const P = this.p, g = this.gbuf.t, s = this.surf.t;
    this.pass(P.lit, this.lit, {
      uAlb: g[0], uEmi: g[1], uNrm: g[2], uS0: s[0], uS1: s[1], uS2: s[2], uS3: s[3], uASize: [W, H], uTime: st.time,
      uNormal: st.normal, uMist: st.mist, uRain: st.rain, uAmbient: st.ambient, uAmbColor: st.ambColor, uLightGain: st.gain, uEmiShow: st.emiShow,
      uMirrorY: st.mirrorY, uMistColor: st.mistColor,
    });
    this.pass(P.reflect, this.litR, { uSrcTex: this.lit.t[0], uEmi: g[1], uNrm: g[2], uMirrorY: st.mirrorY, uTime: st.time, uReflect: st.reflect, uStretch: st.stretch });
    let src = this.litR;
    this.bloom.forEach((d, i) => { this.pass(P.down, d, { uSrcTex: src.t[0], uTexel: [1 / src.w, 1 / src.h], uFirst: i ? 0 : 1 }); src = d; });
    for (let i = this.bloom.length - 2; i >= 0; i--) {
      const lo = i === this.bloom.length - 2 ? this.bloom[i + 1] : this.bloomUp[i + 1], d = this.bloomUp[i];
      this.pass(P.up, d, { uSrcTex: lo.t[0], uBase: this.bloom[i].t[0], uTexel: [1 / lo.w, 1 / lo.h], uDstTexel: [1 / d.w, 1 / d.h], uSpread: .85 });
    }
  }

  // --- 参照解 (総当たり) ---------------------------------------------------------
  static REF_RAYS = 1024;
  drawReference(st) {
    const per = 16, frames = Renderer.REF_RAYS / per;
    if (this.refN >= frames) return;
    this.pass(this.p.ref, this.refB, { ...this.marchUniforms(st), uPrev: this.refA.t[0], uFrame: this.refN, uTotal: Renderer.REF_RAYS, uRays: per });
    [this.refA, this.refB] = [this.refB, this.refA]; this.refN++;
  }

  readFloat(t, i = 0) {
    const gl = this.gl, d = new Float32Array(t.w * t.h * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo); gl.readBuffer(gl.COLOR_ATTACHMENT0 + i);
    gl.readPixels(0, 0, t.w, t.h, gl.RGBA, gl.FLOAT, d); gl.readBuffer(gl.COLOR_ATTACHMENT0); return d;
  }

  /** RC と参照解の差。空きピクセルについて Σ|差| / Σ参照 を返す */
  measureError() {
    const ref = this.readFloat(this.refA), s = [0, 1, 2, 3].map(i => this.readFloat(this.surf, i)), sc = this.readFloat(this.lscene);
    let e = 0, n = 0;
    for (let i = 0; i < ref.length; i += 4) {
      if (sc[i + 3] > .5) continue;
      for (let c = 0; c < 3; c++) { const v = (s[0][i + c] + s[1][i + c] + s[2][i + c] + s[3][i + c]) / 4; e += Math.abs(v - ref[i + c]); n += ref[i + c]; }
    }
    return e / n;
  }

}
