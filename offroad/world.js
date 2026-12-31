/* World: height field, trail, sky, terrain, water, trees, rocks, grass. Metres; y is up; water level is y = 0. */
const T3 = THREE, TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, mix = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v) };
const LOW = matchMedia('(pointer:coarse)').matches; // phones and tablets get lighter settings
let seed = 7; const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647, rr = (a, b) => a + rand() * (b - a);

/* ---------- noise ---------- */
const PERM = new Uint8Array(65536); for (let i = 0; i < 65536; i++) PERM[i] = rand() * 256;
const lat = (x, y) => PERM[((x & 255) << 8) | (y & 255)] / 127.5 - 1;
function noise(x, y) {
  const X = Math.floor(x), Y = Math.floor(y); let u = x - X, v = y - Y; u = u * u * u * (u * (u * 6 - 15) + 10); v = v * v * v * (v * (v * 6 - 15) + 10);
  const a = lat(X, Y), b = lat(X + 1, Y), c = lat(X, Y + 1), d = lat(X + 1, Y + 1); return a + (b - a) * u + (c - a + (a - b - c + d) * u) * v
}
const fbm = (x, y, o) => { let s = 0, a = .5; for (let i = 0; i < o; i++) { s += a * noise(x, y); const t = x * 1.6 - y * 1.2; y = x * 1.2 + y * 1.6 + 7.3; x = t + 3.1; a *= .5 } return s };
const ridge = (x, y, o) => { let s = 0, a = .5, w = 1; for (let i = 0; i < o; i++) { let n = 1 - Math.abs(noise(x, y)); n *= n * w; w = clamp(n * 1.6, 0, 1); s += a * n; const t = x * 1.6 - y * 1.2; y = x * 1.2 + y * 1.6 + 5.7; x = t + 1.9; a *= .5 } return s };

/* ---------- trail: a closed loop around the lake ---------- */
const trailR = a => 315 + 62 * Math.sin(2 * a + .6) + 38 * Math.sin(3 * a + 2) + 20 * Math.sin(5 * a + 1) + 9 * Math.sin(9 * a);
const PATH = []; // {x,z,y,tx,tz}
{
  const raw = []; for (let i = 0; i < 6000; i++) { const a = i / 6000 * TAU, r = trailR(a); raw.push([Math.cos(a) * r, Math.sin(a) * r]) }
  let acc = 0; PATH.push({ x: raw[0][0], z: raw[0][1] });
  for (let i = 1; i < 6000; i++) { acc += Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]); if (acc >= 2) { acc = 0; PATH.push({ x: raw[i][0], z: raw[i][1] }) } }
}
const NP = PATH.length;
for (let i = 0; i < NP; i++) { const a = PATH[(i + NP - 1) % NP], b = PATH[(i + 1) % NP], l = Math.hypot(b.x - a.x, b.z - a.z); PATH[i].tx = (b.x - a.x) / l; PATH[i].tz = (b.z - a.z) / l }
const FORD = Math.floor(NP * .4);

/* ---------- height field ---------- */
const SIZE = 2048, N = 512, CELL = SIZE / N, HALF = SIZE / 2;
const H = new Float32Array(N * N), D = new Float32Array(N * N), S = new Float32Array(N * N).fill(1);
function baseHeight(x, z) {
  const r = Math.hypot(x, z), f = PATH[FORD];
  let h = 13 + fbm(x / 210, z / 210, 5) * 34 + ridge(x / 120 + 9, z / 120, 4) * 9;
  const m = sstep(430, 960, r + noise(x / 150, z / 150) * 70); h += m * (60 + ridge(x / 330, z / 330, 6) * 300);
  const lake = Math.hypot(x - 25, z + 10) + fbm(x / 60, z / 60, 3) * 60; h = mix(-9, h, sstep(70, 215, lake));
  const fd = Math.hypot(x - f.x, z - f.z) + noise(x / 18, z / 18) * 12; h = mix(-1.1, h, sstep(14, 80, fd));
  return h
}
function makeHeights() {
  for (let j = 0; j < N; j++)for (let i = 0; i < N; i++) { const x = i * CELL - HALF, z = j * CELL - HALF; H[j * N + i] = baseHeight(x, z); D[j * N + i] = (Math.hypot(x, z) > trailR(Math.atan2(z, x)) ? 1 : -1) * 40 }
  const raw = PATH.map(p => Math.max(1.6, baseHeight(p.x, p.z)));
  for (let i = 0; i < NP; i++) {
    let s = 0, w = 0; for (let k = -16; k <= 16; k++) { const g = Math.exp(-k * k / 90); s += raw[(i + k + NP) % NP] * g; w += g }
    let y = s / w + Math.max(0, noise(i / 13, 4)) * 1.5; const fd = Math.min(Math.abs(i - FORD), NP - Math.abs(i - FORD)); PATH[i].y = mix(-.42, y, sstep(7, 34, fd))
  }
  const near = new Float32Array(N * N).fill(1e9), R = 9;
  PATH.forEach(p => {
    const ci = Math.round((p.x + HALF) / CELL), cj = Math.round((p.z + HALF) / CELL);
    for (let j = cj - R; j <= cj + R; j++)for (let i = ci - R; i <= ci + R; i++) {
      const k = j * N + i, dx = i * CELL - HALF - p.x, dz = j * CELL - HALF - p.z, d2 = dx * dx + dz * dz;
      if (d2 < near[k]) { near[k] = d2; const s = dx * p.tz - dz * p.tx; if (Math.abs(s) < 34) { D[k] = s; near.y ??= new Float32Array(N * N); near.y[k] = p.y } }
    }
  });
  for (let k = 0; k < N * N; k++)if (near[k] < 1e9) { const d = Math.sqrt(near[k]); H[k] = mix(near.y[k], H[k], sstep(6, 30, d)) }
}
function field(A, x, z) { // smooth quadratic spline lookup
  const u = clamp((x + HALF) / CELL, 1.5, N - 2.5), v = clamp((z + HALF) / CELL, 1.5, N - 2.5), i = Math.round(u), j = Math.round(v), a = u - i, b = v - j;
  const p = .5 * (.5 - a) * (.5 - a), q = .75 - a * a, r = .5 * (.5 + a) * (.5 + a); let o = (j - 1) * N + i;
  const e = A[o - 1] * p + A[o] * q + A[o + 1] * r; o += N; const f = A[o - 1] * p + A[o] * q + A[o + 1] * r; o += N; const g = A[o - 1] * p + A[o] * q + A[o + 1] * r;
  return e * .5 * (.5 - b) * (.5 - b) + f * (.75 - b * b) + g * .5 * (.5 + b) * (.5 + b)
}
const trail = (x, z) => field(D, x, z);
function height(x, z) {
  const d = Math.abs(field(D, x, z)), on = 1 - sstep(2.4, 5, d), g = d - .82;
  return field(H, x, z) + noise(x * .33, z * .33) * mix(.2, .05, on) + noise(x * 1.1, z * 1.1) * mix(.05, .03, on) - on * .09 * Math.exp(-g * g * 9) + (1 - on) * .1 * sstep(12, 3, d)
}
const slope = (x, z) => { const e = .6, a = (height(x + e, z) - height(x - e, z)) / (2 * e), b = (height(x, z + e) - height(x, z - e)) / (2 * e); return 1 / Math.sqrt(a * a + b * b + 1) };

