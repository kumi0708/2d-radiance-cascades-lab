// ============================================================================
// GLSL シェーダー群
// 座標系: すべての内部テクスチャは「行 0 = 画面上端」(y 下向き)。
//         最後にキャンバスへ描くときだけ上下を反転する。
// ============================================================================

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
#define TAU 6.28318530718
`;

export const VS_FULL = `#version 300 es
void main(){
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

// 矩形 (ピクセル座標) を描く頂点シェーダー
export const VS_QUAD = `#version 300 es
precision highp float;
uniform vec4 uRect;   // x, y, w, h
uniform vec2 uSize;   // 描画先サイズ
out vec2 vLocal;      // 矩形内のピクセル座標
void main(){
  vec2 c = vec2(gl_VertexID & 1, (gl_VertexID >> 1) & 1);
  vLocal = c * uRect.zw;
  gl_Position = vec4((uRect.xy + vLocal) / uSize * 2.0 - 1.0, 0.0, 1.0);
}`;

const NOISE = `
float hash12(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash12(i), hash12(i+vec2(1,0)), f.x), mix(hash12(i+vec2(0,1)), hash12(i+vec2(1,1)), f.x), f.y);
}
float fbm(vec2 p){ float s=0.0,a=.5; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=p*2.03+17.1; a*=.5; } return s; }
`;

// --- 1. G-buffer 合成 -------------------------------------------------------
// 静的なアート + ユーザーが描いた壁/光を 3 枚のバッファにまとめる
export const FS_COMPOSE = HEAD + NOISE + `
uniform sampler2D uAlb, uEmi, uNrm, uPaint;
uniform float uGroup[16];   // 発光グループごとの明るさ (明滅・ON/OFF)
uniform float uPaintPower;
layout(location=0) out vec4 oAlb;  // rgb: アルベド(線形)  a: 光を受ける割合
layout(location=1) out vec4 oEmi;  // rgb: 発光(HDR)       a: 遮蔽
layout(location=2) out vec4 oNrm;  // xy: 法線  z: 光沢
vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 a = texelFetch(uAlb,p,0), e = texelFetch(uEmi,p,0), n = texelFetch(uNrm,p,0);
  int g = int(n.a * 255.0 + .5);
  oAlb = vec4(lin(a.rgb), a.a);
  oEmi = vec4(lin(e.rgb) * uGroup[g & 15], step(.5, e.a));
  oNrm = vec4(n.rgb, 1.0);
  vec4 q = texelFetch(uPaint,p,0);
  if(q.a > .8){                         // 描いた光
    oAlb = vec4(lin(q.rgb), 1.0); oEmi = vec4(lin(q.rgb) * uPaintPower, 1.0); oNrm = vec4(.5,.5,0.,1.);
  } else if(q.a > .3){                  // 描いた壁
    float d = hash12(vec2(p)) * .12 + vnoise(vec2(p) * .25) * .2;
    // 縁に面取り風の法線を付ける
    vec2 gr = vec2(texelFetch(uPaint,p+ivec2(2,0),0).a - texelFetch(uPaint,p-ivec2(2,0),0).a,
                   texelFetch(uPaint,p+ivec2(0,2),0).a - texelFetch(uPaint,p-ivec2(0,2),0).a);
    oAlb = vec4(vec3(.30,.29,.34) * (.8 + d), 1.0); oEmi = vec4(0,0,0,1);
    oNrm = vec4(clamp(.5 - gr * .8, 0., 1.), .1, 1.);
  }
}`;

// --- ユーザーのブラシ (カプセル形) -------------------------------------------
export const FS_BRUSH = HEAD + `
uniform vec4 uSeg; uniform float uRadius; uniform vec4 uColor;
out vec4 o;
void main(){
  vec2 p = floor(gl_FragCoord.xy), a = uSeg.xy, b = uSeg.zw, ab = b - a;
  float t = clamp(dot(p-a,ab) / max(dot(ab,ab), 1e-4), 0., 1.);
  if(distance(p, a + ab*t) > uRadius) discard;
  o = uColor;
}`;

// --- 2. 動く物体 (スプライトと光る球) -----------------------------------------
export const FS_SPRITE = HEAD + `
in vec2 vLocal;
uniform sampler2D uAlb, uEmi, uNrm;
uniform vec4 uSrc;            // アトラス内の x, y, w, h
uniform float uFlip, uPower;
layout(location=0) out vec4 oAlb; layout(location=1) out vec4 oEmi; layout(location=2) out vec4 oNrm;
vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }
void main(){
  vec2 l = floor(vLocal); if(uFlip > .5) l.x = uSrc.z - 1. - l.x;
  ivec2 p = ivec2(uSrc.xy + l);
  vec4 a = texelFetch(uAlb,p,0); if(a.a < .5) discard;
  vec4 e = texelFetch(uEmi,p,0), n = texelFetch(uNrm,p,0);
  if(uFlip > .5) n.x = 1. - n.x;
  oAlb = vec4(lin(a.rgb),1.); oEmi = vec4(lin(e.rgb)*uPower, step(.5,e.a)); oNrm = vec4(n.rgb,1.);
}`;

export const FS_ORB = HEAD + `
in vec2 vLocal;
uniform vec4 uRect; uniform vec3 uColor; uniform float uPower; uniform float uKind; uniform float uAngle;
layout(location=0) out vec4 oAlb; layout(location=1) out vec4 oEmi; layout(location=2) out vec4 oNrm;
void main(){
  vec2 c = floor(vLocal) + .5 - uRect.zw * .5;
  if(uKind < .5){                     // 光る球
    float r = uRect.z * .5; if(length(c) > r) discard;
    oAlb = vec4(uColor,1.); oEmi = vec4(uColor*uPower,1.); oNrm = vec4(.5,.5,0.,1.);
  } else {                            // 回転する板 (遮蔽物)
    float s = sin(uAngle), k = cos(uAngle); vec2 q = vec2(c.x*k + c.y*s, -c.x*s + c.y*k);
    vec2 h = vec2(uRect.z*.5 - 2., 3.);
    if(any(greaterThan(abs(q), h))) discard;
    vec2 nl = vec2(0., clamp(q.y / 3., -1., 1.)); vec2 nw = vec2(nl.x*k - nl.y*s, nl.x*s + nl.y*k);
    oAlb = vec4(uColor,1.); oEmi = vec4(0,0,0,1); oNrm = vec4(nw*.4+.5,.4,1.);
  }
}`;

// --- 3. RC への入力: rgb=発光, a=遮蔽 -----------------------------------------
// 遮蔽物の発光に「前フレームで当たった光 × アルベド」を足すと多重バウンスになる
export const FS_LIGHTSCENE = HEAD + `
uniform sampler2D uAlb, uEmi, uSurf0, uSurf1, uSurf2, uSurf3;
uniform int uScale; uniform float uBounce; uniform float uOcclusion; uniform float uHasPrev;
out vec4 o;
void main(){
  ivec2 lp = ivec2(gl_FragCoord.xy);
  vec3 e = vec3(0), al = vec3(0); float occ = 0., best = -1., n = 0.;
  for(int y=0;y<uScale;y++) for(int x=0;x<uScale;x++){
    ivec2 p = lp*uScale + ivec2(x,y);
    vec4 q = texelFetch(uEmi,p,0); if(q.a < .5) continue;
    occ = 1.; n += 1.; al += texelFetch(uAlb,p,0).rgb;
    float l = dot(q.rgb, vec3(1)); if(l > best){ best = l; e = q.rgb; }
  }
  if(occ > .5){
    if(uOcclusion < .5 && best < .02){ o = vec4(0); return; }   // 影なし比較: 光らない物は素通し
    if(uBounce > 0. && uHasPrev > .5){
      vec3 s = (texelFetch(uSurf0,lp,0).rgb + texelFetch(uSurf1,lp,0).rgb + texelFetch(uSurf2,lp,0).rgb + texelFetch(uSurf3,lp,0).rgb) * .25;
      e += al / n * min(s, vec3(20.)) * uBounce;
    }
  }
  o = vec4(e, occ);
}`;

// --- 4. JFA (Jump Flooding) で最寄りの遮蔽ピクセルを求める ----------------------
export const FS_SEED = HEAD + `
uniform sampler2D uScene; out vec2 o;
void main(){ ivec2 p = ivec2(gl_FragCoord.xy); o = texelFetch(uScene,p,0).a > .5 ? vec2(p) : vec2(-1.); }`;

export const FS_JFA = HEAD + `
uniform sampler2D uSrcTex; uniform int uStep; uniform ivec2 uSize2; out vec2 o;
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy); vec2 best = vec2(-1.); float bd = 1e9;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){
    ivec2 q = p + ivec2(x,y)*uStep;
    if(any(lessThan(q,ivec2(0))) || any(greaterThanEqual(q,uSize2))) continue;
    vec2 s = texelFetch(uSrcTex,q,0).xy; if(s.x < 0.) continue;
    vec2 d = s - vec2(p); float dd = dot(d,d); if(dd < bd){ bd = dd; best = s; }
  }
  o = best;
}`;

export const FS_DIST = HEAD + `
uniform sampler2D uSrcTex; out float o;
void main(){ vec2 p = floor(gl_FragCoord.xy); vec2 s = texelFetch(uSrcTex,ivec2(p),0).xy; o = s.x < 0. ? 2000. : distance(p,s); }`;

// 区間 a→b を距離場でスフィアトレース。rgb=放射輝度, a=透過率
const MARCH = `
uniform sampler2D uScene, uDist;
uniform vec2 uLSize; uniform float uFog; uniform vec3 uSky; uniform vec3 uSide;
vec4 march(vec2 a, vec2 b){
  vec2 d = b - a; float L = length(d); d /= max(L, 1e-5); float t = 0.;
  for(int i=0;i<192;i++){
    vec2 p = a + d*t;
    if(p.x < 0. || p.y < 0. || p.x >= uLSize.x || p.y >= uLSize.y)
      return vec4((p.y < 0. ? uSky : uSide) * exp(-uFog*t), 0.);
    ivec2 ip = ivec2(p);
    float D = texelFetch(uDist, ip, 0).r;
    if(D < .5) return vec4(texelFetch(uScene, ip, 0).rgb * exp(-uFog*t), 0.);
    t += max(D - 1.415, .5);          // ピクセル中心間の距離なので √2 だけ安全側に縮める
    if(t >= L) break;
  }
  return vec4(0,0,0, exp(-uFog*L));
}`;

// --- 5. カスケード 1 段: レイを飛ばし、上位カスケードとマージ ------------------------
export const FS_CASCADE = HEAD + MARCH + `
uniform sampler2D uUpper;
uniform int uLevel; uniform int uTop; uniform int uFix; uniform int uMask;
out vec4 o;
ivec2 texel(int k, int side, ivec2 ps, ivec2 q){ return ivec2(k % side, k / side) * ps + q; }
void main(){
  ivec2 f = ivec2(gl_FragCoord.xy);
  int side = 2 << uLevel;                              // 一辺のタイル数 (1 タイル = 1 方向)
  ivec2 ps = ivec2(uLSize) >> uLevel;                  // プローブ数
  ivec2 tile = f / ps, q = f % ps;
  int k = tile.x + tile.y * side, N = side * side;     // レイ番号とレイ本数 4·4^i
  float sp = float(1 << uLevel);                       // プローブ間隔 2^i
  float ang = (float(k) + .5) * TAU / float(N); vec2 dir = vec2(cos(ang), sin(ang));
  vec2 c = (vec2(q) + .5) * sp;
  float p4 = float(1 << (2*uLevel));
  float ta = (p4 - 1.) / 3., tb = (p4*4. - 1.) / 3.;   // 区間 [(4^i-1)/3, (4^(i+1)-1)/3]
  float on = ((uMask >> uLevel) & 1) == 1 ? 1. : 0.;   // 可視化用: この段の寄与だけ残す

  if(uTop == 1){ vec4 m = march(c + dir*ta, c + dir*tb); o = vec4(m.rgb*on, m.a); return; }

  int side2 = side * 2; ivec2 ps2 = ps / 2;
  vec2 g = (vec2(q) + .5) * .5 - .5; vec2 b0 = floor(g), fr = g - b0;
  vec4 single = uFix == 0 ? march(c + dir*ta, c + dir*tb) : vec4(0);
  vec4 acc = vec4(0);
  for(int j=0;j<4;j++){
    vec2 of = vec2(j & 1, j >> 1);
    float w = mix(1.-fr.x, fr.x, of.x) * mix(1.-fr.y, fr.y, of.y);
    ivec2 uq = clamp(ivec2(b0 + of), ivec2(0), ps2 - 1);
    // bilinear fix: 補間元の上位プローブそれぞれへ向けてレイを飛ばし、継ぎ目の漏れを防ぐ
    vec4 m = uFix == 1 ? march(c + dir*ta, (vec2(uq) + .5) * sp * 2. + dir*tb) : single;
    vec4 up = vec4(0);
    if(m.a > .002){                                    // 遮られたレイは上位を読む必要がない
      for(int r=0;r<4;r++) up += texelFetch(uUpper, texel(k*4+r, side2, ps2, uq), 0);   // 子の 4 方向
      up *= .25;
    }
    acc += w * vec4(m.rgb*on + m.a*up.rgb, m.a*up.a);
  }
  o = acc;
}`;

// --- 6. カスケード 0 を 4 方向の放射輝度に分ける (空きピクセルだけ有効) ---------------
export const FS_SPLIT = HEAD + `
uniform sampler2D uC0, uScene;
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2; layout(location=3) out vec4 o3;
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy), s = textureSize(uScene,0); float e = 1. - texelFetch(uScene,p,0).a;
  o0 = vec4(texelFetch(uC0,p,0).rgb,1.)*e;               o1 = vec4(texelFetch(uC0,p+ivec2(s.x,0),0).rgb,1.)*e;
  o2 = vec4(texelFetch(uC0,p+ivec2(0,s.y),0).rgb,1.)*e;  o3 = vec4(texelFetch(uC0,p+s,0).rgb,1.)*e;
}`;

// --- 7. 遮蔽物の表面を照らす: 周囲の空きピクセルの光をミップ経由で染み込ませる ----------
export const FS_SURFACE = HEAD + `
uniform sampler2D uS0,uS1,uS2,uS3;
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2; layout(location=3) out vec4 o3;
vec4 gather(sampler2D t, vec2 uv){
  vec4 s = vec4(0); float w = 1.;
  for(int l=1;l<=5;l++){ s += textureLod(t, uv, float(l)) * w; w *= .55; }
  return vec4(s.rgb / (s.a + .05), 0.);     // 分母の定数ぶん、奥ほど暗くなる
}
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy); vec4 a = texelFetch(uS0,p,0);
  if(a.a > .5){ o0=a; o1=texelFetch(uS1,p,0); o2=texelFetch(uS2,p,0); o3=texelFetch(uS3,p,0); return; }
  vec2 uv = gl_FragCoord.xy / vec2(textureSize(uS0,0));
  o0=gather(uS0,uv); o1=gather(uS1,uv); o2=gather(uS2,uv); o3=gather(uS3,uv);
}`;

// --- 8. ライティング合成: 法線・光沢・霧・雨 -------------------------------------
export const FS_LIT = HEAD + NOISE + `
uniform sampler2D uAlb,uEmi,uNrm,uS0,uS1,uS2,uS3;
uniform vec2 uASize; uniform float uTime, uNormal, uMist, uRain, uAmbient, uLightGain, uEmiShow, uMirrorY;
uniform vec3 uMistColor, uAmbColor;
out vec4 o;
float rainMask(vec2 p, float sp, float dens, float len, float seed){
  float sl = p.x + floor(p.y * .16);                    // 斜めの雨
  float col = floor(sl); float h = hash12(vec2(col, seed));
  float period = 90. + 130.*h; float y = p.y - uTime*sp*(.8+.4*h) + h*937.;
  float id = floor(y/period); float r = hash12(vec2(col*1.7+seed, id));
  float f = mod(y, period);
  return r < dens ? smoothstep(0., len, f) * step(f, len) : 0.;
}
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy); vec2 fp = vec2(p), uv = gl_FragCoord.xy / uASize;
  vec4 a = texelFetch(uAlb,p,0), e = texelFetch(uEmi,p,0), n = texelFetch(uNrm,p,0);
  vec3 L[4]; L[0]=texture(uS0,uv).rgb; L[1]=texture(uS1,uv).rgb; L[2]=texture(uS2,uv).rgb; L[3]=texture(uS3,uv).rgb;
  vec3 flu = (L[0]+L[1]+L[2]+L[3]) * .25;               // 全方向の平均 = フルエンス
  vec2 nx = (n.xy - .5) * 2.; vec3 dif = vec3(0), spc = vec3(0);
  for(int k=0;k<4;k++){                                 // 方向別の光に法線を掛ける
    float an = (float(k)+.5)*TAU/4.; vec2 d = vec2(cos(an), sin(an));
    float c = dot(nx, d) * uNormal;
    dif += L[k] * max(0., 1. + c*1.9) * .25;
    spc += L[k] * pow(max(0., c), 2.) * .8;
  }
  vec3 lit = a.rgb * (dif*uLightGain + uAmbColor*uAmbient) + spc * n.z * .22 * uLightGain;
  // 発光面は白飛びで色を失わないよう、強さを圧縮して表示する
  float el = max(e.r, max(e.g, e.b)); vec3 es = e.rgb * uEmiShow / (1. + el*.16);
  if(e.a > .5) es = mix(es, vec3(max(es.r, max(es.g, es.b))) * 1.25, n.z * .62);   // ネオン管 (光沢=1) は芯を白く
  vec3 c = mix(a.rgb, lit * (1. - smoothstep(.3, 2., el)), a.a) + es;
  // 霧: その場の光 (フルエンス) が空気中で散乱して見える
  float m = fbm(fp*vec2(.012,.022) + vec2(uTime*.05, uTime*.012)) * fbm(fp*.03 - vec2(uTime*.03, 0.)) * 2.6;
  c += flu * uMistColor * uMist * (.25 + m) * (e.a > .5 ? .3 : 1.);
  if(uRain > 0.){
    float r = rainMask(fp, 330., .30*uRain, 15., 1.)*.5 + rainMask(fp, 430., .20*uRain, 24., 7.)*.9 + rainMask(fp+vec2(40,0), 250., .35*uRain, 8., 13.)*.3;
    c += r * (flu*.55 + vec3(.010,.013,.022));          // 雨粒は近くの光で光る
    if(fp.y > uMirrorY && e.a < .5){                    // 路面の水しぶき
      vec2 cell = floor(fp/vec2(9.,5.)); float ph = hash12(cell); float tt = uTime*2.6 + ph*7.; float k = floor(tt);
      vec2 q = fp - cell*vec2(9.,5.) - vec2(hash12(cell+k)*8., 2.); float rr = fract(tt)*4.;
      float ring = step(abs(length(q*vec2(1.,2.2)) - rr), .55) * step(hash12(cell*1.3+k), .35*uRain);
      c += ring * (1.-fract(tt)) * (flu*.8 + .01);
    }
  }
  o = vec4(max(c,0.), 1.);
}`;

// --- 9. 濡れた路面 / 水面の反射 ------------------------------------------------
export const FS_REFLECT = HEAD + NOISE + `
uniform sampler2D uSrcTex, uEmi, uNrm; uniform float uMirrorY, uTime, uReflect, uStretch;
out vec4 o;
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy); vec4 c = texelFetch(uSrcTex,p,0); o = c;
  float gl = texelFetch(uNrm,p,0).z; float dy = float(p.y) - uMirrorY;
  if(dy < 0. || gl <= .01 || texelFetch(uEmi,p,0).a > .5 || uReflect <= 0.) return;
  float w = (vnoise(vec2(float(p.x)*.07, float(p.y)*.55 - uTime*1.6)) - .5) * (2. + dy*.10);
  vec3 r = vec3(0); float sw = 0.; float sp = mix(3.2, .7, smoothstep(.4,.9,gl));   // 荒い路面ほど縦に伸びる
  ivec2 sz = textureSize(uSrcTex,0);
  for(int i=-4;i<=4;i++){
    float k = exp(-float(i*i)*.12);
    ivec2 q = ivec2(int(float(p.x) + w + (hash12(vec2(p)+float(i))-.5)*(1.-gl)*3.), int(uMirrorY - dy*uStretch - 1. + float(i)*sp*(1.+dy*.05)));
    q = clamp(q, ivec2(0), ivec2(sz.x-1, int(uMirrorY)-1));
    r += min(texelFetch(uSrcTex,q,0).rgb, vec3(6.)) * k; sw += k;
  }
  o.rgb = c.rgb * (1. - gl*.35*uReflect) + r/sw * gl * uReflect;
}`;

// --- 10. ブルーム (縮小・拡大) -------------------------------------------------
export const FS_DOWN = HEAD + `
uniform sampler2D uSrcTex; uniform vec2 uTexel; uniform float uFirst; out vec4 o;
void main(){
  vec2 uv = gl_FragCoord.xy * uTexel * 2.; vec3 s = vec3(0);
  s += texture(uSrcTex, uv).rgb*4.;
  s += texture(uSrcTex, uv+uTexel*vec2(1,1)).rgb + texture(uSrcTex, uv+uTexel*vec2(-1,1)).rgb + texture(uSrcTex, uv+uTexel*vec2(1,-1)).rgb + texture(uSrcTex, uv-uTexel).rgb;
  s /= 8.; if(uFirst > .5) s = min(s, vec3(12.));
  o = vec4(s,1.);
}`;
export const FS_UP = HEAD + `
uniform sampler2D uSrcTex, uBase; uniform vec2 uTexel; uniform vec2 uDstTexel; uniform float uSpread; out vec4 o;
void main(){
  vec2 uv = gl_FragCoord.xy * uDstTexel; vec3 s = vec3(0);
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++) s += texture(uSrcTex, uv + vec2(x,y)*uTexel).rgb * float((2-abs(x))*(2-abs(y)));
  o = vec4(texelFetch(uBase, ivec2(gl_FragCoord.xy), 0).rgb + s/16.*uSpread, 1.);
}`;

// --- 11. 仕上げと可視化 --------------------------------------------------------
export const FS_FINAL = HEAD + `
uniform sampler2D uImg, uBloom, uAlb, uEmi, uNrm, uScene, uJfa, uDist, uCas, uS0,uS1,uS2,uS3, uRef;
uniform vec4 uViewRect;     // キャンバス上の表示矩形 (x, y, w, h) y 下向き
uniform float uCanvasH, uBloomAmt, uExposure, uVignette, uTime, uSplit; uniform vec2 uASize; uniform int uView;
out vec4 o;
vec3 tone(vec3 x){                        // 彩度を残しつつ、強い光の芯だけ白く飛ばす
  x *= uExposure; float l = max(x.r, max(x.g, x.b));
  x = mix(x, vec3(l), .22 * smoothstep(1.2, 7., l));
  vec3 a = (x*(2.51*x+.03))/(x*(2.43*x+.59)+.14);
  return pow(clamp(a,0.,1.), vec3(1./2.2));
}
vec3 hue(float h){ return .5 + .5*cos(TAU*(h + vec3(0.,.33,.67))); }
vec3 heat(float t){ return clamp(vec3(1.5*t, 1.7*t*t, .35+.9*t-1.6*t*t+.9*t*t*t),0.,1.); }
void main(){
  vec2 fc = vec2(gl_FragCoord.x, uCanvasH - gl_FragCoord.y);
  vec2 uv = (fc - uViewRect.xy) / uViewRect.zw;
  if(any(lessThan(uv,vec2(0))) || any(greaterThanEqual(uv,vec2(1)))){ o = vec4(.016,.014,.024,1.); return; }
  // ドット絵の輪郭を保ったまま非整数倍でも崩れないサンプリング
  vec2 ap = uv*uASize, sc = uViewRect.zw/uASize; vec2 ic = floor(ap), fr = ap - ic;
  vec2 k = clamp(fr*sc, 0., .5) + clamp((fr-1.)*sc + .5, 0., .5);
  vec2 suv = (ic + k)/uASize; ivec2 p = ivec2(ic);
  int v = fc.x < uSplit ? 0 : uView; vec3 c;
  ivec2 lp = ivec2(uv*vec2(textureSize(uScene,0)));
  if(v == 0){
    c = texture(uImg, suv).rgb + texture(uBloom, uv).rgb*uBloomAmt;
    vec2 d = uv - .5; c *= 1. - uVignette*smoothstep(.12,.62,dot(d,d)*1.25);
    c = tone(c); c = mix(vec3(dot(c,vec3(.3,.59,.11))), c, 1.1);
    c += (fract(sin(dot(fc, vec2(12.9898,78.233)))*43758.5453) - .5)/255.;
  } else if(v == 1) c = pow(texelFetch(uAlb,p,0).rgb, vec3(1./2.2));
  else if(v == 2){ vec4 s = texelFetch(uScene,lp,0); c = s.a > .5 ? (dot(s.rgb,vec3(1)) > .12 ? tone(s.rgb*.6) : vec3(.62,.64,.72)) : vec3(.05,.05,.08); }
  else if(v == 3){ vec2 n = texelFetch(uNrm,p,0).xy; vec2 m = (n-.5)*2.; c = vec3(n.x, 1.-n.y, .5+.5*sqrt(max(0.,1.-dot(m,m)))); }
  else if(v == 4){ vec2 s = texelFetch(uJfa,lp,0).xy; float h = fract(sin(dot(floor(s/6.),vec2(127.1,311.7)))*43758.5); c = hue(h)*(.45+.55*exp(-distance(s,vec2(lp))*.03)); if(texelFetch(uScene,lp,0).a>.5) c = vec3(1); }
  else if(v == 5){ float D = texelFetch(uDist,lp,0).r; c = D < .5 ? vec3(.98,.95,.9) : heat(1.-exp(-D*.022))*(.72+.28*smoothstep(.0,.22,abs(fract(D/12.)-.5))); }
  else if(v == 6) c = tone(texelFetch(uCas, ivec2(uv*vec2(textureSize(uCas,0))),0).rgb*1.6);
  else if(v == 7) c = tone((texelFetch(uS0,lp,0)+texelFetch(uS1,lp,0)+texelFetch(uS2,lp,0)+texelFetch(uS3,lp,0)).rgb*.25*1.6);
  else c = tone(texelFetch(uRef,lp,0).rgb*1.6);
  if(uView != 0 && uSplit > 0. && abs(fc.x-uSplit) < 1.2) c = vec3(1);
  o = vec4(c,1.);
}`;

// --- 検証用: 1 ピクセルごとに全方向へ総当たりでレイを飛ばす参照解 --------------------
export const FS_REFERENCE = HEAD + MARCH + `
uniform sampler2D uPrev; uniform int uFrame, uTotal, uRays; out vec4 o;
void main(){
  vec2 c = floor(gl_FragCoord.xy) + .5; vec3 s = vec3(0); float far = length(uLSize)*1.1;
  for(int i=0;i<uRays;i++){
    float a = (float(i*(uTotal/uRays) + uFrame) + .5) / float(uTotal) * TAU;
    s += march(c, c + vec2(cos(a),sin(a))*far).rgb;
  }
  s /= float(uRays); vec3 pv = uFrame == 0 ? vec3(0) : texelFetch(uPrev, ivec2(gl_FragCoord.xy), 0).rgb;
  o = vec4(mix(pv, s, 1./float(uFrame+1)), 1.);
}`;
