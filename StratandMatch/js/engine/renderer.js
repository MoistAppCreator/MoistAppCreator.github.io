// WebGL2 sprite renderer: one instanced batch per texture, then lighting, ambient occlusion and grading.
// World units match the original game: 1 unit = 1 board cell, y points up.
import { TEAMS } from './fxmodes.js';

const FLOATS = 24;                 // per instance, see VS
const MAX = 4096;                  // instances per draw call

const VS = `#version 300 es
layout(location=0) in vec2 q;
layout(location=1) in vec4 aPos;    // x, y, w, h
layout(location=2) in vec4 aUV;     // u, v, du, dv
layout(location=3) in vec4 aCol;
layout(location=4) in vec4 aFx;     // flash, emissive, occluder, rotation
layout(location=5) in vec4 aChg;    // amount 0..1, r, g, b
layout(location=6) in vec4 aMisc;   // pivot x, pivot y, grow in texels, soft shape (0 sprite, 1 disc, 2 square)
uniform vec4 uCam; uniform vec2 uTex;
out vec2 vP; out vec4 vCol; flat out vec4 vUV; flat out vec4 vFx; flat out vec4 vChg; flat out float vShape; flat out vec2 vPx;
void main(){
  vec2 px = max(abs(aUV.zw)*uTex, vec2(1.));
  vec2 g = aMisc.z/px;
  vec2 p = mix(-g, 1.+g, q);                     // grow the quad so a border fits outside the sprite
  vP = p; vUV=aUV; vCol=aCol; vFx=aFx; vChg=aChg; vShape=aMisc.w; vPx=px;
  vec2 o = (p-vec2(aMisc.x,1.-aMisc.y))*aPos.zw; // p.y runs up, pivot y is measured from the top
  float c=cos(aFx.w), s=sin(aFx.w);
  o = vec2(c*o.x-s*o.y, s*o.x+c*o.y);
  gl_Position = vec4((aPos.xy+o-uCam.xy)*uCam.zw, 0., 1.);
}`;

const FS = `#version 300 es
precision highp float;
in vec2 vP; in vec4 vCol; flat in vec4 vUV; flat in vec4 vFx; flat in vec4 vChg; flat in float vShape; flat in vec2 vPx;
uniform sampler2D uT; uniform vec2 uTex; uniform int uChargeMode; uniform float uTime;
layout(location=0) out vec4 oCol; layout(location=1) out vec4 oMask;
vec4 tex(vec2 p){
  if(p.x<0.||p.y<0.||p.x>1.||p.y>1.) return vec4(0.);
  vec2 uv=vUV.xy+vec2(p.x,1.-p.y)*vUV.zw;
  vec2 h=.5/uTex, lo=min(vUV.xy,vUV.xy+vUV.zw)+h, hi=max(vUV.xy,vUV.xy+vUV.zw)-h;
  return textureLod(uT,clamp(uv,lo,hi),0.);
}
float ring(float r){
  float a=0.; vec2 s=r/vPx;
  for(int i=0;i<8;i++){ float t=float(i)*.7853982; a=max(a,tex(vP+vec2(cos(t),sin(t))*s).a); }
  return a;
}
void main(){
  if(vShape>.5){
    vec2 d=vP*2.-1.; float a = vShape<1.5 ? smoothstep(1.,0.,length(d)) : 1.;
    float al=vCol.a*a; if(al<.004) discard;
    oCol=vec4(vCol.rgb*al,al); oMask=vec4(0.,vFx.y*al,0.,al); return;
  }
  vec4 t=tex(vP); float a=t.a*vCol.a;
  vec3 c=mix(t.rgb*vCol.rgb, vec3(1.), vFx.x);
  float em=vFx.y;
  float k=vChg.x;
  if(k>0. && uChargeMode>0 && t.a<.5){
    float r=1.5, on=1.; vec3 cc=vChg.yzw; vec2 d=vP-.5;
    if(uChargeMode==1) on=k*k*.85+.15*k;
    else if(uChargeMode==2){ float an=atan(d.x,d.y)/6.2831853; an=an<0.?an+1.:an; on=step(an,k); cc=mix(cc,vec3(1.),smoothstep(.06,0.,abs(an-k))); }
    else if(uChargeMode==3) on=step(vP.y,k*1.1-.05);
    else if(uChargeMode==4) on=.25+.75*step(0.,sin(k*k*44.));
    else { r=1.+2.*k; on=.25+.75*k; cc=mix(cc,vec3(1.,.97,.85),smoothstep(.45,1.,k)); }
    float e=ring(r)*(1.-t.a), glow=max(ring(r+1.5)*.35,ring(r+3.)*.15)*(1.-t.a);
    float b=max(e,glow)*on*vCol.a;
    if(b>a){ c=cc; a=b; em=max(em,.9*k+.1); }
  }
  if(a<.01) discard;
  oCol=vec4(c*a,a); oMask=vec4(vFx.z*a,em*a,0.,a);
}`;