/* ---------- light and sky ---------- */
const SUN = new T3.Vector3(-.62, .40, .67).normalize();
const SUNG = `const vec3 SUND=vec3(${SUN.x.toFixed(5)},${SUN.y.toFixed(5)},${SUN.z.toFixed(5)});`;
const HAZE = `${SUNG}
vec3 hazeCol(vec3 d){float s=max(dot(d,SUND),0.);return mix(vec3(.50,.62,.76),vec3(1.05,.76,.50),pow(s,5.)*.75);}`;
const SKY = `${HAZE}
uniform sampler2D tN;
float cl(vec2 p){return texture2D(tN,p).r*.55+texture2D(tN,p*2.7+.3).g*.28+texture2D(tN,p*7.1).r*.12+texture2D(tN,p*17.).g*.05;}
vec3 skyCol(vec3 d,float cloud){
 float y=max(d.y,0.),s=max(dot(d,SUND),0.);
 vec3 c=mix(hazeCol(d),vec3(.085,.21,.50),1.-exp(-y*3.6));
 c+=vec3(1.,.72,.42)*(pow(s,24.)*.22+pow(s,220.)*.6);
 if(cloud>0.&&d.y>.01){vec2 p=d.xz/(d.y+.16)*.075;float a=cl(p),b=cl(p+SUND.xz*.012);
  float k=smoothstep(.50,.68,a)*smoothstep(.02,.2,d.y)*cloud,l=clamp(.62+(a-b)*5.,0.,1.);
  c=mix(c,mix(vec3(.46,.50,.60),vec3(1.25,1.12,.98),l)+vec3(.9,.6,.35)*pow(s,8.)*.5,k*.9);}
 return c;}`;
// haze that warms toward the sun, shared by every material
T3.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\nvarying vec3 vFV;\n#endif';
T3.ShaderChunk.fog_vertex = '#ifdef USE_FOG\nvFV=mvPosition.xyz;\n#endif';
T3.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG\nvarying vec3 vFV;uniform vec3 fogColor;uniform float fogDensity;\n${HAZE}\n#endif`;
T3.ShaderChunk.fog_fragment = `#ifdef USE_FOG
 {float fd=length(vFV);vec3 fw=normalize((vec4(vFV,0.)*viewMatrix).xyz);gl_FragColor.rgb=mix(gl_FragColor.rgb,hazeCol(fw)*.88,(1.-exp(-fd*fogDensity))*exp(-max(fw.y,0.)*2.5));}
#endif`;

