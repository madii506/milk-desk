// milk — hero: a carton pours a stream of milk into a live milk pool; rings run outward forever.
import * as THREE from './three.module.min.js';
import { RoundedBoxGeometry } from './RoundedBoxGeometry.js';

const hero = document.getElementById('top');
const canvas = document.getElementById('gl');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mobile = matchMedia('(max-width: 720px)').matches;
let renderer;
if (/[?&]nogl/.test(location.search)) hero.classList.add('nogl');
else {
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
  catch (e) { hero.classList.add('nogl'); }
}
const ready = () => { window.__heroReady = true; dispatchEvent(new Event('milk:heroready')); };
if (renderer) start().catch(() => { hero.classList.add('nogl'); ready(); });
else ready();

async function start() {
  // while the intro plays, do the heavy WebGL setup only once the milk covers the screen
  if (document.documentElement.classList.contains('intro')) {
    await new Promise((r) => { addEventListener('milk:covered', r, { once: true }); setTimeout(r, 4000); });
  }
  const BG = new THREE.Color('#1D50DA');
  renderer.setClearColor(BG, 1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  let dpr = Math.min(devicePixelRatio || 1, mobile ? 1.25 : 1.5);
  renderer.setPixelRatio(dpr);

  // studio light for reflections: a blue dome with soft white panels
  const env = new THREE.Scene();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(50, 48, 24), new THREE.MeshBasicMaterial({ side: THREE.BackSide, vertexColors: true }));
  { const c = [], p = dome.geometry.attributes.position, top = new THREE.Color('#5a8dff'), mid = new THREE.Color('#1a48d0'), bot = new THREE.Color('#0a2378');
    for (let i = 0; i < p.count; i++) { const y = p.getY(i) / 50, col = y > 0 ? mid.clone().lerp(top, y) : mid.clone().lerp(bot, -y); c.push(col.r, col.g, col.b); }
    dome.geometry.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); }
  env.add(dome);
  const panel = (w, h, x, y, z, i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(i, i, i * 1.08), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m); };
  panel(30, 6, 0, 30, 6, 3.2); panel(10, 16, -26, 8, 14, 1.6); panel(8, 14, 24, 10, -10, 1.2);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const scene = new THREE.Scene();
  scene.environment = pmrem.fromScene(env, 0.02).texture;
  scene.fog = new THREE.Fog(BG, 4.5, 15);
  scene.add(new THREE.HemisphereLight(0xb8d2ff, 0x1238b8, 0.25));

  const CX = 2.6;
  const U = { uTime: { value: 0 } };
  const MILK = new THREE.MeshStandardMaterial({ color: 0xf3f7ff, roughness: 0.09, metalness: 0, envMapIntensity: 0.85 });

  // ---- the pool: rings running out from where the stream lands (displaced in the vertex shader)
  const seg = mobile ? 130 : 210;
  const g = new THREE.PlaneGeometry(40, 40, seg, seg); g.rotateX(-Math.PI / 2); g.translate(CX, 0, -6);
  const poolMat = MILK.clone();
  poolMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      uniform float uTime;
      const float CX = ${CX.toFixed(2)};
      float gr(float r){ return exp(-r/2.8)/(1.0+0.15*r); }
      float hgt(float r){
        float w = 0.085*sin(r*3.6 - uTime*1.9)*gr(r)*smoothstep(0.0,0.35,r);
        float dip = -0.1*exp(-r*r/0.05) + 0.05*exp(-pow(r-0.22,2.0)/0.006);
        return w + dip;
      }
      float dhr(float r){ float e=0.002; return (hgt(r+e)-hgt(max(r-e,0.0)))/(2.0*e); }`)
      .replace('#include <beginnormal_vertex>', `
        float rx_ = position.x - CX, rz_ = position.z; float rr_ = max(length(vec2(rx_, rz_)), 1e-4);
        float d_ = dhr(rr_);
        vec3 objectNormal = normalize(vec3(-d_*rx_/rr_, 1.0, -d_*rz_/rr_));
        #ifdef USE_TANGENT
          vec3 objectTangent = vec3( tangent.xyz );
        #endif`)
      .replace('#include <begin_vertex>', `vec3 transformed = vec3(position); transformed.y += hgt(rr_);`);
  };
  scene.add(new THREE.Mesh(g, poolMat));

  const key = new THREE.SpotLight(0xffffff, 260, 30, 0.38, 0.85, 1.6);
  key.position.set(CX - 1.5, 8, 4); key.target.position.set(CX + 0.3, 0.4, 0); scene.add(key, key.target);
  const keyC = new THREE.DirectionalLight(0xffffff, 1.5); keyC.position.set(-2, 4, 7); keyC.target.position.set(CX + 1, 1.6, 0); scene.add(keyC, keyC.target);
  const rim = new THREE.DirectionalLight(0x8fc0ff, 1.4); rim.position.set(5, 3, -4); scene.add(rim);

  // ---- the carton
  const tl = new THREE.TextureLoader();
  const load = (u) => new Promise((r, j) => tl.load(u, (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; r(t); }, undefined, j));
  const [front, side] = await Promise.all([load('/assets/label-front.png'), load('/assets/label-side.png')]);
  const CW = 1, CD = 1, CH = 1.6, R = 0.45, FIN = 0.16;
  const paper = (o) => new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4, metalness: 0, fog: false, ...o });
  const carton = new THREE.Group();
  const body = new THREE.Mesh(new RoundedBoxGeometry(CW, CH, CD, 6, 0.03),
    [paper({ map: side }), paper({ map: side }), paper({ color: 0xf6f8ff }), paper({ color: 0xf6f8ff }), paper({ map: front }), paper({ map: side })]);
  body.position.y = CH / 2; carton.add(body);
  const roofMat = paper({ color: 0xf4f7ff, side: THREE.DoubleSide }), gable = paper({ color: 0xdfe7fa, side: THREE.DoubleSide });
  const tri = (pts, mat) => { const gg = new THREE.BufferGeometry().setFromPoints(pts); gg.computeVertexNormals(); return new THREE.Mesh(gg, mat); };
  const hw = CW / 2 - 0.004, hd = CD / 2 - 0.004, y0 = CH - 0.004, y1 = CH + R;
  const FL = new THREE.Vector3(-hw, y0, hd), FR = new THREE.Vector3(hw, y0, hd), BL = new THREE.Vector3(-hw, y0, -hd), BR = new THREE.Vector3(hw, y0, -hd);
  const RL = new THREE.Vector3(-hw, y1, 0), RR = new THREE.Vector3(hw, y1, 0);
  carton.add(tri([FL, FR, RR, FL, RR, RL], roofMat)); carton.add(tri([BR, BL, RL, BR, RL, RR], roofMat));
  carton.add(tri([FR, BR, RR], gable)); carton.add(tri([BL, FL, RL], gable));
  const fin = new THREE.Mesh(new RoundedBoxGeometry(CW - 0.01, FIN, 0.04, 3, 0.012), paper({ color: 0xf8faff })); fin.position.set(0, y1 + FIN / 2 - 0.01, 0); carton.add(fin);
  const roofAngle = Math.atan2(R, hd);
  const stripe = new THREE.Mesh(new THREE.PlaneGeometry(CW - 0.02, 0.05), paper({ color: 0x1747d8 }));
  stripe.position.set(0, y0 + 0.03 * Math.sin(roofAngle) + 0.002, hd - 0.03 * Math.cos(roofAngle) + 0.004); stripe.rotation.x = -(Math.PI / 2 - roofAngle); carton.add(stripe);
  const mouth = new THREE.Mesh(new THREE.CircleGeometry(0.07, 24), new THREE.MeshBasicMaterial({ color: 0x1b2f66, fog: false }));
  mouth.position.set(-hw - 0.002, y1 - 0.12, 0); mouth.rotation.y = -Math.PI / 2; carton.add(mouth);
  const holder = new THREE.Group(); holder.add(carton);
  carton.position.set(0, -1.1, 0);
  holder.position.set(CX + 1.05, 1.72, 0);
  const TILT = 0.78; holder.rotation.set(0, -0.45, TILT);
  scene.add(holder);
  holder.updateMatrixWorld(true);
  const spout = new THREE.Vector3(-hw - 0.03, y1 - 0.12, 0); carton.localToWorld(spout);

  // ---- the stream, thinning as it falls, with a slight live wobble
  const pts = [], end = new THREE.Vector3(CX, 0, 0);
  for (let i = 0; i <= 40; i++) { const t = i / 40; pts.push(new THREE.Vector3(spout.x + (end.x - spout.x) * (1 - Math.pow(1 - t, 2.2)), spout.y + (end.y - spout.y) * Math.pow(t, 1.6), spout.z + (end.z - spout.z) * t)); }
  const curve = new THREE.CatmullRomCurve3(pts);
  const tube = new THREE.TubeGeometry(curve, 160, 1, 24, false);
  { const tp = tube.attributes.position, n = 25;
    for (let i = 0; i <= 160; i++) { const t = i / 160, c = curve.getPointAt(t), rad = 0.085 * (1 - 0.4 * t) + 0.01 * Math.sin(t * 34) * t;
      for (let j = 0; j < n; j++) { const k = i * n + j; const v = new THREE.Vector3(tp.getX(k), tp.getY(k), tp.getZ(k)).sub(c).normalize().multiplyScalar(rad).add(c); tp.setXYZ(k, v.x, v.y, v.z); } }
    tube.computeVertexNormals(); }
  const streamMat = MILK.clone(); streamMat.fog = false;
  streamMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `vec3 transformed = vec3(position);
        float k_ = clamp((${spout.y.toFixed(3)} - position.y) / ${spout.y.toFixed(3)}, 0.0, 1.0);
        transformed.x += sin(position.y*13.0 + uTime*7.0)*0.012*k_;
        transformed.z += cos(position.y*11.0 + uTime*6.0)*0.010*k_;`);
  };
  scene.add(new THREE.Mesh(tube, streamMat));

  // droplets thrown up where it lands
  const drops = [[-0.35, 0.22, 0.15, 0.035, 0], [0.32, 0.3, -0.1, 0.03, 1.3], [0.12, 0.45, 0.3, 0.022, 2.1], [-0.18, 0.5, -0.25, 0.02, 3.4], [0.45, 0.18, 0.3, 0.026, 4.2], [-0.5, 0.3, 0.05, 0.018, 5.1]]
    .map(([dx, dy, dz, r, ph]) => { const s = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 12), MILK); s.userData = { dx, dy, dz, ph }; scene.add(s); return s; });

  // ---- camera framed for the viewport
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  const look = new THREE.Vector3();
  let camBase = { x: 0, y: 1.55, z: 9.6 }, lw = 0, lh = 0;
  function frame() {
    const w = hero.clientWidth, h = hero.clientHeight, a = w / h;
    if (w === lw && h === lh) return;                       // only reallocate when the size really changed
    lw = w; lh = h;
    renderer.setSize(w, h, false);
    camera.aspect = a;
    if (a >= 1) {
      const hf = THREE.MathUtils.degToRad(a > 2 ? 66 : 56);
      camera.fov = Math.min(44, Math.max(24, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(hf / 2) / a))));
      camBase = { x: 0, y: a > 1.6 ? 1.55 : 1.75, z: a > 1.6 ? 9.2 : 10.4 };
      look.set(a > 1.6 ? 0.55 : 1.2, 0.9, 0);
    } else {
      camera.fov = 52;
      camBase = { x: CX + 0.2, y: 2.2, z: 10.5 };
      look.set(CX + 0.55, 0.2, 0);
    }
    camera.updateProjectionMatrix();
  }
  frame();
  addEventListener('resize', frame);
  if ('ResizeObserver' in window) new ResizeObserver(() => frame()).observe(hero);   // e.g. the scrollbar appearing after the intro

  let mx = 0, my = 0;
  addEventListener('pointermove', (e) => { mx = e.clientX / innerWidth - 0.5; my = e.clientY / innerHeight - 0.5; }, { passive: true });

  let visible = true;
  new IntersectionObserver((es) => { visible = es[0].isIntersecting; }).observe(hero);
  const t0 = performance.now();
  function render(now) {
    const t = (now - t0) / 1000;
    U.uTime.value = t;
    holder.rotation.z = TILT + Math.sin(t * 0.8) * 0.012;
    drops.forEach((d) => { const u = d.userData, k = Math.abs(Math.sin(t * 1.6 + u.ph)); d.position.set(CX + u.dx * (0.7 + 0.3 * k), 0.04 + u.dy * k, u.dz * (0.7 + 0.3 * k)); d.visible = k > 0.08; });
    const sp = Math.max(0, Math.min(1, scrollY / (hero.offsetHeight || 1)));   // scroll pushes the camera in
    camera.position.set(camBase.x + mx * 0.35, camBase.y - my * 0.18 + sp * 0.35, camBase.z - sp * 2.6);
    camera.lookAt(look.x, look.y - sp * 0.25, look.z);
    renderer.render(scene, camera);
  }
  renderer.compile(scene, camera);
  let first = true, n = 0, acc = 0, prev = 0, skip = false, odd = false;
  function loop(now) {
    requestAnimationFrame(loop);
    if (!first && (!visible || document.hidden)) { prev = 0; return; }
    if (skip && (odd = !odd)) return;                       // slow device: draw every other frame
    if (prev) { acc += now - prev; n++; }
    prev = now;
    if (n === 45) {                                         // after ~45 frames, step quality down if frames run long
      const avg = acc / n; n = 0; acc = 0;
      if (avg > 24 && dpr > 1) { dpr = 1; renderer.setPixelRatio(1); frame(); }
      else if (avg > 30 && !skip) skip = true;
    }
    render(now); first = false;
  }
  if (reduce) render(performance.now() + 2000); else requestAnimationFrame(loop);
  hero.classList.add('gl-on');
  ready();
}