const QVS = `#version 300 es
layout(location=0) in vec2 q; out vec2 uv; void main(){ uv=q; gl_Position=vec4(q*2.-1.,0.,1.); }`;

const BLUR = `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D uT; uniform vec2 uD; out vec4 o;
void main(){ vec4 s=texture(uT,uv)*.227027;
 s+=(texture(uT,uv+uD*1.384615)+texture(uT,uv-uD*1.384615))*.316216;
 s+=(texture(uT,uv+uD*3.230769)+texture(uT,uv-uD*3.230769))*.070270; o=s; }`;

const EMIT = `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D uA,uM; out vec4 o;
void main(){ vec2 m=texture(uM,uv).rg; o=vec4(texture(uA,uv).rgb*m.g, m.r); }`;

const LVS = `#version 300 es
layout(location=0) in vec2 q; layout(location=1) in vec4 aL; layout(location=2) in vec4 aC; uniform vec4 uCam;
out vec2 p; flat out vec4 c; void main(){ p=q*2.-1.; c=aC; gl_Position=vec4((aL.xy+p*aL.z-uCam.xy)*uCam.zw,0.,1.); }`;
const LFS = `#version 300 es
precision highp float; in vec2 p; flat in vec4 c; uniform float uBands; out vec4 o;
void main(){ float d=1.-min(1.,length(p)); d*=d; if(uBands>0.) d=ceil(d*uBands-.35)/uBands; o=vec4(c.rgb*c.a*max(d,0.),max(d,0.)); }`;