/* ---------- textures drawn in code ---------- */
function pnoise(P, s) { // tileable value noise, period P
  const g = new Float32Array(P * P); for (let i = 0; i < g.length; i++)g[i] = rand(); return (x, y) => { x *= P; y *= P; const X = Math.floor(x), Y = Math.floor(y); let u = x - X, v = y - Y; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const a = X % P, b = (X + 1) % P, c = Y % P * P, d = (Y + 1) % P * P; return mix(mix(g[c + a], g[c + b], u), mix(g[d + a], g[d + b], u), v) }
}
const poct = (P, o) => { const n = []; for (let i = 0; i < o; i++)n.push(pnoise(P << i)); return (x, y) => { let s = 0, a = .5, t = 0; for (const f of n) { s += a * f(x, y); t += a; a *= .55 } return s / t } };
const TEX = {}, repeat = t => { t.wrapS = t.wrapT = T3.RepeatWrapping; t.anisotropy = 8; return t };
function canvasTex(n, paint, srgb = true) { const c = document.createElement('canvas'); c.width = c.height = n; paint(c.getContext('2d'), n); const t = repeat(new T3.CanvasTexture(c)); if (srgb) t.colorSpace = T3.SRGBColorSpace; return t }
function normalTex(t, k) { // surface slope from brightness, tileable
  const c = t.image, n = c.width, s = c.getContext('2d').getImageData(0, 0, n, n).data, L = new Float32Array(n * n), d = new Uint8Array(n * n * 4); for (let i = 0; i < n * n; i++)L[i] = (s[i * 4] * .3 + s[i * 4 + 1] * .6 + s[i * 4 + 2] * .1) / 255;
  for (let j = 0; j < n; j++)for (let i = 0; i < n; i++) { const o = (j * n + i) * 4, l = L[j * n + (i + n - 1) % n], q = L[j * n + (i + 1) % n], u = L[(j + n - 1) % n * n + i], w = L[(j + 1) % n * n + i]; d[o] = clamp(.5 + (q - l) * k, 0, 1) * 255; d[o + 1] = clamp(.5 - (w - u) * k, 0, 1) * 255; d[o + 2] = L[j * n + i] * 255; d[o + 3] = 255 }
  const o = new Uint8Array(d.length); for (let j = 0; j < n; j++)o.set(d.subarray(j * n * 4, (j + 1) * n * 4), (n - 1 - j) * n * 4); // canvas textures are flipped
  const x = repeat(new T3.DataTexture(o, n, n)); x.magFilter = T3.LinearFilter; x.minFilter = T3.LinearMipmapLinearFilter; x.generateMipmaps = true; x.needsUpdate = true; return x
}
function pixels(g, n, f) { const im = g.createImageData(n, n); for (let j = 0, k = 0; j < n; j++)for (let i = 0; i < n; i++, k += 4) { const c = f(i / n, j / n); im.data[k] = c[0]; im.data[k + 1] = c[1]; im.data[k + 2] = c[2]; im.data[k + 3] = 255 } g.putImageData(im, 0, 0) }
const wrapDraw = (g, n, x, y, r, f) => { for (const ox of [-n, 0, n])for (const oy of [-n, 0, n])if (x + ox > -r && x + ox < n + r && y + oy > -r && y + oy < n + r) { g.save(); g.translate(x + ox, y + oy); f(); g.restore() } };
function makeTextures() {
  { const a = poct(4, 6), b = poct(5, 6), c = poct(32, 3), n = 256, d = new Uint8Array(n * n * 4); for (let j = 0, k = 0; j < n; j++)for (let i = 0; i < n; i++, k += 4) { const x = i / n, y = j / n; d[k] = clamp((a(x, y) - .5) * 1.7 + .5, 0, 1) * 255; d[k + 1] = clamp((b(x, y) - .5) * 1.7 + .5, 0, 1) * 255; d[k + 2] = c(x, y) * 255; d[k + 3] = 255 } const t = repeat(new T3.DataTexture(d, n, n)); t.magFilter = T3.LinearFilter; t.minFilter = T3.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; TEX.noise = t }
  TEX.grass = canvasTex(512, (g, n) => {
    const a = poct(6, 5); pixels(g, n, (x, y) => { const v = a(x, y); return [52 + v * 46, 54 + v * 44, 24 + v * 22] });
    for (let i = 0; i < 15000; i++) { const x = rr(0, n), y = rr(0, n), l = rr(6, 17), t = rr(0, TAU), v = rand(), dry = rand() < .3; g.strokeStyle = dry ? `rgb(${120 + v * 60},${108 + v * 48},${58 + v * 34})` : `rgb(${46 + v * 60},${62 + v * 58},${20 + v * 26})`; g.lineWidth = rr(.6, 1.7); wrapDraw(g, n, x, y, 18, () => { g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(Math.cos(t) * l * .5 + 2, Math.sin(t) * l * .5, Math.cos(t) * l, Math.sin(t) * l); g.stroke() }) }
  });
  TEX.dirt = canvasTex(512, (g, n) => {
    const a = poct(5, 7), b = poct(40, 3); pixels(g, n, (x, y) => { const v = a(x, y) * .65 + b(x, y) * .35; return [84 + v * 88, 63 + v * 70, 43 + v * 53] });
    for (let i = 0; i < 1500; i++) { const r = rand() < .06 ? rr(4, 9) : rr(.8, 3.2), v = rr(.7, 1.15), t = rr(0, 3), q = rr(.6, 1); wrapDraw(g, n, rr(0, n), rr(0, n), r * 2 + 3, () => { g.rotate(t); g.fillStyle = 'rgba(35,24,16,.5)'; g.beginPath(); g.ellipse(r * .25, r * .3, r * 1.1, r * q * 1.1, 0, 0, TAU); g.fill(); g.fillStyle = `rgb(${142 * v},${126 * v},${106 * v})`; g.beginPath(); g.ellipse(0, 0, r, r * q, 0, 0, TAU); g.fill(); g.fillStyle = 'rgba(255,240,215,.2)'; g.beginPath(); g.ellipse(-r * .25, -r * .2, r * .5, r * q * .45, 0, 0, TAU); g.fill() }) }
  });
  TEX.rock = canvasTex(512, (g, n) => {
    const a = poct(4, 7), b = poct(7, 5), c = poct(24, 4); pixels(g, n, (x, y) => { const cr = Math.min(1, Math.abs(b(x, y) - .5) * 14), st = Math.sin((y + a(x, y) * .22) * TAU * 7) * .5 + .5, v = (a(x, y) * .5 + c(x, y) * .3 + st * .2) * (.55 + .45 * cr); return [62 + v * 118, 59 + v * 108, 55 + v * 96] })
  });
  TEX.bough = canvasTex(256, (g, n) => { // conifer branch seen from above, stem from left to right
    g.lineCap = 'round'; const spray = (x, y, t, L, w) => { const ex = x + Math.cos(t) * L, ey = y + Math.sin(t) * L; g.strokeStyle = '#3b2b1c'; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(ex, ey); g.stroke(); for (let k = 0; k < L * 1.5; k++) { const f = rand(), px = mix(x, ex, f), py = mix(y, ey, f), s = rand() < .5 ? 1 : -1, v = rand(), l = rr(9, 17) * (1 - f * .4); g.strokeStyle = `rgb(${26 + v * 44},${48 + v * 52},${22 + v * 28})`; g.lineWidth = rr(1.4, 2.6); g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(t + s * rr(.5, 1)) * l, py + Math.sin(t + s * rr(.5, 1)) * l); g.stroke() } };
    for (let i = 0; i < 15; i++) { const f = i / 15, L = 98 * Math.sin(Math.PI * (f * .82 + .14)); for (const s of [-1, 1]) spray(12 + f * 205, 128, s * rr(.75, 1.05), L * rr(.8, 1), 2.4) } spray(4, 128, 0, 236, 5)
  });
  TEX.leaves = canvasTex(256, (g, n) => {
    g.strokeStyle = '#4b3a2a'; g.lineWidth = 3; for (let i = 0; i < 12; i++) { const t = rr(0, TAU); g.beginPath(); g.moveTo(128, 128); g.lineTo(128 + Math.cos(t) * 92, 128 + Math.sin(t) * 92); g.stroke() }
    for (let i = 0; i < 400; i++) { const t = rr(0, TAU), r = Math.sqrt(rand()) * 116, v = rand(); g.save(); g.translate(128 + Math.cos(t) * r, 128 + Math.sin(t) * r); g.rotate(rr(0, TAU)); g.fillStyle = `rgb(${98 + v * 104},${84 + v * 66},${22 + v * 26})`; g.beginPath(); g.ellipse(0, 0, rr(4, 7), rr(2.4, 4), 0, 0, TAU); g.fill(); g.restore() }
  });
  TEX.grassN = normalTex(TEX.grass, 1.1); TEX.dirtN = normalTex(TEX.dirt, 1.0); TEX.rockN = normalTex(TEX.rock, 2.2);
  for (const k of ['bough', 'leaves']) TEX[k].wrapS = TEX[k].wrapT = T3.ClampToEdgeWrapping
}

