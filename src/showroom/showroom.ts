// The showroom: renderer and post-processing, the camera and its moves, the opening and the car-to-car travel,
// the title in the hall, the interface wiring, pointer and keys, the frame loop and the boot behind the loader.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { BRAND, CARS, PAINTS, PART_LABEL, type CarConfig, type PaintKey, type PartName, type ToggleKey } from "../content";
import { ARC, BG, BG_DARK, BG_LIGHT, PERIOD, buildHall, lampU } from "./hall";
import { FX, applyParts, setPaint, setupCar, type Car } from "./cars";
import { DEG, clamp, easeCam, easeIO, easeOut, reduced, smooth, stepTweens, tween } from "./util";

declare global {
  interface Window {
    /** Test and recording hooks. __hold: stay on the opening's resting view. __manual + __adv: step time by hand. */
    __hold?: boolean; __manual?: boolean; __adv?: number; __dtMax?: number; __ready?: boolean;
    __app?: Record<string, unknown>;
  }
}

const CAM = { fov: 33, rest: 8.3, corridor: 9.95, y: 1.22, lookY: 0.92 };
const HERO = -0.62; // car heading relative to the camera
const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

const BlurShader = {
  uniforms: { tDiffuse: { value: null }, uBlur: { value: 0 }, uDir: { value: new THREE.Vector2(1, 0) }, uRes: { value: new THREE.Vector2(1, 1) } },
  vertexShader: "varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uBlur; uniform vec2 uDir,uRes; varying vec2 vUv;
    float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
    void main(){
      vec3 acc=vec3(0.); float ws=0.; float j=(h(vUv*uRes)-.5)*.9;
      for(int i=-14;i<=14;i++){ float x=(float(i)+j)/14.; float w=exp(-x*x*2.6); acc+=texture2D(tDiffuse,vUv+uDir*x*uBlur/uRes).rgb*w; ws+=w; }
      gl_FragColor=vec4(acc/ws,1.);
    }`,
};
const FinalShader = {
  uniforms: { tDiffuse: { value: null }, uExposure: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) }, uTime: { value: 0 } },
  vertexShader: "varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uExposure,uTime; uniform vec2 uRes; varying vec2 vUv;
    float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
    void main(){
      vec3 col=texture2D(tDiffuse,vUv).rgb;
      vec2 d=vUv-.5; float vig=smoothstep(.95,.25,length(d*vec2(1.,.82)));
      col*=mix(.9,1.,vig)*uExposure;
      col+=(h(vUv*uRes+fract(uTime)*91.7)-.5)*.03;
      gl_FragColor=vec4(max(col,0.),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

interface Key { c: THREE.Vector3; t: THREE.Vector3 } // c: cylindrical (angle, radius, height); t: look-at target

let started = false;

export function startShowroom() {
  if (started) return; // StrictMode runs effects twice in development: one hall is enough
  started = true;

  const canvas = $<HTMLCanvasElement>("#stage");
  const body = document.body;
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
  } catch (e) {
    $("#loader").innerHTML = '<p class="label">WebGL is not available in this browser</p>'; throw e;
  }
  // Render resolution is capped and steps down automatically if the frame rate stays low (see watchPerformance).
  const QUALITY = [{ dpr: 1.5, mirror: 1024 }, { dpr: 1.25, mirror: 1024 }, { dpr: 1, mirror: 768 }, { dpr: 0.85, mirror: 512 }];
  let quality = 0;
  const DPR = () => Math.min(window.devicePixelRatio || 1, QUALITY[quality].dpr);
  renderer.setPixelRatio(DPR());
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;

  const scene = new THREE.Scene();
  scene.background = BG;
  const fog = new THREE.FogExp2(BG, 0.03); scene.fog = fog;
  const camera = new THREE.PerspectiveCamera(CAM.fov, innerWidth / innerHeight, 0.1, 60);

  const hall = buildHall(scene);
  const { FU, floor } = hall;
  // rim lights: always behind the car as seen from the camera, they draw its outline in the dark
  const rimA = new THREE.DirectionalLight(0xffffff, 0), rimB = new THREE.DirectionalLight(0xffe4dc, 0);
  scene.add(rimA, rimA.target, rimB, rimB.target);
  scene.add(new THREE.HemisphereLight(0x9aa4b4, 0x000000, 0.06));

  const turntable = new THREE.Group(); scene.add(turntable);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

  /* ── post-processing ── */
  let composer: EffectComposer, bloomPass: UnrealBloomPass, finalPass: ShaderPass, blurH: ShaderPass, blurV: ShaderPass;
  function buildComposer() {
    const w = Math.floor(innerWidth * DPR()), h = Math.floor(innerHeight * DPR());
    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 });
    composer = new EffectComposer(renderer, rt);
    composer.setPixelRatio(1); composer.setSize(w, h);
    composer.addPass(new RenderPass(scene, camera));
    bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.03, 0.9, 1.45); composer.addPass(bloomPass);
    blurH = new ShaderPass(BlurShader); blurV = new ShaderPass(BlurShader); blurV.uniforms.uDir.value = new THREE.Vector2(0, 1);
    blurH.uniforms.uRes.value.set(w, h); blurV.uniforms.uRes.value.set(w, h); blurH.enabled = blurV.enabled = false; composer.addPass(blurH); composer.addPass(blurV);
    finalPass = new ShaderPass(FinalShader); finalPass.uniforms.uRes.value.set(w, h); composer.addPass(finalPass);
    // tone mapping and the sRGB transform happen inside the final pass, so no separate output pass is needed
    bloomPass.setSize(w >> 1, h >> 1);
  }
  buildComposer();
  function applySize() {
    renderer.setPixelRatio(DPR()); renderer.setSize(innerWidth, innerHeight, false);
    const w = Math.floor(innerWidth * DPR()), h = Math.floor(innerHeight * DPR());
    composer.setSize(w, h); bloomPass.setSize(w >> 1, h >> 1); // bloom is a blur anyway: half resolution is 4x cheaper
    for (const p of [finalPass, blurH, blurV]) p.uniforms.uRes.value.set(w, h);
    const m = QUALITY[quality].mirror; floor.getRenderTarget().setSize(m, m);
    fitCamera();
  }
  // If the average frame rate stays under ~45 fps while the scene is at rest, drop one quality step.
  const perf = { acc: 0, n: 0, hold: 3 };
  function watchPerformance(dtRaw: number) {
    if (S.busy || document.hidden || dtRaw > 0.25) { perf.acc = perf.n = 0; return; }
    if (perf.hold > 0) { perf.hold -= dtRaw; return; }
    perf.acc += dtRaw; perf.n++;
    if (perf.n < 50) return;
    const fps = perf.n / perf.acc; perf.acc = perf.n = 0;
    if (fps < 45 && quality < QUALITY.length - 1) { quality++; applySize(); perf.hold = 1.5; }
  }

  /* ── state ── */
  const S = {
    idx: 0, cars: [] as Car[], busy: true, mode: "boot" as "boot" | "move" | "tease" | "hero",
    phi: 0, rest: CAM.rest, // hero azimuth and distance
    pos: new THREE.Vector3(0, 1, 10), tgt: new THREE.Vector3(0, 0.9, 0),
    turn: 0, turnVel: 0, drag: false, lastInput: 0,
    mx: 0, my: 0, px: 0, py: 0, parallax: 0,
    blur: 0, exposure: 0, power: 0, arc: false, arcId: 0,
  };
  const current = (): Car | undefined => S.cars[S.idx];

  /* ── the title in the hall ── */
  const TITLE = { width: 9.26, height: 2.53, back: 3.4, y: 2.5 };
  const titleMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, fog: false, opacity: 0, color: new THREE.Color(1, 1, 1) });
  const titleMesh = new THREE.Mesh(new THREE.PlaneGeometry(TITLE.width, TITLE.height), titleMat); titleMesh.renderOrder = 2; titleMesh.visible = false; scene.add(titleMesh);
  const title = { textures: [] as THREE.CanvasTexture[], fit: 1, v: 0 };
  // keep the name out of the floor mirror: hide it while the reflection is being rendered
  {
    const mirror = floor.onBeforeRender;
    floor.onBeforeRender = function (...args: Parameters<THREE.Object3D["onBeforeRender"]>) { const v = titleMesh.visible; titleMesh.visible = false; mirror.apply(this, args); titleMesh.visible = v; };
  }
  function drawTitle(cfg: CarConfig) {
    const c = document.createElement("canvas"); c.width = 2048; c.height = 560; const x = c.getContext("2d")!;
    const face = '"Host Grotesk",system-ui,sans-serif';
    const track = (px: number) => { if ("letterSpacing" in x) x.letterSpacing = `${px}px`; };
    let px = 300; x.font = `500 ${px}px ${face}`; track(-px * 0.0375);
    let w = x.measureText(cfg.name).width;
    if (w > 1940) { px = Math.floor((px * 1940) / w); x.font = `500 ${px}px ${face}`; track(-px * 0.0375); w = x.measureText(cfg.name).width; }
    const left = (2048 - w) / 2;
    x.fillStyle = "#f2f2f4"; x.textBaseline = "alphabetic"; x.fillText(cfg.name, left, 440);
    track(0);
    x.font = `400 46px ${face}`; x.globalAlpha = 0.62; x.fillText(`${BRAND.marque} — ${cfg.year}`, left + px * 0.03, 440 - px * 0.86);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
  }
  function placeTitle(i: number, phi: number) {
    titleMat.map = title.textures[i]; titleMat.needsUpdate = true;
    titleMesh.position.set(-Math.sin(phi) * TITLE.back, TITLE.y, -Math.cos(phi) * TITLE.back); titleMesh.rotation.y = phi; titleMesh.visible = true;
  }
  function titleTo(to: number, dur: number) {
    const from = title.v;
    return tween(dur, (t) => {
      title.v = from + (to - from) * easeIO(t); titleMat.opacity = title.v;
      const s = title.fit * (1.05 - 0.05 * title.v); titleMesh.scale.set(s, s, 1); titleMesh.position.y = TITLE.y + 0.18 * (1 - title.v); titleMesh.visible = title.v > 0.004;
    });
  }

  function fitCamera() {
    const aspect = innerWidth / innerHeight;
    camera.aspect = aspect;
    // keep the whole car in frame on narrow screens
    const need = 3.1; // half-width (m) that must stay visible at the platform
    let fov = CAM.fov, rest = CAM.rest;
    const half = (f: number, d: number) => Math.tan((f * DEG) / 2) * aspect * d;
    if (half(fov, rest) < need) { rest = Math.min(9.4, need / (Math.tan((fov * DEG) / 2) * aspect)); if (half(fov, rest) < need) fov = clamp(2 * Math.atan(need / (aspect * rest)) / DEG, CAM.fov, 62); }
    camera.fov = fov; S.rest = rest;
    // lift the picture a little so the car sits above the interface
    const lift = aspect > 1.2 ? 0.035 : -0.02;
    camera.setViewOffset(innerWidth, innerHeight, 0, Math.round(innerHeight * lift), innerWidth, innerHeight);
    camera.updateProjectionMatrix();
    title.fit = clamp((half(fov, rest + TITLE.back) * 2 * 0.9) / TITLE.width, 0.35, 1);
  }

  /* ── light level of the hall: 0 = silhouette, 1 = fully lit ── */
  function setPower(p: number) {
    S.power = p; const k = 0.03 + 0.97 * p;
    hall.lampEmitters.forEach((m, i) => m.color.copy(hall.lampBase[i]).multiplyScalar(S.arc ? 1 : 0.04 + 0.96 * p));
    BG.copy(BG_DARK).lerp(BG_LIGHT, p); fog.color.copy(BG);
    lampU.uLampI.value = 6 * k; FU.uLamp.value = k; scene.environmentIntensity = k;
    hall.coneMat.uniforms.uI.value = 0.03 * p; hall.dustMat.opacity = 0.025 + 0.15 * p;
    const rk = current()?.cfg.rim || 1;
    rimA.intensity = (1.7 * (1 - p) + 0.2 * p) * rk; rimB.intensity = (0.8 * (1 - p) + 0.08 * p) * rk;
  }
  function powerTo(to: number, dur: number) { const from = S.power; return tween(dur, (t) => setPower(from + (to - from) * easeIO(t))); }
  // The ring lights up along its arc, starting above the nose and closing above the tail. Reflections in the paint follow
  // the lit part of the ring, so a glint runs down the body while the hall comes up behind it.
  function igniteArc() {
    const id = (S.arcId += 1);
    S.arc = true; ARC.uArcA0.value = S.turn; ARC.uArcF.value = 0;
    return tween(1.5, (t) => {
      if (S.arcId !== id) return;
      const f = easeIO(t), p = f * f * (3 - 2 * f), k = 0.03 + 0.97 * p;
      ARC.uArcA0.value = S.turn; ARC.uArcF.value = f * (Math.PI + 0.75);
      ARC.uArcHi.value = (0.03 + 0.97 * (0.8 + 0.2 * f)) / k; ARC.uArcLo.value = (0.03 + 0.97 * p * 0.3) / k;
      setPower(p);
      if (t >= 1) { S.arc = false; ARC.uArcF.value = 10; ARC.uArcHi.value = ARC.uArcLo.value = 1; setPower(1); }
    });
  }
  // classic: the lamp strikes like a tube: two false starts, then it settles
  function ignite() {
    if (FX.arcIgnite && !reduced) return igniteArc();
    const keys = [[0, 0], [0.05, 0.5], [0.1, 0.1], [0.17, 0.75], [0.23, 0.35], [0.34, 0.9], [1, 1]];
    return tween(reduced ? 0.6 : 1.5, (t) => {
      let i = 1; while (i < keys.length - 1 && t > keys[i][0]) i++;
      const [t0, v0] = keys[i - 1], [t1, v1] = keys[i]; const k = clamp((t - t0) / (t1 - t0), 0, 1);
      setPower(v0 + (v1 - v0) * (i === keys.length - 1 ? easeOut(k) : k));
    });
  }

  /* ── camera poses ── */
  const cyl = (phi: number, r: number, y: number) => V(phi, r, y);
  const fromCyl = (c: THREE.Vector3, out: THREE.Vector3) => out.set(Math.sin(c.x) * c.y, c.z, Math.cos(c.x) * c.y);
  function toCyl(p: THREE.Vector3, near: number) { let a = Math.atan2(p.x, p.z); while (a - near > Math.PI) a -= Math.PI * 2; while (a - near < -Math.PI) a += Math.PI * 2; return cyl(a, Math.hypot(p.x, p.z), p.y); }
  const heroKey = (phi: number): Key => ({ c: cyl(phi, S.rest, CAM.y), t: V(0, CAM.lookY, 0) });
  // close-ups are written in the car's own space, on the side that faces the hero camera
  function shotLocal(cfg: CarConfig, k: number) {
    const [hx, , hz] = cfg.lights.head, [, , tz] = cfg.lights.tail, [bx] = cfg.half;
    return [
      { p: [hx + 0.76, 0.4, hz + 1.69], t: [hx - 0.59, 0.6, hz - 0.36] }, // headlight, low three-quarter, lamp kept in frame
      { p: [bx + 3.0, 0.5, -0.2], t: [0.45, 0.62, -0.15] }, // flank: the middle of the opening orbit
      { p: [1.1, 0.6, tz - 2.55], t: [0, 0.66, tz + 0.15] }, // tail, centred on the light bar
    ][k];
  }
  function shotKey(car: Car, k: number, turn: number, nearPhi: number): Key {
    const l = shotLocal(car.cfg, k), c = Math.cos(turn), s = Math.sin(turn);
    const w = (a: number[]) => V(a[0] * c + a[2] * s, a[1], -a[0] * s + a[2] * c);
    return { c: toCyl(w(l.p), nearPhi), t: w(l.t) };
  }
  const _right = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _d = new THREE.Vector3();
  function placeCamera() {
    camera.position.copy(S.pos);
    _d.subVectors(S.tgt, S.pos).normalize(); _right.crossVectors(_d, _up).normalize();
    camera.position.addScaledVector(_right, S.px * 0.32 * S.parallax); camera.position.y += -S.py * 0.14 * S.parallax;
    camera.lookAt(S.tgt);
    // rim lights sit on the far side of the subject, one high and one low
    const az = Math.atan2(camera.position.x - S.tgt.x, camera.position.z - S.tgt.z) + Math.PI;
    rimA.position.set(S.tgt.x + Math.sin(az - 0.45) * 9, 7.5, S.tgt.z + Math.cos(az - 0.45) * 9); rimA.target.position.copy(S.tgt);
    rimB.position.set(S.tgt.x + Math.sin(az + 0.75) * 9, 3.2, S.tgt.z + Math.cos(az + 0.75) * 9); rimB.target.position.copy(S.tgt);
  }
  // fly through keys: positions are interpolated in cylindrical space, so the path always bends around the car.
  // The path is re-timed by its real length and driven by one easing curve, so speed never steps at a key.
  function fly(keys: Key[], dur: number, onFrame?: (u: number, t: number) => void, alive?: () => boolean) {
    const pc = new THREE.CatmullRomCurve3(keys.map((k) => k.c), false, "catmullrom", 0.5);
    const tc = new THREE.CatmullRomCurve3(keys.map((k) => k.t), false, "catmullrom", 0.5);
    const n = keys.length - 1, N = 480, len = new Float32Array(N + 1), c = new THREE.Vector3(), p = new THREE.Vector3(), q = new THREE.Vector3();
    pc.getPoint(0, c); fromCyl(c, p);
    for (let i = 1; i <= N; i++) { pc.getPoint(i / N, c); fromCyl(c, q); len[i] = len[i - 1] + q.distanceTo(p); p.copy(q); }
    return tween(dur * (reduced ? 0.6 : 1), (t) => {
      if (alive && !alive()) return;
      const L = easeCam(t) * len[N];
      let lo = 0, hi = N; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (len[m] < L) lo = m; else hi = m; }
      const u = (lo + (L - len[lo]) / Math.max(len[hi] - len[lo], 1e-6)) / N;
      pc.getPoint(u, c); fromCyl(c, S.pos); tc.getPoint(u, S.tgt);
      if (onFrame) onFrame(u * n, t);
    });
  }
  function showCar(i: number) {
    S.cars.forEach((c, k) => { c.root.visible = k === i; });
    const car = S.cars[i];
    FU.uCar.value.set(car.cfg.half[0], car.cfg.half[1]); FU.uHeadZ.value = car.cfg.lights.head[2];
  }

  /* ── sequences ── */
  function setStage(dark: boolean, tease: boolean) { body.classList.toggle("is-dark", dark); body.classList.toggle("is-tease", tease); body.classList.toggle("is-busy", S.busy); }
  // the opening: one unbroken move in the dark, from behind the car round its flank to a low view of the headlight;
  // it rests there for a moment, then the lights come on. Scroll or click skips straight to the lights.
  function teaseKeys(): Key[] {
    const car = current()!, tail = shotKey(car, 2, S.turn, S.phi), side = shotKey(car, 1, S.turn, S.phi), head = shotKey(car, 0, S.turn, S.phi);
    const p = new THREE.Vector3(); fromCyl(head.c, p);
    _d.subVectors(head.t, p).normalize(); _right.crossVectors(_d, _up).normalize();
    p.addScaledVector(_right, 0.2); head.t.addScaledVector(_right, 0.12); head.c = toCyl(p, S.phi); // the resting view: headlight and front wheel
    return [tail, side, head];
  }
  function teasePlace(k: Key) { fromCyl(k.c, S.pos); S.tgt.copy(k.t); S.parallax = 0.4; }
  async function teaseRun() {
    const keys = teaseKeys();
    if (window.__hold) { teasePlace(keys[2]); return; }
    const alive = () => S.mode === "tease";
    await fly(keys, 3.1, undefined, alive);
    await tween(0.28, () => {});
    if (alive()) reveal();
  }
  // lights on, camera pulls out to the hero frame, the name appears in the hall
  async function reveal() {
    if (S.mode !== "tease") return;
    S.mode = "move"; S.busy = true; setStage(true, false);
    const car = current()!; car.lightsTarget = 1;
    { const e0 = S.exposure; if (e0 < 1) tween(0.3, (t) => { S.exposure = e0 + (1 - e0) * t; }); }
    const from: Key = { c: toCyl(S.pos, S.phi), t: S.tgt.clone() }, to = heroKey(S.phi);
    // one straight pull-back in cylindrical space: angle, distance and height all change monotonically, so there is no curl
    const dur = 2.6 + Math.abs(from.c.x - S.phi) * 0.45;
    ignite(); placeTitle(S.idx, S.phi);
    let named = false, shown = false;
    const par0 = S.parallax;
    await fly([from, to], dur, (_u, t) => {
      S.parallax = par0 * (1 - smooth(0, 0.3, t)) + smooth(0.6, 1, t);
      if (!named && t > 0.3) { named = true; titleTo(1, 1.5); }
      if (!shown && t > 0.55) { shown = true; setStage(false, false); $("#model").classList.add("is-in"); syncToggles(); }
    });
    S.mode = "hero"; S.busy = false; S.parallax = 1; S.lastInput = performance.now(); setStage(false, false);
  }
  // next car: the camera circles the lit car almost all the way round, leaves through an arch,
  // passes behind the pillar in the dark, and comes back out on the next one as the hall lights up again
  async function travel(dir: number, nextIdx: number) {
    S.busy = true; S.mode = "move"; setStage(true, false); $("#model").classList.remove("is-in"); tip.classList.remove("is-on");
    const prev = current()!; for (const p of Object.values(prev.parts)) p.target = 0;
    titleTo(0, 0.45);
    const p0 = S.phi, D = dir * DEG, TURN = dir * Math.PI * 2;
    const K = (deg: number, r: number, y: number, ty = 0.8): Key => ({ c: cyl(p0 + deg * D, r, y), t: V(0, ty, 0) });
    // The camera stands inside an arch, so it first steps straight in (key 1) before sweeping sideways; otherwise it
    // would cut through the corner of the pillar. It leaves through the arch at 315° and passes the pillar at 338°.
    const keys = [heroKey(p0), K(7, 7.3, 1.17, 0.9), K(45, 6.8, 1.04), K(135, 6.4, 0.88), K(225, 6.4, 1.02), K(272, 6.6, 1.0),
      K(306, 7.3, 1.0), K(321, 8.85, 1.02), K(338, 9.45, 1.08, 0.9), K(349, 9.05, 1.15, 0.92), heroKey(p0 + TURN)];
    const par0 = S.parallax;
    let dimmed = false, swapped = false, lit = false, shown = false;
    await fly(keys, 4.8, (ui) => {
      const d = Math.abs(ui - 8);
      S.exposure = smooth(0.15, 0.9, d); S.blur = (1 - smooth(0, 1.4, d)) * 34 * DPR();
      S.parallax = par0 * (1 - smooth(0, 1.2, ui)) + smooth(9.2, 10, ui); // the mouse offset eases out and back in, never snaps
      if (!dimmed && ui > 6.5) { dimmed = true; prev.lightsTarget = 0; powerTo(0, 0.45); }
      if (!swapped && ui >= 8) { swapped = true; swapCar(nextIdx, p0); }
      if (!lit && ui > 8.6) { lit = true; current()!.lightsTarget = 1; ignite(); placeTitle(S.idx, p0); titleTo(1, 1.4); }
      if (!shown && ui > 9.3) { shown = true; setStage(false, false); $("#model").classList.add("is-in"); syncToggles(); }
    });
    S.blur = 0; S.exposure = 1; S.phi = p0; S.mode = "hero"; S.busy = false; S.parallax = 1; S.lastInput = performance.now(); setStage(false, false);
  }
  function swapCar(i: number, phiEnd: number) {
    const prev = current();
    if (prev) { for (const p of Object.values(prev.parts)) { p.target = 0; p.v = 0; } prev.lightsTarget = 0; prev.lightsOn = 0.0001; applyParts(prev, 1); }
    S.idx = i; showCar(i);
    S.turn = phiEnd + HERO; S.turnVel = 0;
    FU.uHead.value = 0; setPower(0);
    renderUI();
  }
  function go(dir: number) { if (S.mode === "tease") { reveal(); return; } if (S.busy) return; travel(dir, (S.idx + dir + CARS.length) % CARS.length); }
  function goTo(i: number) { if (S.busy || i === S.idx) return; const fwd = (i - S.idx + CARS.length) % CARS.length; travel(fwd === 1 ? 1 : -1, i); }

  /* ── interface ── */
  function renderUI() {
    const car = current()!, cfg = car.cfg, i = S.idx;
    $("#mName").textContent = cfg.name; $("#mTag").textContent = `${cfg.year} — ${cfg.tag}`;
    $("#specs").innerHTML = cfg.specs.map(([v, l]) => `<div><dt>${l}</dt><dd>${v}</dd></div>`).join("");
    $("#nextName").textContent = CARS[(i + 1) % CARS.length].name;
    $("#swatches").innerHTML = cfg.paints.map((k) => `<button class="swatch" role="radio" data-paint="${k}" aria-checked="${k === car.paintKey}" aria-label="${PAINTS[k].name}" style="--c:${PAINTS[k].hex}"><span class="swatch__tip label">${PAINTS[k].name}</span></button>`).join("");
    $("#toggles").innerHTML = cfg.toggles.map(([k, l]) => `<button class="toggle" data-k="${k}" aria-pressed="false"><i></i>${l}</button>`).join("");
    document.querySelectorAll("#menuModels button").forEach((b, k) => b.setAttribute("aria-current", String(k === i)));
    syncToggles();
  }
  function syncToggles() {
    const car = current(); if (!car) return;
    const t = (n: PartName) => car.parts[n]?.target ?? 0;
    const on: Record<ToggleKey, boolean> = { lights: car.lightsTarget > 0, doors: t("doorL") + t("doorR") > 0, hood: t("hood") > 0, trunk: t("trunk") > 0, wing: t("wing") > 0 };
    document.querySelectorAll<HTMLElement>("#toggles .toggle").forEach((b) => b.setAttribute("aria-pressed", String(!!on[b.dataset.k as ToggleKey])));
  }
  function toggle(k: ToggleKey) {
    const car = current(); if (!car || S.busy) return;
    if (k === "lights") car.lightsTarget = car.lightsTarget ? 0 : 1;
    else if (k === "doors") { const L = car.parts.doorL, R = car.parts.doorR; if (L && R) { const open = L.target + R.target > 0 ? 0 : 1; L.target = R.target = open; } }
    else { const p = car.parts[k]; if (p) p.target = p.target ? 0 : 1; }
    syncToggles(); dismissHint();
  }

  $("#menuModels").innerHTML = CARS.map((c, i) => `<li><button data-i="${i}"><span class="menu__row"><span class="menu__num">${String(i + 1).padStart(2, "0")}</span><b>${c.name}</b></span><span class="menu__num">${c.year}</span></button></li>`).join("");
  $("#menuModels").addEventListener("click", (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>("button"); if (!b) return; setMenu(false); setTimeout(() => goTo(Number(b.dataset.i)), 450); });
  $("#swatches").addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>(".swatch"); const car = current(); if (!b || !car) return;
    setPaint(car, b.dataset.paint as PaintKey, S.turn); document.querySelectorAll(".swatch").forEach((s) => s.setAttribute("aria-checked", String(s === b)));
  });
  $("#toggles").addEventListener("click", (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>(".toggle"); if (b) toggle(b.dataset.k as ToggleKey); });
  $("#nextBtn").addEventListener("click", () => go(1));
  $("#prevBtn").addEventListener("click", () => go(-1));

  const menu = $("#menu");
  function setMenu(open: boolean) { menu.classList.toggle("is-open", open); menu.setAttribute("aria-hidden", String(!open)); $("#menuBtn").setAttribute("aria-expanded", String(open)); if (open) $("#menuClose").focus(); }
  $("#menuBtn").addEventListener("click", () => setMenu(true));
  $("#menuClose").addEventListener("click", () => setMenu(false));
  $("#menuScrim").addEventListener("click", () => setMenu(false));
  $(".brand").addEventListener("click", (e) => e.preventDefault());

  addEventListener("keydown", (e) => {
    if (e.key === "Escape") { setMenu(false); return; }
    if (menu.classList.contains("is-open") || e.metaKey || e.ctrlKey) return;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") go(1); else if (e.key === "ArrowLeft" || e.key === "ArrowUp") go(-1);
    else if ((e.key === " " || e.key === "Enter") && S.mode === "tease" && e.target === document.body) reveal();
    else if (e.key === "l" || e.key === "L") toggle("lights"); else if (e.key === "d" || e.key === "D") toggle("doors");
  });
  // scroll switches cars: one gesture, one move
  let wheelAcc = 0, wheelAt = 0;
  addEventListener("wheel", (e) => {
    if (menu.classList.contains("is-open")) return;
    const now = performance.now(); if (now - wheelAt > 260) wheelAcc = 0; wheelAt = now;
    wheelAcc += Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    if (Math.abs(wheelAcc) > 36) { const d = wheelAcc > 0 ? 1 : -1; wheelAcc = 0; go(d); }
  }, { passive: true });
  let hintGone = false;
  function dismissHint() { if (hintGone) return; hintGone = true; $("#hint").classList.add("is-gone"); }

  /* ── pointer: drag, hover, click ── */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const tip = $("#tip");
  let down: { x: number; y: number; lx: number; moved: number; t: number; tease: boolean } | null = null;
  let hoverPart: PartName | null = null, lastHover = 0;
  function pick(e: PointerEvent): PartName | null {
    const car = current(); if (!car || S.busy || S.mode !== "hero") return null;
    ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(car.hit, false)[0]; if (!hit) return null;
    let o: THREE.Object3D | null = hit.object; while (o && !car.parts[o.name as PartName]) o = o.parent;
    return o ? (o.name as PartName) : null;
  }
  canvas.addEventListener("pointerdown", (e) => {
    down = { x: e.clientX, y: e.clientY, lx: e.clientX, moved: 0, t: performance.now(), tease: S.mode === "tease" };
    S.drag = true; try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    canvas.classList.add("is-drag"); S.lastInput = performance.now();
  });
  canvas.addEventListener("pointermove", (e) => {
    S.mx = (e.clientX / innerWidth) * 2 - 1; S.my = (e.clientY / innerHeight) * 2 - 1;
    if (down) {
      const dx = e.clientX - down.lx; down.lx = e.clientX; down.moved += Math.abs(dx);
      if (S.mode === "hero" && !down.tease) { S.turn += dx * 0.0055; S.turnVel = dx * 0.0055 * 60; }
      S.lastInput = performance.now(); if (down.moved > 12) { dismissHint(); tip.classList.remove("is-on"); }
      return;
    }
    if (e.pointerType === "mouse") {
      const now = performance.now();
      if (now - lastHover > 70) {
        lastHover = now; hoverPart = pick(e); canvas.classList.toggle("is-part", !!hoverPart);
        const p = hoverPart ? current()?.parts[hoverPart] : undefined;
        if (hoverPart && p) tip.textContent = hoverPart === "wing" ? (p.target ? "Lower rear wing" : "Raise rear wing") : `${p.target ? "Close" : "Open"} ${PART_LABEL[hoverPart]}`;
        tip.classList.toggle("is-on", !!hoverPart);
      }
      tip.style.transform = `translate(${e.clientX + 16}px,${e.clientY + 18}px)`;
    }
  });
  const release = (e: PointerEvent) => {
    if (!down) return; const d = down; down = null; S.drag = false; canvas.classList.remove("is-drag");
    if (d.tease) { reveal(); return; } // any click or drag on the silhouette reveals it
    const dy = e.clientY - d.y, dxAll = e.clientX - d.x;
    if (e.pointerType === "touch" && Math.abs(dy) > 70 && Math.abs(dy) > Math.abs(dxAll) * 1.5) { go(dy < 0 ? 1 : -1); return; } // vertical swipe
    if (d.moved < 6 && performance.now() - d.t < 500) {
      const name = pick(e); const p = name ? current()?.parts[name] : undefined;
      if (p) { p.target = p.target ? 0 : 1; syncToggles(); dismissHint(); tip.classList.remove("is-on"); }
    }
  };
  canvas.addEventListener("pointerup", release); canvas.addEventListener("pointercancel", release);
  canvas.addEventListener("pointerleave", () => { tip.classList.remove("is-on"); });

  /* ── frame loop ── */
  let lastT = performance.now();
  function frame() {
    const now = performance.now(), dtRaw = (now - lastT) / 1000; lastT = now;
    let dt = Math.min(dtRaw, window.__dtMax || 0.05);
    if (window.__manual) { dt = window.__adv || 0; window.__adv = 0; } // test hook: step time by hand
    if (!window.__dtMax) watchPerformance(dtRaw);
    stepTweens(dt);
    // turntable inertia + a slow idle drift
    if (!S.drag) {
      S.turn += S.turnVel * dt;
      const idle = S.mode === "hero" && !reduced && now - S.lastInput > 4500 ? 0.045 : 0;
      S.turnVel += (idle - S.turnVel) * (1 - Math.exp(-dt * (idle ? 0.8 : 2.6)));
    }
    turntable.rotation.y = S.turn; FU.uTurn.value = S.turn;
    S.px += (S.mx - S.px) * (1 - Math.exp(-dt * 3)); S.py += (S.my - S.py) * (1 - Math.exp(-dt * 3));
    const car = current();
    if (car) { applyParts(car, dt); FU.uHead.value = car.lightsOn; }
    if (S.mode === "hero") { const k = heroKey(S.phi); fromCyl(k.c, S.pos); S.tgt.copy(k.t); }
    hall.dust.rotation.y += dt * 0.012; hall.dust.position.y = Math.sin(now * 0.00011) * 0.12;
    placeCamera();
    blurH.enabled = blurV.enabled = S.blur > 0.4; blurH.uniforms.uBlur.value = blurV.uniforms.uBlur.value = S.blur;
    finalPass.uniforms.uExposure.value = S.exposure; finalPass.uniforms.uTime.value = now * 0.001;
    composer.render(dt);
    requestAnimationFrame(frame);
  }
  addEventListener("resize", applySize);

  /* ── boot ── */
  async function boot() {
    const prog = new Array<number>(CARS.length + 1).fill(0);
    const setProg = () => { const p = prog.reduce((a, b) => a + b, 0) / prog.length; $("#loaderPct").textContent = String(Math.round(p * 100)); $("#loaderArc").style.strokeDashoffset = String(339.3 * (1 - p)); };
    const hdrP = new HDRLoader().loadAsync("env/studio.hdr").then((t) => { prog[CARS.length] = 1; setProg(); return t as THREE.Texture; }).catch(() => null);
    const carsP = CARS.map((cfg, i) => loader.loadAsync(cfg.file, (e) => { if (e.total) { prog[i] = (e.loaded / e.total) * 0.98; setProg(); } }).then((g) => { prog[i] = 1; setProg(); return setupCar(cfg, g, turntable); }));
    const fontP = Promise.race([
      document.fonts.load('500 120px "Host Grotesk"').then(() => document.fonts.load('400 46px "Host Grotesk"')),
      new Promise((r) => setTimeout(r, 2500)),
    ]).catch(() => {});
    const [hdr, ...cars] = await Promise.all([hdrP, ...carsP]);
    await fontP;
    hall.buildEnvironment(renderer, hdr);
    S.cars = cars; title.textures = CARS.map(drawTitle);
    fitCamera();
    // Warm-up behind the loader: draw real frames with every car visible, the blur passes on and the title up, so all
    // geometry, textures and shader variants reach the GPU now instead of stalling the camera mid-move.
    cars.forEach((c) => { c.root.visible = true; });
    try { await renderer.compileAsync(scene, camera); } catch { /* older browsers */ }
    S.exposure = 1; setPower(1); blurH.enabled = blurV.enabled = true; blurH.uniforms.uBlur.value = blurV.uniforms.uBlur.value = 8;
    placeTitle(0, 0); titleMat.opacity = 1;
    for (const [key, spots] of [[heroKey(0), false], [{ c: cyl(PERIOD * 0.5, CAM.corridor, 1.1), t: V(0, 0.9, 0) }, false], [heroKey(0), true]] as [Key, boolean][]) {
      for (const sp of cars[0].spots) sp.visible = spots; // third pass compiles the headlights-on shader variants
      fromCyl(key.c, S.pos); S.tgt.copy(key.t); placeCamera(); composer.render(0); await new Promise((r) => requestAnimationFrame(r));
    }
    for (let i = 1; i < title.textures.length; i++) renderer.initTexture(title.textures[i]);
    for (const sp of cars[0].spots) sp.visible = false;
    renderer.getContext().finish();
    blurH.enabled = blurV.enabled = false; S.exposure = 0; setPower(0); titleMat.opacity = 0; titleMesh.visible = false;
    S.idx = 0; S.phi = 0; showCar(0); S.turn = HERO; renderUI();
    // opening: fade up straight into the first of three silhouette views
    S.mode = "boot"; teasePlace(teaseKeys()[0]); setStage(true, false);
    requestAnimationFrame(frame);
    await new Promise((r) => setTimeout(r, 350));
    body.classList.remove("is-loading");
    setTimeout(() => body.classList.add("ui-in"), 900);
    await new Promise((r) => setTimeout(r, 500));
    S.mode = "tease"; S.busy = false; setStage(true, true); teaseRun();
    tween(0.7, (t) => { if (S.mode === "tease") S.exposure = easeOut(t); });
    window.__ready = true;
  }
  window.__app = { THREE, S, CARS, go, goTo, toggle, reveal, current, camera, scene, setPaint: (k: PaintKey) => { const c = current(); if (c) setPaint(c, k, S.turn); } };
  boot().catch((e) => { console.error(e); $("#loader").innerHTML = '<p class="label">Something went wrong while loading the hall</p>'; });
}
