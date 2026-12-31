/* Vehicles: body shape, wheels and driving physics. Local axes: +z forward, +x left, y up from the ground. */
const CARS = [
  { id: 'wagon', name: 'Ridge wagon', note: 'Balanced and planted', nose: 2.14, tail: -2.2, fw: 1.4, rw: -1.36, cab: [1.02, -2.12], rake: .52, back: .13, roof: 1.95, mass: 2150, power: 165e3, pull: 15500, doors: [[.86, .02], [-.0, -.86]], wins: [[.62, .06], [-.04, -.82], [-1.0, -1.86]], rack: 1, spare: 1 },
  { id: 'pickup', name: 'Hauler pickup', note: 'Strongest pull, loose tail', nose: 2.34, tail: -2.78, fw: 1.6, rw: -1.72, cab: [1.16, -.98], rake: .56, back: .2, roof: 1.93, mass: 2350, power: 205e3, pull: 18500, doors: [[1.0, .16], [.14, -.72]], wins: [[.74, .2], [.1, -.66]], bed: [-1.08, -2.66], bar: 1 },
  { id: 'scout', name: 'Scout short', note: 'Light, quick to turn', nose: 1.86, tail: -1.76, fw: 1.16, rw: -1.14, cab: [.8, -1.68], rake: .4, back: .1, roof: 1.98, mass: 1650, power: 135e3, pull: 13000, doors: [[.66, -.36]], wins: [[.5, -.3], [-.46, -1.42]], spare: 1, rack: 1 }
];
const PAINTS = [['Trail green', '#3f4a2c'], ['Clay red', '#8c1f14'], ['Glacier white', '#d9dcd8'], ['Lake blue', '#1b4a6b'], ['Sand', '#a98d5f'], ['Graphite', '#23272b']];
const WR = .44, CG = .92, BELT = 1.27, LO = .62, HW = .9, ARCH = .57;

function loft(st, sec) { // skin a body from cross-sections placed along z
  const rows = st.map(sec), n = rows[0].length, P = [], ix = []; st.forEach((z, i) => rows[i].forEach(q => P.push(q[0], q[1], q[2] ?? z))); for (let i = 0; i < st.length - 1; i++)for (let j = 0; j < n - 1; j++) { const a = i * n + j, b = a + n; ix.push(a, a + 1, b, b, a + 1, b + 1) }
  const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.Float32BufferAttribute(P, 3)); g.setIndex(ix); g.computeVertexNormals(); const caps = [];
  for (const [i, s] of [[0, -1], [st.length - 1, 1]]) { const p = [], r = rows[i], z = st[i]; for (let j = 0; j < Math.floor((n - 1) / 2); j++) { const a = r[j], b = r[j + 1], c = r[n - 2 - j], d = r[n - 1 - j], q = s > 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c]; q.forEach(v => p.push(v[0], v[1], z)) } const c = new T3.BufferGeometry(); c.setAttribute('position', new T3.Float32BufferAttribute(p, 3)); c.computeVertexNormals(); caps.push(c) }
  return merge([g, ...caps])
}
const section = (lo, top, r, hw, crown) => { const h = []; const s = top - r; for (let i = 0; i <= 14; i++) { const y = mix(lo, Math.max(lo, s), i / 14); h.push([hw(y), y]) } const x0 = hw(Math.max(lo, s)); for (let i = 1; i <= 7; i++) { const a = i / 7 * Math.PI / 2; h.push([x0 - r + Math.cos(a) * r, Math.max(lo, s + Math.sin(a) * r)]) } for (let i = 1; i <= 8; i++) { const f = 1 - i / 8; h.push([(x0 - r) * f, Math.max(lo, top + crown * (1 - f * f))]) } return [...h, ...h.slice(0, -1).reverse().map(q => [-q[0], q[1]])] };
const spread = (a, b, n, extra = []) => [...new Set([...Array(n)].map((_, i) => mix(b, a, .5 + .5 * Math.cos(Math.PI * i / (n - 1)))).concat(extra).map(v => +v.toFixed(4)))].filter(v => v >= Math.min(a, b) && v <= Math.max(a, b)).sort((x, y) => x - y);
function rbox(w, h, d, r = .02) { const s = new T3.Shape(), a = w / 2 - r, b = h / 2 - r; s.moveTo(-a, -h / 2); s.lineTo(a, -h / 2); s.quadraticCurveTo(w / 2, -h / 2, w / 2, -b); s.lineTo(w / 2, b); s.quadraticCurveTo(w / 2, h / 2, a, h / 2); s.lineTo(-a, h / 2); s.quadraticCurveTo(-w / 2, h / 2, -w / 2, b); s.lineTo(-w / 2, -b); s.quadraticCurveTo(-w / 2, -h / 2, -a, -h / 2); const e = Math.min(r, d / 3) * .6; return new T3.ExtrudeGeometry(s, { depth: d - 2 * e, bevelEnabled: true, bevelSize: 0, bevelOffset: -e, bevelThickness: e, bevelSegments: 2, curveSegments: 3 }).translate(0, 0, -d / 2 + e) }
const tube = (pts, r, seg = 24) => new T3.TubeGeometry(new T3.CatmullRomCurve3(pts.map(p => new T3.Vector3(...p)), false, 'catmullrom', .12), seg, r, 8);
const cylX = (r, w, n = 20) => new T3.CylinderGeometry(r, r, w, n).rotateZ(Math.PI / 2), cylZ = (r, w, n = 28, r2 = r) => new T3.CylinderGeometry(r, r2, w, n).rotateX(Math.PI / 2);