/* ---------- terrain material ---------- */
const U = { time: { value: 0 }, car: { value: new T3.Vector3() } };
const BUMP = `vec2 gd(sampler2D t,vec2 p){return texture2D(t,p).xy*2.-1.;}
vec3 tilt(vec3 n,vec3 G,float k){G-=n*dot(G,n);return normalize(n-G*k);}
vec3 tri(sampler2D t,vec3 p,vec3 w,float s){vec2 a=gd(t,p.xz*s),b=gd(t,p.zy*s),c=gd(t,p.xy*s);return w.y*vec3(a.x,0.,a.y)+w.x*vec3(0.,b.y,b.x)+w.z*vec3(c,0.);}`;
function terrainMaterial() {
  const m = new T3.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { tG: { value: TEX.grass }, tD: { value: TEX.dirt }, tR: { value: TEX.rock }, tN: { value: TEX.noise }, nG: { value: TEX.grassN }, nD: { value: TEX.dirtN }, nR: { value: TEX.rockN } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aux;varying vec3 vW,vGN;varying vec2 vA;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=position;vGN=normal;vA=aux;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
uniform sampler2D tG,tD,tR,tN,nG,nD,nR;varying vec3 vW,vGN;varying vec2 vA;vec3 gN;float gR;${BUMP}
vec3 two(sampler2D t,vec2 p,float a,float b){float f=smoothstep(6.,70.,length(vViewPosition));return mix(texture2D(t,p*a).rgb,texture2D(t,p.yx*b).rgb,.3+.5*f);}`)
      .replace('#include <map_fragment>', `{
 vec3 n=normalize(vGN);vec2 p=vW.xz;float big=texture2D(tN,p*.0045).r,mid=texture2D(tN,p*.043).g,fine=texture2D(tN,p*.31).b;
 vec3 g=two(tG,p,.36,.083);g*=mix(vec3(.80,.98,.62),vec3(1.42,1.16,.74),smoothstep(.3,.72,big*.7+mid*.3));
 vec3 d=two(tD,p,.23,.057)*mix(.78,1.12,mid);
 vec3 w=pow(abs(n),vec3(4.));w/=w.x+w.y+w.z;
 vec3 r=(two(tR,p,.12,.0137)*w.y+two(tR,vW.zy,.12,.0137)*w.x+two(tR,vW.xy,.12,.0137)*w.z)*mix(vec3(.74,.73,.76),vec3(1.32,1.2,1.06),texture2D(tN,vec2(p.x+p.y,vW.y*2.6)*.0031).g*.6+big*.4);
 float ad=abs(vA.x),rk=smoothstep(.83,.69,n.y+(mid-.5)*.16),tr=smoothstep(3.9,2.3,ad+(fine-.5)*1.7+(mid-.5)*1.4);
 float bare=smoothstep(.62,.8,mid*.6+fine*.4+(1.-n.y)*1.1);
 vec3 c=mix(g,d,max(bare*.8,tr));c=mix(c,r,rk*(1.-tr*.7));
 float rut=exp(-pow((ad-.82)*3.6,2.))*tr;c*=1.-rut*.30;c=mix(c,c*vec3(.95,1.05,.85),smoothstep(.45,.1,ad)*tr*.5);
 float hi=vW.y+(mid-.5)*46.+(big-.5)*50.,sn=smoothstep(118.,142.,hi)*smoothstep(.62,.80,n.y);
 float wet=smoothstep(1.1,.05,vW.y+(fine-.5)*.5);c=mix(c,d*.9,smoothstep(1.5,.5,vW.y)*.85);c*=1.-wet*.55;
 float nf=smoothstep(140.,10.,length(vViewPosition)),fl=max(bare*.8,tr);vec2 a=gd(nG,p*.36)*(1.-fl)+gd(nD,p*.23)*fl;
 vec3 G=mix(vec3(a.x,0.,a.y)*nf,tri(nR,vW,w,.12)*nf*.8+tri(nR,vW,w,.0137)*.9,rk*(1.-tr*.7));gN=tilt(n,G,mix(1.,.3,sn));
 c=mix(c,vec3(.80,.84,.90),sn);gR=mix(mix(.96,.42,wet),.7,sn);
 diffuseColor.rgb=c*mix(.42,1.,vA.y);}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gR;')
      .replace('#include <normal_fragment_maps>', 'normal=normalize((viewMatrix*vec4(gN,0.)).xyz);')
  }; return m
}

/* ---------- terrain mesh: quadtree, finer near the car ---------- */
const terrain = {
  seg: 36, tick: 0, nodes: new Map(), queue: [],
  init(scene) {
    this.group = new T3.Group(); scene.add(this.group); this.mat = terrainMaterial(); const n = this.seg + 3, ix = [];
    for (let j = 0; j < n - 1; j++)for (let i = 0; i < n - 1; i++) { const a = j * n + i; ix.push(a, a + n, a + 1, a + 1, a + n, a + n + 1) } this.index = new T3.BufferAttribute(new Uint16Array(ix), 1); this.build(this.node(0, 0, SIZE))
  },
  node(x, z, s) { const k = x + '|' + z + '|' + s; let n = this.nodes.get(k); if (!n) this.nodes.set(k, n = { k, x, z, s, mesh: null }); return n },
  build(nd) {
    const n = this.seg + 3, st = nd.s / this.seg, P = new Float32Array(n * n * 3), Q = new Float32Array(n * n * 3), A = new Float32Array(n * n * 2), e = Math.max(.35, st * .5); let lo = 1e9, hi = -1e9;
    for (let j = 0, k = 0; j < n; j++)for (let i = 0; i < n; i++, k++) {
      const I = clamp(i - 1, 0, this.seg), J = clamp(j - 1, 0, this.seg), x = nd.x - nd.s / 2 + I * st, z = nd.z - nd.s / 2 + J * st, h = height(x, z), a = (height(x + e, z) - h) / e, b = (height(x, z + e) - h) / e, l = 1 / Math.sqrt(a * a + b * b + 1);
      const skirt = i === 0 || j === 0 || i === n - 1 || j === n - 1; P[k * 3] = x; P[k * 3 + 1] = h - (skirt ? st * 1.5 : 0); P[k * 3 + 2] = z; Q[k * 3] = -a * l; Q[k * 3 + 1] = l; Q[k * 3 + 2] = -b * l; A[k * 2] = trail(x, z); A[k * 2 + 1] = field(S, x, z); lo = Math.min(lo, h); hi = Math.max(hi, h)
    }
    const g = new T3.BufferGeometry(); g.setIndex(this.index); g.setAttribute('position', new T3.BufferAttribute(P, 3)); g.setAttribute('normal', new T3.BufferAttribute(Q, 3)); g.setAttribute('aux', new T3.BufferAttribute(A, 2));
    g.boundingSphere = new T3.Sphere(new T3.Vector3(nd.x, (lo + hi) / 2, nd.z), Math.hypot(nd.s * .71, (hi - lo) / 2 + 2)); nd.mesh = new T3.Mesh(g, this.mat); nd.mesh.receiveShadow = true; nd.mesh.visible = false; nd.mesh.matrixAutoUpdate = false; this.group.add(nd.mesh)
  },
  update(p, budget) {
    this.tick++; const need = [], visit = nd => {
      nd.used = this.tick; const dx = Math.max(0, Math.abs(p.x - nd.x) - nd.s / 2), dz = Math.max(0, Math.abs(p.z - nd.z) - nd.s / 2), d = Math.hypot(dx, dz);
      if (nd.s > 16 && d < nd.s * 1.05) { const q = nd.s / 4, kids = [[-q, -q], [q, -q], [-q, q], [q, q]].map(o => this.node(nd.x + o[0], nd.z + o[1], nd.s / 2)), miss = kids.filter(k => !k.mesh); if (!miss.length) { nd.mesh.visible = false; kids.forEach(visit); return } kids.forEach(k => k.used = this.tick); need.push(...miss) }
      nd.mesh.visible = true
    };
    for (const n of this.nodes.values()) if (n.mesh) n.mesh.visible = false;
    visit(this.node(0, 0, SIZE)); const t = performance.now(); for (const n of need) { this.build(n); if (performance.now() - t > budget) break }
    if (this.tick % 120 === 0 && this.nodes.size > 500) for (const [k, n] of this.nodes) if (this.tick - n.used > 600 && n.s < SIZE) { if (n.mesh) { this.group.remove(n.mesh); n.mesh.geometry.dispose() } this.nodes.delete(k) }
    return need.length
  }
};