const FINAL = `#version 300 es
precision highp float; in vec2 uv; out vec4 o;
uniform sampler2D uA,uM,uL,uB,uW; uniform int uAO,uLight,uGrade; uniform vec2 uPx; uniform float uTime,uBloom,uBright,uGradeAmt;
uniform vec3 uMain,uShadow,uHigh;
float lum(vec3 c){ return dot(c,vec3(.299,.587,.114)); }
void main(){
  vec3 c=texture(uA,uv).rgb; vec2 m=texture(uM,uv).rg; float occ=m.r, em=m.g;
  // Ambient occlusion: the blurred sprite mask darkens whatever is behind, never the sprite itself.
  float tight=texture(uB,uv+vec2(0.,.006)).a, wide=texture(uW,uv+vec2(0.,.014)).a, ao=0.;
  if(uAO==1) ao=wide*.75; else if(uAO==2) ao=smoothstep(.05,.7,tight)*.8; else if(uAO==3) ao=sqrt(wide)*.62;
  if(uAO>=4){ float s=0.; for(int i=1;i<=7;i++){ float f=float(i)/7.; s=max(s,texture(uM,uv+vec2(-.030,.020)*f).r*(1.-f*.55)); }
    ao=s*.5; if(uAO==5) ao=max(ao,max(wide*.6,smoothstep(.05,.7,tight)*.65)); }
  c*=1.-ao*(1.-occ);
  if(uAO>0) c*=1.-.16*occ*smoothstep(.2,1.,wide);          // crowds shade each other slightly
  if(uLight>0){
    vec3 L=texture(uL,uv).rgb; L/=1.+max(L.r,max(L.g,L.b))*.55; vec3 amb=vec3(1.);
    if(uLight==1) amb=vec3(.90); else if(uLight==2) amb=vec3(.46,.48,.62); else if(uLight==3) amb=vec3(.74,.75,.84);
    else if(uLight==4) amb=vec3(.80,.80,.86); else amb=vec3(.42,.42,.56);
    if(uLight==5) L*=.86+.10*sin(uTime*11.)+.06*sin(uTime*23.7);
    if(uLight>=4){
      vec2 g=vec2(texture(uM,uv+vec2(uPx.x*3.,0.)).r-texture(uM,uv-vec2(uPx.x*3.,0.)).r, texture(uM,uv+vec2(0.,uPx.y*3.)).r-texture(uM,uv-vec2(0.,uPx.y*3.)).r);
      vec2 lg=vec2(lum(texture(uL,uv+vec2(.012,0.)).rgb)-lum(texture(uL,uv-vec2(.012,0.)).rgb), lum(texture(uL,uv+vec2(0.,.02)).rgb)-lum(texture(uL,uv-vec2(0.,.02)).rgb));
      float rim=clamp(dot(-g,normalize(lg*6.+vec2(-.35,.6))),0.,1.)*occ;
      c+=rim*(L*1.6+vec3(.34))*(.45+c);
    }
    c*=mix(amb+L*1.25, vec3(1.), clamp(em,0.,1.));
  }
  vec3 bl=texture(uB,uv).rgb*.9+texture(uW,uv).rgb*.7; c+=bl*uBloom/(1.+max(bl.r,bl.g)*1.6);
  if(uGrade>0){
    vec3 g=c; float l=lum(c), v=smoothstep(.25,.85,length((uv-.5)*vec2(1.25,1.)));
    float mx=max(uMain.r,max(uMain.g,uMain.b)), mn=min(uMain.r,min(uMain.g,uMain.b)); vec3 tint=pow(uMain/max(lum(uMain),.2), vec3(clamp(.9*mx/max(mx-mn,.05),1.,2.2)));   // muted teams get a stronger tint
    if(uGrade==1) g=c*mix(vec3(1.),tint,.24);
    else if(uGrade==2) g=mix(c+uShadow*.30*(1.-l)*(1.-l), c*mix(vec3(1.),uHigh,.75), smoothstep(.15,.8,l));
    else if(uGrade==3){ g=clamp((c-.5)*1.22+.5,0.,1.5); g=mix(g, mix(uShadow,uHigh,l)*(.55+.9*l), .34); g*=mix(vec3(1.),uMain/max(lum(uMain),.2),.14); }
    else if(uGrade==4){ g=mix(c, mix(c*.55,uMain*(.18+l*.75),.62), v*.85); }
    else { vec3 n=normalize(c+.001), t=normalize(uMain+.001); float k=smoothstep(.80,.985,dot(n,t)); g=mix(mix(vec3(l),c,.58), mix(vec3(l),c,1.28), k); }
    c=mix(c,g,uGradeAmt);
  }
  o=vec4(c*uBright,1.);
}`;

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 is not available in this browser.');
    this.buf = new Float32Array(MAX * FLOATS); this.n = 0; this.tex = null;
    this.lightBuf = new Float32Array(256 * 8); this.nl = 0;
    this.fx = { ao: 0, light: 0, grade: 0, charge: 1, bloom: 0.5, brightness: 1, gradeAmount: 1, quality: 1 };
    this.team = 'none'; this.time = 0;
    this.cam = { x: 0, y: 0, half: 3.5 }; this.view = { l: 0, r: 0, b: 0, t: 0 };
    this.stats = { drawn: 0, culled: 0, draws: 0, lights: 0 };
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this._init(); this.onrestore?.(); });
    this._init();
  }
  _init() {
    const gl = this.gl;
    const prog = (v, f) => {
      const p = gl.createProgram();
      for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) {
        const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h);
        if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(h));
        gl.attachShader(p, h);
      }
      gl.linkProgram(p); const u = {};
      for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
      return { p, u };
    };
    this.P = { sprite: prog(VS, FS), blur: prog(QVS, BLUR), emit: prog(QVS, EMIT), light: prog(LVS, LFS), final: prog(QVS, FINAL) };
    const quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    const vao = (data, floats) => {
      const v = gl.createVertexArray(); gl.bindVertexArray(v);
      gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      if (!data) return { v };
      const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
      for (let i = 0; i < floats / 4; i++) { gl.enableVertexAttribArray(i + 1); gl.vertexAttribPointer(i + 1, 4, gl.FLOAT, false, floats * 4, i * 16); gl.vertexAttribDivisor(i + 1, 1); }
      return { v, b };
    };
    this.vSprite = vao(this.buf, FLOATS); this.vLight = vao(this.lightBuf, 8); this.vQuad = vao();
    this.targets = null; this.textures = new Map();
  }
  texture(name, img, smooth = false) {
    const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    const f = smooth ? gl.LINEAR : gl.NEAREST;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const r = { t, w: img.width, h: img.height }; this.textures.set(name, r); return r;
  }
  _target(w, h, count, smooth) {
    const gl = this.gl, f = gl.createFramebuffer(), tx = []; gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    for (let i = 0; i < count; i++) {
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      const m = smooth ? gl.LINEAR : gl.NEAREST;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, m); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, m);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0); tx.push(t);
    }
    gl.drawBuffers(tx.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
    return { f, tx, w, h };
  }
  resize(w, h) {
    w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h));
    if (this.targets && this.canvas.width === w && this.canvas.height === h) return;
    this.canvas.width = w; this.canvas.height = h; const gl = this.gl;
    if (this.targets) for (const t of Object.values(this.targets)) { gl.deleteFramebuffer(t.f); t.tx.forEach(x => gl.deleteTexture(x)); }
    const q = d => [Math.max(1, Math.ceil(w / d)), Math.max(1, Math.ceil(h / d))];
    this.targets = { scene: this._target(w, h, 2, true), light: this._target(...q(4), 1, true), b1: this._target(...q(4), 1, true), b2: this._target(...q(4), 1, true), w1: this._target(...q(12), 1, true), w2: this._target(...q(12), 1, true) };
  }
  begin(cam, time) {
    const gl = this.gl, asp = this.canvas.width / this.canvas.height;
    this.cam.x = cam.x; this.cam.y = cam.y; this.cam.half = cam.half; this.time = time;
    const hw = cam.half * asp, v = this.view; v.l = cam.x - hw; v.r = cam.x + hw; v.b = cam.y - cam.half; v.t = cam.y + cam.half;
    this.camU = [cam.x, cam.y, 1 / hw, 1 / cam.half]; this.n = 0; this.nl = 0; this.tex = null;
    const s = this.stats; s.drawn = s.culled = s.draws = 0;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.targets.scene.f); gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
  // True when a circle around (x, y) can be seen. Callers use it to skip work for things off screen.
  visible(x, y, r) { const v = this.view; return x + r >= v.l && x - r <= v.r && y + r >= v.b && y - r <= v.t; }
  // f: {tex, u, v, du, dv, w, h, px, py} from the atlas. o: optional per-sprite settings.
  sprite(f, x, y, sx, sy, o) {
    const w = f.w * Math.abs(sx), h = f.h * Math.abs(sy), rad = Math.hypot(w, h);
    if (!this.visible(x, y, rad)) { this.stats.culled++; return false; }
    if (this.tex !== f.tex || this.n === MAX) { this.flush(); this.tex = f.tex; }
    const b = this.buf; let i = this.n++ * FLOATS; const flip = sx < 0;
    b[i++] = x; b[i++] = y; b[i++] = w; b[i++] = h;
    if (flip) { b[i++] = f.u + f.du; b[i++] = f.v; b[i++] = -f.du; } else { b[i++] = f.u; b[i++] = f.v; b[i++] = f.du; }
    b[i++] = f.dv;
    const c = o?.color; b[i++] = c ? c[0] : 1; b[i++] = c ? c[1] : 1; b[i++] = c ? c[2] : 1; b[i++] = o?.alpha ?? 1;
    b[i++] = o?.flash ?? 0; b[i++] = o?.glow ?? 0; b[i++] = o?.occ ?? 0; b[i++] = o?.rot ?? 0;
    const k = o?.charge ?? 0, cc = o?.chargeColor; b[i++] = k; b[i++] = cc ? cc[0] : 1; b[i++] = cc ? cc[1] : 1; b[i++] = cc ? cc[2] : 1;
    b[i++] = flip ? 1 - f.px : f.px; b[i++] = f.py; b[i++] = k > 0 && this.fx.charge ? 7 : 0; b[i++] = 0;
    this.stats.drawn++; return true;
  }
  // Untextured soft disc (shape 1) or square (shape 2), used by particles and trails.
  shape(kind, x, y, w, h, r, g, bl, a, glow = 0, rot = 0) {
    if (!this.visible(x, y, Math.max(w, h))) { this.stats.culled++; return false; }
    if (!this.tex || this.n === MAX) { const t = this.tex || this.textures.values().next().value; this.flush(); this.tex = t; }
    const b = this.buf, i = this.n++ * FLOATS;
    b[i] = x; b[i + 1] = y; b[i + 2] = w; b[i + 3] = h; b[i + 4] = 0; b[i + 5] = 0; b[i + 6] = 1; b[i + 7] = 1;
    b[i + 8] = r; b[i + 9] = g; b[i + 10] = bl; b[i + 11] = a; b[i + 12] = 0; b[i + 13] = glow; b[i + 14] = 0; b[i + 15] = rot;
    b[i + 16] = b[i + 17] = b[i + 18] = b[i + 19] = 0; b[i + 20] = .5; b[i + 21] = .5; b[i + 22] = 0; b[i + 23] = kind;
    this.stats.drawn++; return true;
  }
  light(x, y, radius, r, g, b, power) {
    if (!this.fx.light || this.nl >= 256 || !this.visible(x, y, radius)) return;
    const a = this.lightBuf, i = this.nl++ * 8; a[i] = x; a[i + 1] = y; a[i + 2] = radius; a[i + 3] = 0; a[i + 4] = r; a[i + 5] = g; a[i + 6] = b; a[i + 7] = power;
  }
  flush() {
    if (!this.n) return; const gl = this.gl, P = this.P.sprite;
    gl.useProgram(P.p); gl.bindVertexArray(this.vSprite.v); gl.bindBuffer(gl.ARRAY_BUFFER, this.vSprite.b);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.buf, 0, this.n * FLOATS);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex.t);
    gl.uniform4fv(P.u.uCam, this.camU); gl.uniform2f(P.u.uTex, this.tex.w, this.tex.h); gl.uniform1i(P.u.uT, 0);
    gl.uniform1i(P.u.uChargeMode, this.fx.charge); if (P.u.uTime) gl.uniform1f(P.u.uTime, this.time);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.n); this.stats.draws++; this.n = 0;
  }
  _pass(P, target, binds, set) {
    const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.f : null);
    gl.viewport(0, 0, target ? target.w : this.canvas.width, target ? target.h : this.canvas.height);
    gl.useProgram(P.p); let i = 0;
    for (const [n, t] of binds) { if (!P.u[n]) continue; gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(P.u[n], i++); }
    set?.(P.u); gl.bindVertexArray(this.vQuad.v); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  end() {
    if (this.lost) return; this.flush(); const gl = this.gl, T = this.targets, fx = this.fx, [A, M] = T.scene.tx;
    this.stats.lights = this.nl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.light.f); gl.viewport(0, 0, T.light.w, T.light.h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    if (fx.light && this.nl) {
      const P = this.P.light; gl.useProgram(P.p); gl.blendFunc(gl.ONE, gl.ONE); gl.bindVertexArray(this.vLight.v); gl.bindBuffer(gl.ARRAY_BUFFER, this.vLight.b);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.lightBuf, 0, this.nl * 8); gl.uniform4fv(P.u.uCam, this.camU); gl.uniform1f(P.u.uBands, fx.light === 3 ? 5 : 0);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.nl);
    }
    gl.disable(gl.BLEND);
    if (fx.ao || fx.bloom) {
      const B = this.P.blur, b = (src, dst, x, y) => this._pass(B, dst, [['uT', src.tx[0]]], u => gl.uniform2f(u.uD, x / src.w, y / src.h));
      this._pass(this.P.emit, T.b1, [['uA', A], ['uM', M]]);
      b(T.b1, T.b2, 1, 0); b(T.b2, T.b1, 0, 1); b(T.b1, T.w1, 2, 0); b(T.w1, T.w2, 0, 1.3); b(T.w2, T.w1, 1.3, 0);
    }
    const c = TEAMS[this.team] || TEAMS.none;
    this._pass(this.P.final, null, [['uA', A], ['uM', M], ['uL', T.light.tx[0]], ['uB', T.b1.tx[0]], ['uW', T.w1.tx[0]]], u => {
      gl.uniform1i(u.uAO, fx.ao); gl.uniform1i(u.uLight, fx.light); gl.uniform1i(u.uGrade, fx.grade); gl.uniform2f(u.uPx, 1 / T.scene.w, 1 / T.scene.h);
      gl.uniform1f(u.uTime, this.time); gl.uniform1f(u.uBloom, fx.bloom); gl.uniform1f(u.uBright, fx.brightness); gl.uniform1f(u.uGradeAmt, fx.gradeAmount);
      gl.uniform3fv(u.uMain, c.main); gl.uniform3fv(u.uShadow, c.shadow); gl.uniform3fv(u.uHigh, c.high);
    });
    gl.enable(gl.BLEND);
  }
}