const DIRT = { value: 0 }, LAMP = { value: 0 };
const mudCode = `vec3 mw=abs(vON);vec2 mp=mw.x>.6?vO.zy:mw.y>.6?vO.xz:vO.xy;float mn=texture2D(tN,mp*.55).r*.6+texture2D(tN,mp*2.3).g*.4,mud=smoothstep(.95-dirt*.75,1.25-dirt*.75,mn+smoothstep(1.45,.45,vO.y)*.55*step(.01,dirt))*min(1.,dirt*3.);mud=max(mud,smoothstep(.1,1.,dirt)*.35);`;
function muddy(m, pre = '', body = '', rough = '', post = '') {
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { dirt: DIRT, tN: { value: TEX.noise } }); s.vertexShader = 'varying vec3 vO,vON;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvO=position;vON=normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vO,vON;uniform float dirt;uniform sampler2D tN;float gM,gG;${pre}`)
      .replace('#include <color_fragment>', `{${mudCode}gG=0.;${body}mud*=1.-gG*.55;gM=mud;diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.15,.105,.066)*(.7+mn*.7),mud);}`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor=roughness;${rough}roughnessFactor=mix(roughnessFactor,.95,gM);`)
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=metalness*(1.-gM)*(1.-gG);')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat*=1.-gM;\n#endif' + post)
  }; m.customProgramCacheKey = () => pre + body + rough + post; return m
}
function paintMaterial(c, color) {
  const f = v => v.toFixed(3), quad = q => `sq(p,vec2(${f(q[0][0])},${f(q[0][1])}),vec2(${f(q[1][0])},${f(q[1][1])}),vec2(${f(q[2][0])},${f(q[2][1])}),vec2(${f(q[3][0])},${f(q[3][1])}))`;
  const k = c.rake / (c.roof - BELT), y0 = BELT + .055, y1 = c.roof - .13;
  const wins = c.wins.map(([a, b], i) => quad([[b, y0], [i ? a : a + .12, y0], [i ? a : a + .12 - (y1 - y0) * k, y1], [b, y1]]));
  const doors = c.doors.map(([a, b]) => quad([[b, LO + .1], [a, LO + .1], [a, BELT - .015], [b, BELT - .015]]));
  const pre = `float sg(vec2 p,vec2 a,vec2 b,inout float s){vec2 e=b-a,w=p-a;vec2 q=w-e*clamp(dot(w,e)/dot(e,e),0.,1.);s=min(s,(e.x*w.y-e.y*w.x));return dot(q,q);}
float sq(vec2 p,vec2 a,vec2 b,vec2 c,vec2 d){float s=1e9;float m=min(min(sg(p,a,b,s),sg(p,b,c,s)),min(sg(p,c,d,s),sg(p,d,a,s)));return s>0.?-sqrt(m):sqrt(m);}`;
  const body = `vec2 p;float w=9.,g=9.;vec3 an=abs(vON);
 if(an.x>.62){p=vO.zy;w=min(${wins.reduce((a, b) => `min(${a},${b})`)},9.)-.028;${doors.map(d => `g=min(g,abs(${d}-.03));`).join('')}
  vec2 fl=vec2(vO.z-(${f(c.rw - .02)}),vO.y-1.1);g=min(g,abs(length(max(abs(fl)-vec2(.05),0.))-.035)+step(0.,vO.x)*9.);}
 else if(vO.y>${f(BELT)}&&vON.z>.25){p=vO.xy;w=sq(p,vec2(-.70,${f(y0 - .005)}),vec2(.70,${f(y0 - .005)}),vec2(.61,${f(c.roof - .075)}),vec2(-.61,${f(c.roof - .075)}))-.03;}
 else if(vO.y>${f(BELT)}&&vON.z<-.4){p=vO.xy;w=sq(p,vec2(-.62,${f(y0 + .03)}),vec2(.62,${f(y0 + .03)}),vec2(.55,${f(c.roof - .17)}),vec2(-.55,${f(c.roof - .17)}))-.03;}
 else if(vON.z<-.6&&vO.y<${f(BELT)}){g=abs(max(abs(vO.x)-.72,abs(vO.y-1.0)-.25));}
 else if(vON.y>.5&&vO.y<${f(BELT + .08)}){g=min(abs(abs(vO.x)-(.66+.0*vO.z))+step(vO.z,${f(c.cab[0] - .1)})*9.,abs(vO.z-${f(c.nose - .13)})+step(.66,abs(vO.x))*9.);
  ${c.bed ? `float bd=max(abs(vO.x)-.74,max(vO.z-(${f(c.bed[0])}),(${f(c.bed[1])})-vO.z));if(bd<0.){diffuseColor.rgb=vec3(.018)+.012*step(.5,fract(vO.z*2.6))*step(fract(vO.z*2.6),.56);gG=.0;mud*=.6;gT=1.;}` : ''}}
 float aa=max(fwidth(w),.0008);gG=1.-smoothstep(-aa,aa,w);float seal=(1.-smoothstep(.018-aa,.018+aa,w))*(1.-gG);
 float ga=max(fwidth(g),.0008);float gp=(1.-smoothstep(.0035,.0035+ga,g))*min(1.,.0045/ga+.25);
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.012),max(seal,gp));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.006,.008,.009),gG);gT=max(gT,max(seal,gp));`;
  const m = new T3.MeshPhysicalMaterial({ color, metalness: .35, roughness: .42, clearcoat: 1, clearcoatRoughness: .06, envMapIntensity: 1.15 });
  return muddy(m, 'float gT=0.;' + pre, body, 'roughnessFactor=mix(mix(roughnessFactor,.85,gT),.04,gG);', '\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat*=1.-gT;\n#endif')
}

let WHEEL;
function wheelParts() {
  if (WHEEL) return WHEEL; const w = .135, R = WR, pr = [[.255, -w * .86], [.275, -w], [.33, -w * 1.1], [.385, -w * 1.06], [R - .03, -w * .94], [R - .012, -w * .75], [R - .01, 0]]; const full = [...pr, ...pr.slice(0, -1).reverse().map(p => [p[0], -p[1]])];
  const tyre = [new T3.LatheGeometry(full.map(p => new T3.Vector2(p[0], p[1])), 56).rotateZ(Math.PI / 2)];
  for (let i = 0; i < 30; i++) { const a = i / 30 * TAU; for (const [x, da, l, tw] of [[-.108, 0, .055, .25], [-.036, .5, .05, -.35], [.036, 0, .05, .35], [.108, .5, .055, -.25]]) { const t = a + da / 30 * TAU, m = new T3.Matrix4().makeRotationX(t).multiply(M4(x, R - .006, 0, 0, tw, 0)); tyre.push([new T3.BoxGeometry(l * 1.12, .022, .062), m]) } for (const s of [-1, 1]) tyre.push([new T3.BoxGeometry(.018, .05, .04), new T3.Matrix4().makeRotationX(a).multiply(M4(s * .138, R - .036, 0, 0, 0, s * .22))]) }
  const lathe = (p, n = 48) => new T3.LatheGeometry(p.map(q => new T3.Vector2(...q)), n).rotateZ(-Math.PI / 2), rim = [lathe([[.265, .118], [.258, .13], [.245, .125], [.236, .1], [.225, .02], [.225, -.12], [.26, -.125]]), lathe([[0, .075], [.05, .075], [.058, .068], [.06, .035]])];
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; for (const o of [-.13, .13]) rim.push([rbox(.03, .19, .036, .008), new T3.Matrix4().makeRotationX(a + o).multiply(M4(.062, .145, 0, 0, 0, -.12))]); rim.push([cylX(.011, .03, 6), new T3.Matrix4().makeRotationX(a + .5).multiply(M4(.066, .04, 0))]) }
  for (let i = 0; i < 18; i++) rim.push([cylX(.006, .012, 6), new T3.Matrix4().makeRotationX(i / 18 * TAU).multiply(M4(.13, .25, 0))]);
  return WHEEL = { tyre: merge(tyre), rim: merge(rim), disc: merge([cylX(.17, .02, 32), [rbox(.07, .1, .13, .02), M4(0, .12, -.09, -.6)]]) }
}
function buildCar(c, color) {
  const g = new T3.Group(), body = new T3.Group(); body.position.y = -CG; g.add(body);
  const blk = muddy(new T3.MeshStandardMaterial({ color: '#17181a', roughness: .72 })), rub = muddy(new T3.MeshStandardMaterial({ color: '#131313', roughness: .92 })), met = muddy(new T3.MeshStandardMaterial({ color: '#9b9ea1', metalness: .9, roughness: .34 })), alu = muddy(new T3.MeshStandardMaterial({ color: '#4c4f53', metalness: .85, roughness: .38 })), chrome = new T3.MeshStandardMaterial({ color: '#eef1f4', metalness: 1, roughness: .08 });
  const paint = paintMaterial(c, color), add = (geo, m) => { const o = new T3.Mesh(geo, m); o.castShadow = o.receiveShadow = true; body.add(o); return o };
  // lower body
  const arches = [c.fw, c.rw], ang = arches.flatMap(z => [...Array(25)].map((_, i) => z + Math.cos(i / 24 * Math.PI) * ARCH)), ay = WR + .1;
  const lo = z => { let y = LO; for (const a of arches) { const d = Math.abs(z - a); if (d < ARCH) y = Math.max(y, ay + Math.sqrt(ARCH * ARCH - d * d)) } return y };
  const end = (z, r) => { const d = Math.min(c.nose - z, z - c.tail); return d >= r ? 0 : r - Math.sqrt(Math.max(0, r * r - (r - d) ** 2)) };
  const top = z => (z > c.cab[0] - .15 ? mix(BELT + .015, BELT - .06, sstep(c.cab[0] - .15, c.nose, z)) : BELT + .015);
  const lower = loft(spread(c.tail, c.nose, 90, [...ang, c.nose - .01, c.nose - .03, c.tail + .01, c.tail + .03]), z => section(lo(z), top(z) - end(z, .09) * .8, .055, y => (HW - .03 * ((y - .98) / .36) ** 2) - end(z, .13), z > c.cab[0] - .2 ? .028 : .004));
  // cabin
  const [zf, zr] = c.cab, H1 = c.roof, smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25 }, B = BELT - .02;
  const ct = z => smin(smin(H1 + .018 * (1 - ((z - (zf + zr) / 2) / (zf - zr) * 2) ** 2), B + (zf - z) / c.rake * (H1 - B), .1), B + (z - zr) / c.back * (H1 - B), .1);
  const cabin = loft(spread(zr, zf, 110, [...Array(20)].map((_, i) => zr + i / 19 * c.back * 1.3)), z => section(B - .03, Math.max(B, ct(z)), .075, y => mix(HW - .045, HW - .17, (y - B) / (H1 - B)), .015));
  const shell = add(merge([lower, cabin]), paint); shell.name = 'shell';
  // black plastic, frame, bumpers
  const nz = c.nose, tz = c.tail, L = [];
  for (const z of arches) for (const s of [-1, 1]) { const f = new T3.TorusGeometry(ARCH + .012, .045, 8, 32, Math.PI).rotateY(Math.PI / 2); f.scale(1.5, 1, 1); L.push([f, M4(s * (HW - .015), ay, z)]); L.push([rbox(.03, .3, .3, .02), M4(s * (HW - .12), .5, z - ARCH - .03, 0, Math.PI / 2, 0)]) }
  L.push([rbox(1.42, .5, nz - tz - .25, .05), M4(0, .83, (nz + tz) / 2)], [rbox(1.0, .16, nz - tz - .5, .04), M4(0, .55, (nz + tz) / 2)]);
  L.push([rbox(1.74, .2, .2, .05), M4(0, .72, nz + .07)], [rbox(1.0, .13, .16, .04), M4(0, .56, nz + .06, .3)], [rbox(1.76, .17, .16, .05), M4(0, .7, tz - .06)]);
  L.push([rbox(1.36, .235, .05, .04), M4(0, 1.02, nz + .005)]);
  for (const s of [-1, 1]) { L.push([rbox(.12, .055, c.fw - c.rw - 2 * ARCH - .1, .02), M4(s * (HW + .0), .55, (c.fw + c.rw) / 2)]); L.push([rbox(.16, .2, .11, .04), M4(s * (HW + .12), BELT + .1, c.wins[0][0] + .1)], [cylX(.018, .16, 8), M4(s * (HW + .0), BELT + .03, c.wins[0][0] + .1)]); c.doors.forEach(d => L.push([rbox(.022, .032, .15, .008), M4(s * (HW + .012), BELT - .12, d[1] + .16)])); L.push([new T3.CylinderGeometry(.01, .01, .55, 6), M4(s * .32, BELT + .055, c.cab[0] + .015, 0, 0, s * 1.32)]) }
  L.push([tube([[-.62, .78, nz + .1], [-.6, 1.05, nz + .17], [-.45, 1.18, nz + .15], [.45, 1.18, nz + .15], [.6, 1.05, nz + .17], [.62, .78, nz + .1]], .028, 40)]);
  L.push([rbox(.1, .06, .55, .02), M4(-HW + .005, BELT - .07, c.fw - .45)], [tube([[-HW + .0, BELT - .06, c.fw - .62], [-HW + .02, BELT + .12, zf - .1], [-HW + .13, c.roof - .05, zf - c.rake - .02], [-HW + .13, c.roof + .12, zf - c.rake - .04]], .032, 24)], [rbox(.1, .12, .1, .02), M4(-HW + .13, c.roof + .15, zf - c.rake - .02)]);
  if (c.rack) { const a = zf - c.rake - .12, b = zr + .12, y = c.roof + .13; for (const s of [-1, 1]) { L.push(tube([[s * .7, y, a], [s * .7, y, b]], .018)); L.push(tube([[s * .7, y + .1, a - .1], [s * .7, y + .1, b]], .015)); for (let i = 0; i < 4; i++) L.push([new T3.CylinderGeometry(.012, .012, .2, 6), M4(s * .7, y - .0, mix(a - .1, b, i / 3))]) } const n = Math.round((a - b) / .2); for (let i = 0; i <= n; i++) L.push([cylX(.013, 1.4, 6), M4(0, y, mix(a, b, i / n))]); L.push([rbox(.42, .2, .62, .05), M4(.38, y + .11, b + .45)]) }
  if (c.bar) { const z = c.bed[0] - .1; L.push(tube([[-.8, BELT, z - .3], [-.72, c.roof - .05, z], [-.6, c.roof + .03, z], [.6, c.roof + .03, z], [.72, c.roof - .05, z], [.8, BELT, z - .3]], .038, 50)); for (const s of [-1, 1]) L.push([rbox(.06, .05, c.bed[0] - c.bed[1] + .1, .02), M4(s * .82, BELT + .035, (c.bed[0] + c.bed[1]) / 2)]) }
  add(merge(L), blk);
  // metal and lamps
  const Q = []; for (let i = 0; i < 4; i++) Q.push([rbox(.8, .014, .03, .005), M4(0, .95 + i * .046, nz + .035)]); Q.push([cylX(.045, .3, 20), M4(0, .73, nz + .18)], [rbox(.5, .035, .1, .01), M4(0, .82, nz + .15)]); for (const s of [-1, 1]) Q.push([new T3.TorusGeometry(.045, .014, 8, 16), M4(s * .52, .66, nz + .19, 0, .4 * s, 0)]); Q.push([cylZ(.032, .3, 14), M4(-.5, .5, tz - .02)], [rbox(1.0, .02, .5, .01), M4(0, .47, nz - .13, -.4)]); add(merge(Q), met);
  const lampY = 1.02, ring = [], bowl = [], lens = []; for (const s of [-1, 1]) { ring.push([new T3.TorusGeometry(.105, .013, 10, 36), M4(s * .56, lampY, nz + .045)]); bowl.push([new T3.SphereGeometry(.1, 28, 12, 0, TAU, 0, 1.3).rotateX(-Math.PI / 2).scale(1, 1, -.55), M4(s * .56, lampY, nz + .06)]); lens.push([cylZ(.045, .03, 20), M4(s * .56, lampY, nz + .035)]) }
  add(merge(ring), blk); add(merge(bowl), chrome).castShadow = false;
  const hl = new T3.MeshStandardMaterial({ color: '#fff', emissive: '#ffedcc', emissiveIntensity: .4, roughness: .2 }), tl = new T3.MeshPhysicalMaterial({ color: '#6d0606', emissive: '#ff1a08', emissiveIntensity: .12, roughness: .15, clearcoat: 1 }), am = new T3.MeshPhysicalMaterial({ color: '#c25a08', roughness: .2, clearcoat: 1 });
  if (c.rack || c.bar) { const y = c.roof + .1, z = zf - c.rake + .02; add(merge([[rbox(1.12, .09, .07, .02), M4(0, y, z)], [rbox(.04, .1, .05, .01), M4(-.45, y - .06, z)], [rbox(.04, .1, .05, .01), M4(.45, y - .06, z)]]), blk); for (let i = 0; i < 12; i++) lens.push([rbox(.075, .055, .02, .008), M4(-.5 + i / 11, y, z + .035)]) }
  add(merge(lens), hl).castShadow = false;
  const glass = new T3.MeshPhysicalMaterial({ color: '#fff', transparent: true, opacity: .16, roughness: .02, clearcoat: 1 }); add(merge([-1, 1].map(s => [new T3.SphereGeometry(.18, 28, 10, 0, TAU, 0, .58).rotateX(Math.PI / 2).scale(1, 1, .6), M4(s * .56, lampY, nz - .035)])), glass).castShadow = false;
  add(merge([-1, 1].flatMap(s => [[rbox(.11, .3, .05, .03), M4(s * .77, 1.02, tz - .005)]])), tl); add(merge([-1, 1].flatMap(s => [[rbox(.12, .06, .04, .015), M4(s * .56, .87, nz + .02)], [rbox(.02, .04, .1, .008), M4(s * HW, 1.12, c.fw - .66)]])), am);
  const pl = canvasTex(256, (x, n) => { x.fillStyle = '#e9e6da'; x.fillRect(0, 0, n, n); x.fillStyle = '#1c2a22'; x.font = '700 120px "Saira Condensed",sans-serif'; x.textAlign = 'center'; x.setTransform(1, 0, 0, 2.6, 0, 0); x.fillText('TRL 48', 128, 88, 236) }), pm = new T3.MeshStandardMaterial({ map: pl, roughness: .5 }); for (const [z, r, y] of [[nz + .175, 0, .71], [tz - .145, Math.PI, .7]]) { const q = add(new T3.PlaneGeometry(.42, .1), pm); q.position.set(z > 0 ? 0 : .35, y, z); if (z > 0) q.visible = false; q.rotation.y = r }
  // wheels
  const W = wheelParts(), wheels = []; for (const [x, z] of [[.79, c.fw], [-.79, c.fw], [.79, c.rw], [-.79, c.rw]]) { const h = new T3.Group(), sp = new T3.Group(); h.add(sp); h.position.set(x, WR - CG, z); for (const [q, m] of [[W.tyre, rub], [W.rim, alu]]) { const o = new T3.Mesh(q, m); o.castShadow = o.receiveShadow = true; sp.add(o) } const d = new T3.Mesh(W.disc, met); h.add(d); if (x < 0) { sp.children.forEach(o => o.rotation.y = Math.PI); } g.add(h); wheels.push({ h, sp }) }
  if (c.spare) { const s = new T3.Group(); for (const [q, m] of [[W.tyre, rub], [W.rim, alu]]) { const o = new T3.Mesh(q, m); o.castShadow = true; s.add(o) } s.rotation.y = Math.PI / 2; s.scale.setScalar(.88); s.position.set(-.08, 1.06, tz - .15); body.add(s) }
  const axles = [0, 1].map(() => { const a = new T3.Mesh(merge([cylX(.045, 1.4, 12), [new T3.SphereGeometry(.13, 16, 12), M4(.1, 0, 0)]]), blk); a.castShadow = true; g.add(a); return a });
  const springs = wheels.map((w, i) => { const pts = []; for (let k = 0; k <= 90; k++) { const a = k / 90 * TAU * 6; pts.push(new T3.Vector3(Math.cos(a) * .06, k / 90, Math.sin(a) * .06)) } const m = new T3.Mesh(new T3.TubeGeometry(new T3.CatmullRomCurve3(pts), 110, .011, 5), new T3.MeshStandardMaterial({ color: '#a3201a', roughness: .45 })); g.add(m); return m });
  return { g, wheels, axles, springs, paint, hl, tl }
}

/* ---------- driving physics: rigid body on four sprung wheels ---------- */
const V3 = (x, y, z) => new T3.Vector3(x, y, z);
class Truck {
  constructor(spec) { this.c = spec; this.p = V3(); this.v = V3(); this.w = V3(); this.q = new T3.Quaternion(); this.steer = 0; this.thr = 0; this.rpm = 900; this.gear = 1; this.hit = 0; const m = spec.mass, L = spec.nose - spec.tail; this.I = V3(m * (L * L + 2.2) / 12, m * (L * L + 3.4) / 12.5, m * .72); this.wheels = [[.79, spec.fw], [-.79, spec.fw], [.79, spec.rw], [-.79, spec.rw]].map(([x, z]) => ({ x, z, comp: .16, len: 0, ang: 0, spin: 0, load: 0, slip: 0, on: false, pt: V3() })) }
  place(x, z, yaw) { this.q.setFromAxisAngle(V3(0, 1, 0), yaw); this.p.set(x, height(x, z) + CG + .12, z); this.v.set(0, 0, 0); this.w.set(0, 0, 0); this.steer = this.thr = 0; const e = 1.2, n = V3(height(x - e, z) - height(x + e, z), 2 * e, height(x, z - e) - height(x, z + e)).normalize(); this.q.premultiply(new T3.Quaternion().setFromUnitVectors(V3(0, 1, 0), n)) }
  step(dt, inp) {
    const c = this.c, m = c.mass, { p, v, w, q } = this, F = V3(0, -9.81 * m, 0), Tq = V3(), up = V3(0, 1, 0).applyQuaternion(q), fw = V3(0, 0, 1).applyQuaternion(q), lf = V3(1, 0, 0).applyQuaternion(q), sp = v.dot(fw), a = V3(), b = V3(), r = V3(), ff = V3(), sd = V3(), n = V3();
    const lim = mix(.60, .13, clamp(Math.abs(sp) / 30, 0, 1)); this.steer += clamp(inp.steer * lim - this.steer, -dt * 1.9, dt * 1.9); this.thr += clamp(inp.gas - this.thr, -dt * 5, dt * 3.2);
    const rev = inp.brake > .05 && sp < 1.2 && inp.gas < .05, brake = rev ? 0 : inp.brake, force = rev ? -c.pull * .55 * inp.brake * (sp < -7 ? 0 : 1) : Math.min(c.pull, c.power / Math.max(4, Math.abs(sp))) * this.thr, idle = !rev && this.thr < .03 && brake < .05;
    let grounded = 0; this.water = 0; const push = (f, at) => { F.add(f); Tq.add(a.crossVectors(at, f)) };
    this.wheels.forEach((k, i) => {
      const front = i < 2, hard = r.set(k.x, WR - CG + .16, k.z).applyQuaternion(q).add(p), cx = hard.x - up.x * .32, cy = hard.y - up.y * .32, cz = hard.z - up.z * .32; // fully drooped wheel centre
      const st = front ? this.steer : 0, hd = b.copy(fw).multiplyScalar(Math.cos(st)).addScaledVector(lf, Math.sin(st)); let pen = -1; for (const s of [-.24, 0, .24]) pen = Math.max(pen, ground(cx + hd.x * s, cz + hd.z * s) + Math.sqrt(WR * WR - s * s) - (cy + hd.y * s));
      const comp = clamp(pen / Math.max(.45, up.y), 0, .5), rate = (comp - k.comp) / dt; k.on = comp > 0; k.rate = rate; k.comp = comp; const e = .3; n.set(ground(cx - e, cz) - ground(cx + e, cz), 2 * e, ground(cx, cz - e) - ground(cx, cz + e)).normalize();
      const at = V3(cx, cy, cz).addScaledVector(up, comp).addScaledVector(n, -WR); k.pt.copy(at); at.sub(p); k.n = n.clone(); const depth = -(p.y + at.y); if (depth > 0) this.water = Math.max(this.water, depth);
      if (!k.on || up.y < .1) { k.load = 0; k.slip = 0; k.spin += ((force ? Math.sign(force) * 60 : 0) - k.spin) * dt * (force ? 1.2 : .5); k.ang += k.spin * dt; return }
      grounded++; const kk = c.mass * 15.5, other = this.wheels[i ^ 1].comp, f = Math.max(0, comp * kk + (comp > .32 ? (comp - .32) * m * 95 : 0) + clamp(rate, -4, 4) * m * (rate > 0 ? 1.5 : 2.0) + (comp - other) * m * 4.2); k.load = f;
      push(n.clone().multiplyScalar(f), at);
      ff.copy(hd).addScaledVector(n, -hd.dot(n)).normalize(); sd.crossVectors(n, ff); const vc = V3().crossVectors(w, at).add(v), vl = vc.dot(ff), vs = vc.dot(sd);
      const X = p.x + at.x, Z = p.z + at.z, d = Math.abs(trail(X, Z)), y = p.y + at.y; let mu = d < 3.4 ? 1.02 : .86; if (y < .5) mu = .72; if (y > 120) mu = .55; k.surf = y < .1 ? 2 : d < 3.4 ? 1 : 0; const hb = !front && inp.hand; if (hb) mu *= .62;
      const cap = mu * f, keep = m / 4 / dt * .28; let want = force / 4; const res = brake * m * 3.6 + (hb ? m * 3 : 0) + (idle ? (Math.abs(sp) < 1 ? m * 1.8 : m * .28) : m * .035); want -= Math.sign(vl) * Math.min(res, Math.abs(vl) * keep);
      const fx = clamp(want, -cap, cap), side = Math.sqrt(Math.max(.12, 1 - (fx / (cap + 1)) ** 2 * .85)) * cap, sa = Math.atan2(Math.abs(vs), Math.abs(vl) + .6), fy = -Math.sign(vs) * Math.min(Math.abs(vs) * keep, side * Math.min(1, sa * 7) * (1 - .18 * sstep(.25, .9, sa)));
      push(ff.clone().multiplyScalar(fx).addScaledVector(sd, fy), at.clone().addScaledVector(up, .22)); // small lift keeps roll believable
      const spinv = hb ? 0 : vl / WR + (Math.abs(want) > cap ? Math.sign(want) * Math.min(3, Math.abs(want) / (cap + 400)) * 14 : 0); k.spin += (spinv - k.spin) * Math.min(1, dt * 14); k.ang += k.spin * dt; k.slip = clamp(Math.abs(vs) * .22 + Math.abs(k.spin * WR - vl) * .25, 0, 1.6)
    });
    const wd = clamp(this.water, 0, 1.6), sv = v.length(); F.addScaledVector(v, -(.9 * sv + 25 + wd * (260 + sv * 420))); if (wd > .7) F.y += (wd - .7) * m * 5;
    // body panels touching the ground
    let scrape = 0; for (const [x, y, z] of [[.8, .55, c.nose], [-.8, .55, c.nose], [.8, .55, c.tail], [-.8, .55, c.tail], [.85, 1.25, c.nose - .2], [-.85, 1.25, c.nose - .2], [.85, 1.25, c.tail + .2], [-.85, 1.25, c.tail + .2], [.7, c.roof, .3], [-.7, c.roof, .3], [.7, c.roof, c.cab[1] + .2], [-.7, c.roof, c.cab[1] + .2], [0, .5, 0]]) { r.set(x, y - CG, z).applyQuaternion(q); const g = height(p.x + r.x, p.z + r.z) - (p.y + r.y); if (g > 0) { const vc = V3().crossVectors(w, r).add(v), f = Math.max(0, g * m * 60 - vc.y * m * 2.2); const h = V3(-vc.x, 0, -vc.z), hl = h.length(); if (hl > .01) h.multiplyScalar(Math.min(f * .45, hl * m * 3) / hl); h.y = f; push(h, r); scrape = Math.max(scrape, hl) } } this.scrape = scrape;
    // trees and boulders
    for (const oz of [c.nose - .75, 0, c.tail + .75]) { const X = p.x + fw.x * oz, Z = p.z + fw.z * oz; around(solids, X, Z, o => { const dx = X - o.x, dz = Z - o.z, d = Math.hypot(dx, dz), g = o.r + .88 - d; if (g > 0 && d > .001) { const N = V3(dx / d, 0, dz / d), R = V3(fw.x * oz, 0, fw.z * oz), vn = V3().crossVectors(w, R).add(v).dot(N); p.addScaledVector(N, g * .5); if (vn < 0) { const rn = R.x * N.z - R.z * N.x, j = -vn * 1.25 / (1 / m + rn * rn / this.I.y); v.addScaledVector(N, j / m); w.y -= rn * j / this.I.y; this.hit = Math.max(this.hit, -vn) } } }) }
    if (!grounded) { Tq.addScaledVector(a.crossVectors(up, V3(0, 1, 0)), m * 1.6); w.multiplyScalar(1 - dt * .7) } else if (up.y > .3 && up.y < .85) Tq.addScaledVector(a.crossVectors(up, V3(0, 1, 0)), m * 3.5);
    const R0 = Math.hypot(p.x, p.z); if (R0 > 800) F.add(V3(-p.x, 0, -p.z).multiplyScalar(m * .02 * (R0 - 800) / R0));
    v.addScaledVector(F, dt / m); const lt = Tq.applyQuaternion(b.set(0, 0, 0) && q.clone().invert()); lt.set(lt.x / this.I.x, lt.y / this.I.y, lt.z / this.I.z).applyQuaternion(q); w.addScaledVector(lt, dt).multiplyScalar(1 - dt * .35); if (w.length() > 9) w.setLength(9);
    p.addScaledVector(v, dt); const h = dt / 2, dq = new T3.Quaternion(w.x * h, w.y * h, w.z * h, 0).multiply(q); q.set(q.x + dq.x, q.y + dq.y, q.z + dq.z, q.w + dq.w).normalize();
    this.speed = sp; this.grounded = grounded; const G = [0, 6, 11, 17, 25, 60]; if (rev || sp < -.5) this.gear = -1; else { if (this.gear < 1) this.gear = 1; if (sp > G[this.gear] && this.gear < 5) this.gear++; else if (this.gear > 1 && sp < G[this.gear - 1] * .72) this.gear-- } const g0 = this.gear > 0 ? G[this.gear] : 7, avg = this.wheels.reduce((s, k) => s + Math.abs(k.spin), 0) / 4 * WR; this.rpm += (clamp(900 + avg / (this.gear === 5 ? 38 : g0) * 3900 + this.thr * 500, 850, 5400) - this.rpm) * Math.min(1, dt * 9)
  }
}
function poseCar(car, t) {
  car.g.position.copy(t.p); car.g.quaternion.copy(t.q); t.wheels.forEach((k, i) => { const w = car.wheels[i], y = WR - CG + .16 - .32 + k.comp; w.y = w.y === undefined ? y : w.y + (y - w.y) * .6; w.h.position.set(k.x, w.y, k.z); w.h.rotation.y = i < 2 ? t.steer : 0; w.sp.rotation.x = k.ang; const s = car.springs[i], top = .2, b = w.y + .05; s.position.set(k.x * .62, b, k.z - (i < 2 ? .1 : -.1)); s.scale.set(1, Math.max(.05, top - b), 1) });
  car.axles.forEach((a, i) => { const l = car.wheels[i * 2], r = car.wheels[i * 2 + 1]; a.position.set(0, (l.y + r.y) / 2, i ? t.c.rw : t.c.fw); a.rotation.z = Math.atan2(l.y - r.y, 1.58) })
}