/* ---------- sky dome and water ---------- */
function makeSky(scene, renderer) {
  const mat = env => new T3.ShaderMaterial({ side: T3.BackSide, depthWrite: false, fog: false, uniforms: { tN: { value: TEX.noise } }, vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying vec3 d;${SKY}
void main(){vec3 v=normalize(d),c=skyCol(v,1.);${env ? 'if(v.y<0.)c=mix(c,vec3(.17,.15,.09),smoothstep(0.,-.12,v.y));' : 'c+=vec3(9.,7.,4.6)*smoothstep(.99985,.99995,dot(v,SUND));'}gl_FragColor=vec4(c,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`});
  const dome = new T3.Mesh(new T3.SphereGeometry(1800, 48, 32), mat(false)); dome.frustumCulled = false; dome.renderOrder = -1; scene.add(dome);
  const es = new T3.Scene(); es.add(new T3.Mesh(new T3.SphereGeometry(50, 48, 32), mat(true))); const pm = new T3.PMREMGenerator(renderer); scene.environment = pm.fromScene(es, 0, .1, 100).texture; return dome
}
function makeWater(scene) {
  const h = new Uint16Array(N * N); for (let i = 0; i < h.length; i++)h[i] = T3.DataUtils.toHalfFloat(H[i]);
  const t = new T3.DataTexture(h, N, N, T3.RedFormat, T3.HalfFloatType); t.minFilter = t.magFilter = T3.LinearFilter; t.needsUpdate = true;
  const m = new T3.ShaderMaterial({
    transparent: true, fog: true, uniforms: { ...T3.UniformsUtils.clone(T3.UniformsLib.fog), tN: { value: TEX.noise }, tH: { value: t }, time: U.time },
    vertexShader: `varying vec3 vW;\n#include <fog_pars_vertex>\nvoid main(){vW=position;vec4 mvPosition=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mvPosition;\n#include <fog_vertex>\n}`,
    fragmentShader: `varying vec3 vW;uniform sampler2D tH;uniform float time;
#ifdef USE_FOG
varying vec3 vFV;uniform float fogDensity;
#endif
${SKY}
float ht(vec2 p){return texture2D(tH,(p+${HALF}.)/${SIZE}.+${.5 / N}).r;}
float wv(vec2 p){return texture2D(tN,p*.021+time*vec2(.004,.003)).r*.6+texture2D(tN,p.yx*.07-time*vec2(.007,.002)).g*.28+texture2D(tN,p*.23+time*vec2(.01,-.012)).r*.12;}
void main(){vec3 V=vW-cameraPosition;float dist=length(V);V/=dist;float dep=max(0.,-ht(vW.xz)+(wv(vW.xz*2.)-.5)*.1);
 vec2 p=vW.xz;float e=.35,k=.55/(1.+dist*.012),a=wv(p);vec3 n=normalize(vec3((a-wv(p+vec2(e,0.)))*k/e*1.4,1.,(a-wv(p+vec2(0.,e)))*k/e*1.4));
 float f=.02+.98*pow(1.-max(dot(-V,n),0.),5.);vec3 R=reflect(V,n);R.y=abs(R.y)+.004;vec3 sk=skyCol(normalize(R),.8);
 vec3 Q=reflect(V,normalize(vec3(n.x*.22,1.,n.z*.22)));Q.y=abs(Q.y)+.004;float t=4.;for(int i=0;i<18;i++){vec3 q=vW+Q*t;float hh=ht(q.xz)+(hh_tree(q.xz));float hk=smoothstep(-2.-t*.03,2.+t*.03,hh-q.y);if(hk>0.){vec3 land=mix(vec3(.075,.085,.035),vec3(.16,.15,.14),smoothstep(60.,120.,q.y));land=mix(land,hazeCol(Q)*.88,1.-exp(-t*.0011));sk=mix(sk,land,hk);if(hk>.95)break;}t*=1.28;}
 vec3 body=mix(vec3(.16,.145,.085),vec3(.012,.045,.047),smoothstep(0.,2.6,dep));
 vec3 c=mix(body,sk,f);c+=vec3(1.,.8,.55)*pow(max(dot(normalize(R),SUND),0.),420.)*7.;
 float foam=smoothstep(.09,.0,dep)*smoothstep(.35,.7,texture2D(tN,p*.4+time*.01).b);c=mix(c,vec3(.75),foam*.4);
 gl_FragColor=vec4(c,mix(smoothstep(0.,.05,dep)*.55,1.,max(smoothstep(.0,1.9,dep),f)*smoothstep(0.,.12,dep)));
 #ifdef USE_FOG
 gl_FragColor.rgb=mix(gl_FragColor.rgb,hazeCol(V)*.88,1.-exp(-dist*fogDensity));
 #endif
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`.replace('void main(){vec3 V', 'float hh_tree(vec2 p){return smoothstep(.45,.62,texture2D(tN,p*.0045).g)*9.;}\nvoid main(){vec3 V')
  });
  const w = new T3.Mesh(new T3.PlaneGeometry(1500, 1500).rotateX(-Math.PI / 2), m); w.renderOrder = 1; scene.add(w)
}

/* ---------- geometry helper ---------- */
function merge(list) { // [geometry, matrix?] -> one geometry
  const gs = list.map(l => { const [g, m] = Array.isArray(l) ? l : [l]; const q = g.index ? g.toNonIndexed() : g.clone(); if (m) q.applyMatrix4(m); return q }), out = new T3.BufferGeometry();
  for (const k of ['position', 'normal', 'uv', 'color']) { if (!gs.every(g => g.attributes[k])) continue; const s = gs[0].attributes[k].itemSize, a = new Float32Array(gs.reduce((t, g) => t + g.attributes[k].count * s, 0)); let o = 0; for (const g of gs) { a.set(g.attributes[k].array, o); o += g.attributes[k].count * s } out.setAttribute(k, new T3.BufferAttribute(a, s)) } return out
}
const M4 = (x = 0, y = 0, z = 0, a = 0, b = 0, c = 0, s = 1, sy = s, sz = s) => new T3.Matrix4().compose(new T3.Vector3(x, y, z), new T3.Quaternion().setFromEuler(new T3.Euler(a, b, c)), new T3.Vector3(s, sy, sz));

/* ---------- trees: full models near, baked pictures far ---------- */
const solids = new Map(), bumps = new Map(), cellKey = (x, z) => (Math.floor(x / 8) + 500) * 1000 + Math.floor(z / 8) + 500;
const put = (m, x, z, o) => { const k = cellKey(x, z); (m.get(k) || m.set(k, []).get(k)).push(o) };
const around = (m, x, z, f) => { for (let i = -1; i < 2; i++)for (let j = -1; j < 2; j++) { const l = m.get(cellKey(x + i * 8, z + j * 8)); if (l) for (const o of l) f(o) } };
const sheet = (P, Nn, Uv, C) => { const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T3.Float32BufferAttribute(Nn, 3)); g.setAttribute('uv', new T3.Float32BufferAttribute(Uv, 2)); g.setAttribute('color', new T3.Float32BufferAttribute(C, 3)); return g };
function pineGeo() { // unit height 1
  const P = [], Q = [], V = [], C = []; for (let l = 0; l < 19; l++) {
    const f = l / 18, y = mix(.13, .955, f), L = mix(.21, .03, Math.pow(f, .85)) * rr(.88, 1.1), n = f > .85 ? 4 : 6, o = rr(0, 6);
    for (let b = 0; b < n; b++) {
      const a = o + b / n * TAU + rr(-.2, .2), c = Math.cos(a), s = Math.sin(a), w = L * .52, dr = rr(.25, .5) * L, len = L * rr(.85, 1.15), pt = (t, k) => { const r = t * len, yy = y + t * L * .22 - t * t * dr - Math.abs(k) * w * .28; return [c * r - s * k * w, yy, s * r + c * k * w] };
      for (const [k0, k1] of [[-1, 0], [0, 1]]) for (const [t0, t1] of [[0, .5], [.5, 1]]) for (const [t, k] of [[t0, k0], [t1, k0], [t1, k1], [t0, k0], [t1, k1], [t0, k1]]) { P.push(...pt(t, k)); Q.push(c * .7 - s * k * .3, .62, s * .7 + c * k * .3); V.push(t, k * .5 + .5); const v = mix(.32, 1.12, t) * mix(.75, 1.1, f); C.push(v, v, v * .95) }
    }
  } return sheet(P, Q, V, C)
}
function birchGeo() {
  const P = [], Q = [], V = [], C = [], n = new T3.Vector3(), a = new T3.Vector3(), b = new T3.Vector3(); for (let i = 0; i < 150; i++) {
    const t = rr(0, TAU), h = rand(), r = Math.sqrt(Math.sin(Math.PI * Math.pow(h, .8)) * .9 + .06) * rr(.3, 1.12) * (.15 + .07 * Math.sin(t * 2 + h * 9)), x = Math.cos(t) * r, z = Math.sin(t) * r, y = .3 + h * .64, w = rr(.05, .095);
    n.set(rr(-1, 1), rr(-.4, 1), rr(-1, 1)).normalize(); a.set(rr(-1, 1), rr(-1, 1), rr(-1, 1)).cross(n).normalize(); b.crossVectors(n, a);
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { P.push(x + (a.x * u + b.x * v) * w, y + (a.y * u + b.y * v) * w, z + (a.z * u + b.z * v) * w); const l = Math.hypot(x, z) + .02; Q.push(x / l * .7, .3 + h * .5, z / l * .7); V.push(u * .5 + .5, v * .5 + .5); const s = mix(.5, 1.1, r / .2) * mix(.75, 1.1, h); C.push(s, s, s) }
  } return sheet(P, Q, V, C)
}
const noFlip = s => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', T3.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0')) };
const forest = {
  kinds: [], NEAR: LOW ? 45 : 85, last: new T3.Vector3(1e9, 0, 0),
  init(scene, renderer) {
    const sway = `{vec3 ip=(instanceMatrix*vec4(0.,0.,0.,1.)).xyz;float q=time*1.3+ip.x*.1+ip.z*.13;transformed.x+=sin(q)*.007*position.y*position.y+sin(q*3.1+position.y*9.+position.x*20.)*.0016;transformed.z+=cos(q*.8)*.005*position.y*position.y;}`;
    const spec = [[pineGeo(), TEX.bough, '#54402f', .017], [birchGeo(), TEX.leaves, '#cfc8ba', .012]];
    spec.forEach(([leaf, map, bark, tr], id) => {
      const lm = new T3.MeshStandardMaterial({ map, alphaTest: .42, side: T3.DoubleSide, vertexColors: true, roughness: .85 });
      lm.onBeforeCompile = s => { noFlip(s); s.uniforms.time = U.time; s.vertexShader = 'uniform float time;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + sway); s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n#if NUM_DIR_LIGHTS>0\nreflectedLight.directDiffuse+=diffuseColor.rgb*directionalLights[0].color*.05;\n#endif') };
      const trunk = new T3.CylinderGeometry(tr * .18, tr, .97, 7, 3).translate(0, .465, 0), bm = new T3.MeshStandardMaterial({ color: bark, roughness: 1, bumpMap: TEX.rock, bumpScale: 2 });
      const cap = LOW ? 260 : 700, mk = (g, m) => { const i = new T3.InstancedMesh(g, m, cap); i.castShadow = i.receiveShadow = true; i.frustumCulled = false; scene.add(i); return i };
      const rt = new T3.WebGLRenderTarget(256, 512, { type: T3.HalfFloatType, generateMipmaps: true, minFilter: T3.LinearMipmapLinearFilter, magFilter: T3.LinearFilter }), sc = new T3.Scene();
      sc.add(new T3.Mesh(leaf, new T3.MeshBasicMaterial({ map, alphaTest: .3, side: T3.DoubleSide, vertexColors: true })), new T3.Mesh(trunk, new T3.MeshBasicMaterial({ color: bark })));
      const cam = new T3.OrthographicCamera(-.26, .26, 1.02, -.02, .1, 4); cam.position.set(0, 0, 2); renderer.setRenderTarget(rt); renderer.setClearColor(id ? 0x4a3608 : 0x0b1408, 0); renderer.clear(); renderer.render(sc, cam); renderer.setRenderTarget(null);
      const fm = new T3.MeshStandardMaterial({ map: rt.texture, alphaTest: .3, roughness: .95 }); fm.onBeforeCompile = s => {
        s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 ip=instanceMatrix[3].xyz,tc=cameraPosition-ip;tc.y=0.;tc=normalize(tc);vec3 rt=vec3(tc.z,0.,-tc.x);vec3 objectNormal=normalize(rt*position.x*4.+vec3(0.,.55,0.)+tc*.35);').replace('#include <begin_vertex>', 'vec3 transformed=rt*position.x+vec3(0.,position.y,0.);')
      };
      const far = new T3.InstancedMesh(new T3.PlaneGeometry(.52, 1.04).translate(0, .5, 0), fm, 6000); far.frustumCulled = false; scene.add(far);
      this.kinds.push({ leaf: mk(leaf, lm), trunk: mk(trunk, bm), far, cap, list: [] })
    });
    for (let i = 0; i < 24000; i++) {
      const a = rr(0, TAU), r = Math.sqrt(rand()) * 930, x = Math.cos(a) * r, z = Math.sin(a) * r, h = height(x, z), d = Math.abs(trail(x, z)); if (d < 5.5 || h < 1.6 || h > 125) continue;
      const den = fbm(x / 95, z / 95, 3) * 1.7 + .33 + sstep(420, 600, r) * .32; if (rand() > den || slope(x, z) < .76) continue; const sx = x - PATH[NP - 5].x, sz = z - PATH[NP - 5].z; if (Math.hypot(sx, sz) < 20 || Math.hypot(sx - SUN.x * 28, sz - SUN.z * 28) < 17) continue;
      const k = noise(x / 45 + 40, z / 45) + rr(-.3, .3) > .3 && h < 45 ? 1 : 0, s = k ? rr(7, 11.5) : rr(8, 18), L = this.kinds[k].list; if (L.length >= 5900) continue;
      L.push({ x, y: h - .15, z, s, r: rr(0, 6), c: rr(.78, 1.16) }); if (r < 760) put(solids, x, z, { x, z, r: s * (k ? .016 : .021) });
      const gi = Math.round((x + HALF) / CELL), gj = Math.round((z + HALF) / CELL); S[gj * N + gi] *= .72
    }
    const c = new T3.Color(); for (const k of this.kinds) { k.list.forEach((t, i) => { k.far.setMatrixAt(i, M4(t.x, t.y, t.z, 0, 0, 0, t.s)); k.far.setColorAt(i, c.setScalar(t.c)) }); k.far.count = k.list.length }
  },
  update(p) {
    if (p.distanceToSquared(this.last) < 100) return; this.last.copy(p); const c = new T3.Color(), zero = new T3.Matrix4().makeScale(0, 0, 0), R = this.NEAR * this.NEAR;
    for (const k of this.kinds) { let n = 0; k.list.forEach((t, i) => { const d = (t.x - p.x) ** 2 + (t.z - p.z) ** 2, near = d < R && n < k.cap; if (near) { const m = M4(t.x, t.y, t.z, 0, t.r, 0, t.s); k.leaf.setMatrixAt(n, m); k.trunk.setMatrixAt(n, m); k.leaf.setColorAt(n, c.setScalar(t.c)); n++ } if (near !== !!t.near) { t.near = near; k.far.setMatrixAt(i, near ? zero : M4(t.x, t.y, t.z, 0, 0, 0, t.s)); k.far.instanceMatrix.needsUpdate = true } }); k.leaf.count = k.trunk.count = n; k.leaf.instanceMatrix.needsUpdate = k.trunk.instanceMatrix.needsUpdate = true; if (k.leaf.instanceColor) k.leaf.instanceColor.needsUpdate = true }
  }
};

/* ---------- rocks ---------- */
function makeRocks(scene) {
  const mat = new T3.MeshStandardMaterial({ roughness: .95 }); mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, { tR: { value: TEX.rock }, nR: { value: TEX.rockN }, tN: { value: TEX.noise } }); s.vertexShader = 'varying vec3 vW,vGN;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=(instanceMatrix*vec4(position,1.)).xyz;vGN=normalize(mat3(instanceMatrix)*normal);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform sampler2D tR,tN,nR;varying vec3 vW,vGN;vec3 gN;${BUMP}`).replace('#include <map_fragment>', `{vec3 w=pow(abs(normalize(vGN)),vec3(4.));w/=w.x+w.y+w.z;vec3 c=texture2D(tR,vW.xz*.45).rgb*w.y+texture2D(tR,vW.zy*.45).rgb*w.x+texture2D(tR,vW.xy*.45).rgb*w.z;gN=tilt(normalize(vGN),tri(nR,vW,w,.45),.8);float ms=smoothstep(.45,.75,texture2D(tN,vW.xz*.16).r+vGN.y*.22-.12);c=mix(c*1.08,vec3(.11,.125,.04),ms*.7);diffuseColor.rgb*=c;}`).replace('#include <normal_fragment_maps>', 'normal=normalize((viewMatrix*vec4(gN,0.)).xyz);')
  };
  const shapes = [0, 1, 2].map(q => { const g = new T3.IcosahedronGeometry(1, 5), p = g.attributes.position, v = new T3.Vector3(), cuts = [...Array(9)].map(() => [new T3.Vector3(rr(-1, 1), rr(-.5, 1), rr(-1, 1)).normalize(), rr(.66, .9)]); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); for (const [n, d] of cuts) { const e = v.dot(n) - d; if (e > 0) v.addScaledVector(n, -e * .92) } v.multiplyScalar(1 + fbm(v.x * 2 + q * 9 + v.y, v.z * 2 + v.y * 1.7, 4) * .16); p.setXYZ(i, v.x, v.y, v.z) } // smooth normals across shared corners
    const m = new Map(); g.computeVertexNormals(); const n = g.attributes.normal, key = i => [p.getX(i), p.getY(i), p.getZ(i)].map(a => a.toFixed(3)).join(); for (let i = 0; i < p.count; i++) { const k = key(i), a = m.get(k) || m.set(k, new T3.Vector3()).get(k); a.x += n.getX(i); a.y += n.getY(i); a.z += n.getZ(i) } for (let i = 0; i < p.count; i++) { const a = m.get(key(i)).clone().normalize(); n.setXYZ(i, a.x, a.y, a.z) } return g });
  const L = [[], [], []], add = (x, z, r, big) => { const y = height(x, z), h = r * rr(.6, .9), c = rr(.8, 1.15); L[Math.floor(rand() * 3)].push([M4(x, y + (big ? h * .25 : -h * .35), z, rr(-.2, .2), rr(0, 6), rr(-.2, .2), r, h, r * rr(.8, 1)), c]); if (big) put(solids, x, z, { x, z, r: r * .85 }); else put(bumps, x, z, { x, z, r: r * .95, y: y - h * .35, h }) };
  for (let i = 0; i < 5000 && L[0].length + L[1].length + L[2].length < 420; i++) { const a = rr(0, TAU), r = rr(60, 720), x = Math.cos(a) * r, z = Math.sin(a) * r; const s = rr(.8, 2.8) * (rand() < .08 ? 1.7 : 1); if (Math.abs(trail(x, z)) > 5.5 + s * 1.6 && noise(x / 40, z / 40 + 70) > .15 && height(x, z) > -.8) add(x, z, s, true) }
  for (let i = 0; i < 1100; i++) { const p = PATH[Math.floor(rand() * NP)], o = rand() < .28 ? rr(-2.6, 2.6) : (rand() < .5 ? 1 : -1) * rr(2.8, 10); add(p.x + p.tz * o, p.z - p.tx * o, Math.abs(o) < 2.7 ? rr(.14, .32) : rr(.15, .6), false) }
  const c = new T3.Color(); L.forEach((l, i) => { const m = new T3.InstancedMesh(shapes[i], mat, l.length); l.forEach(([a, b], k) => { m.setMatrixAt(k, a); m.setColorAt(k, c.setScalar(b)) }); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; scene.add(m) })
}
function ground(x, z) { // what the tyres feel: terrain plus small rocks
  let h = height(x, z); around(bumps, x, z, o => { const d = ((x - o.x) ** 2 + (z - o.z) ** 2) / (o.r * o.r); if (d < 1) h = Math.max(h, o.y + o.h * Math.sqrt(1 - d)) }); return h
}

/* ---------- grass: patches of real blades around the car ---------- */
const grass = {
  P: 10, R: LOW ? 32 : 54, DEN: LOW ? 2.6 : 5.5, map: new Map(),
  init(scene) {
    this.scene = scene; const P = [], ix = [], Q = []; for (let b = 0; b < 5; b++) { const a = rr(0, TAU), c = Math.cos(a), s = Math.sin(a), ox = rr(-.2, .2), oz = rr(-.2, .2), h = rr(.55, 1), w = rr(.012, .02), l = rr(.1, .38), o = P.length / 3; for (const [t, k] of [[0, -1], [0, 1], [.55, -.8], [.55, .8], [1, 0]]) { P.push(ox + c * k * w - s * l * t * t, h * t, oz + s * k * w + c * l * t * t); Q.push(0, 1, 0) } ix.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4) }
    this.pos = new T3.Float32BufferAttribute(P, 3); this.nor = new T3.Float32BufferAttribute(Q, 3); this.ix = new T3.Uint16BufferAttribute(ix, 1);
    this.mat = new T3.MeshStandardMaterial({ side: T3.DoubleSide, roughness: .8 }); this.mat.onBeforeCompile = s => {
      noFlip(s); Object.assign(s.uniforms, { time: U.time, car: U.car, tN: { value: TEX.noise } });
      s.vertexShader = 'uniform float time;uniform vec3 car;uniform sampler2D tN;attribute vec4 off;varying vec3 vC;\n' + s.vertexShader.replace('#include <begin_vertex>', `float h1=fract(off.w*91.7),an=h1*6.283;vec3 transformed=position;transformed.xz=mat2(cos(an),-sin(an),sin(an),cos(an))*transformed.xz;
 float dc=distance(off.xyz,cameraPosition),sc=off.w*smoothstep(${this.R.toFixed(1)},${(this.R * .55).toFixed(1)},dc);transformed*=sc;
 float g=texture2D(tN,off.xz*.018-time*vec2(.035,.02)).r,b=position.y*position.y;transformed.xz+=vec2(.8,.45)*(g-.35)*b*.45*sc+sin(time*4.+off.x*3.+off.z*2.)*.02*b;
 vec3 aw=off.xyz-car;float cd=length(aw.xz),pu=smoothstep(1.9,.7,cd)*smoothstep(1.4,.6,abs(aw.y));transformed.y*=1.-pu*.8;transformed.xz+=normalize(aw.xz+.001)*pu*.25*b;
 transformed+=off.xyz;float big=texture2D(tN,off.xz*.0045).r,mid=texture2D(tN,off.xz*.043).g;vec3 ti=mix(vec3(.80,.98,.62),vec3(1.42,1.16,.74),smoothstep(.3,.72,big*.7+mid*.3));
 vC=mix(vec3(.045,.05,.014),mix(vec3(.17,.19,.05),vec3(.36,.30,.13),smoothstep(.35,1.,h1)),position.y)*ti;`);
      s.fragmentShader = 'varying vec3 vC;\n' + s.fragmentShader.replace('#include <map_fragment>', 'diffuseColor.rgb=vC;')
    }
  },
  patch(cx, cz) {
    const P = this.P, a = [], n = P * P * this.DEN; let y = 0; for (let i = 0; i < n; i++) { const x = cx + rr(0, P), z = cz + rr(0, P), d = Math.abs(trail(x, z)); if (d < 2.5 + noise(x * .7, z * .7) * .9) { if (!(d < .35 && rand() < .22)) continue } const h = height(x, z); if (h < .55 || h > 105 || rand() > .75 + noise(x * .25, z * .25) * .9) continue; if (slope(x, z) < .8) continue; a.push(x, h - .02, z, rr(.2, .52) * (d < 4 ? .55 : 1) * (rand() < .06 ? 1.7 : 1)); y = h }
    if (!a.length) return null; const g = new T3.InstancedBufferGeometry(); g.index = this.ix; g.setAttribute('position', this.pos); g.setAttribute('normal', this.nor); g.setAttribute('off', new T3.InstancedBufferAttribute(new Float32Array(a), 4)); g.instanceCount = a.length / 4; g.boundingSphere = new T3.Sphere(new T3.Vector3(cx + P / 2, y, cz + P / 2), P * 1.3); const m = new T3.Mesh(g, this.mat); m.receiveShadow = true; m.matrixAutoUpdate = false; this.scene.add(m); return m
  },
  update(p, budget) {
    const P = this.P, r = Math.ceil(this.R / P), ci = Math.floor(p.x / P), cj = Math.floor(p.z / P), t = performance.now(); let miss = 0;
    if (ci !== this.ci || cj !== this.cj) { this.ci = ci; this.cj = cj; this.want = []; for (let j = -r; j <= r; j++)for (let i = -r; i <= r; i++)if (i * i + j * j <= (r + .5) ** 2) this.want.push([ci + i, cj + j, i * i + j * j]); this.want.sort((a, b) => a[2] - b[2]); for (const [k, m] of this.map) { const [a, b] = k.split(',').map(Number); if (Math.abs(a - ci) > r + 1 || Math.abs(b - cj) > r + 1) { if (m) { this.scene.remove(m); m.geometry.dispose() } this.map.delete(k) } } }
    for (const [i, j] of this.want) { const k = i + ',' + j; if (this.map.has(k)) continue; if (performance.now() - t > budget) { miss++; break } this.map.set(k, this.patch(i * P, j * P)) } return miss
  }
};
function bakeSun() { // hillsides that block the low sun stay in shade
  const o = new Float32Array(N * N); for (let j = 0; j < N; j++)for (let i = 0; i < N; i++) { const x = i * CELL - HALF, z = j * CELL - HALF, y = H[j * N + i] + 1; let l = 1; for (let t = 10; t < 520; t *= 1.22) { const a = Math.round((x + SUN.x * t + HALF) / CELL), b = Math.round((z + SUN.z * t + HALF) / CELL); if (a < 0 || b < 0 || a >= N || b >= N) break; l = Math.min(l, clamp((y + SUN.y * t - H[b * N + a]) / (t * .09) + .5, 0, 1)); if (!l) break } o[j * N + i] = l } S.set(o)
}
