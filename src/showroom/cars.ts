// A car on the turntable: its paint (with the nose-to-tail colour sweep), glass, lamps, liners and movable parts.
import * as THREE from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { PAINTS, type CarConfig, type PaintKey, type PartName } from "../content";
import { ARC } from "./hall";
import { DEG, easeIO, reduced, tween } from "./util";

type Shader = THREE.WebGLProgramParametersWithUniforms;

export interface PartState { obj: THREE.Object3D; v: number; target: number; base: THREE.Vector3 }
export interface Car {
  cfg: CarConfig;
  root: THREE.Group;
  paintMats: THREE.MeshPhysicalMaterial[];
  emissive: { m: THREE.MeshStandardMaterial; k: number }[];
  parts: Partial<Record<PartName, PartState>>;
  hit: THREE.Object3D[];
  lightsOn: number;
  lightsTarget: number;
  paintKey: PaintKey;
  wave: { uWave: { value: number }; uWaveEdge: { value: number }; uHeading: { value: THREE.Vector2 }; uFrom: { value: THREE.Color }; uFromMR: { value: THREE.Vector2 } };
  waveId: number;
  spots: THREE.SpotLight[];
}

/** Show effects. Set either to false (or open the page with ?classic) to get the simpler behaviour back:
 *  the lamp striking all at once, and the paint cross-fading over the whole body. */
export const FX = { arcIgnite: true, paintWave: true };
if (new URLSearchParams(location.search).has("classic")) { FX.arcIgnite = false; FX.paintWave = false; }

const isMesh = (o: THREE.Object3D): o is THREE.Mesh => (o as THREE.Mesh).isMesh === true;

export function setupCar(cfg: CarConfig, gltf: GLTF, turntable: THREE.Group): Car {
  const root = gltf.scene; root.name = cfg.id;
  const car: Car = {
    cfg, root, paintMats: [], emissive: [], parts: {}, hit: [], lightsOn: 0, lightsTarget: 0, paintKey: cfg.paints[0], waveId: 0, spots: [],
    wave: { uWave: { value: -100 }, uWaveEdge: { value: 0 }, uHeading: { value: new THREE.Vector2(0, 1) }, uFrom: { value: new THREE.Color() }, uFromMR: { value: new THREE.Vector2() } },
  };
  const P0 = PAINTS[car.paintKey];
  const linerMat = new THREE.MeshStandardMaterial({ color: 0x08090a, roughness: 0.7, side: THREE.BackSide, envMapIntensity: 0.3 });
  const mkPaint = (side: THREE.Side) => {
    const m = new THREE.MeshPhysicalMaterial({ color: P0.hex, metalness: P0.metal, roughness: P0.rough, clearcoat: 1, clearcoatRoughness: 0.07, side, envMapIntensity: 1.15 });
    // Surfaces that face the ground get almost no light: without this the underside of the bumpers mirrors the warm
    // wall, and the floor reflection shows it as an orange patch under the car at some angles.
    // Two show effects also live here. While the ring lamp lights up along its arc, reflections follow it, so the glint
    // runs over the body from nose to tail. And a new paint colour sweeps along the car instead of fading in everywhere.
    m.onBeforeCompile = (sh: Shader) => {
      Object.assign(sh.uniforms, ARC, car.wave);
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vPw;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvPw=(modelMatrix*vec4(transformed,1.)).xyz;");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vPw; uniform float uArcA0,uArcF,uArcHi,uArcLo,uWave,uWaveEdge; uniform vec2 uHeading,uFromMR; uniform vec3 uFrom; float waveOld;")
        .replace("#include <color_fragment>", "#include <color_fragment>\n{ float zl=dot(vPw.xz,uHeading); waveOld=1.-smoothstep(uWave-0.16,uWave+0.16,zl); diffuseColor.rgb=mix(diffuseColor.rgb,uFrom,waveOld); }")
        .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor=mix(metalnessFactor,uFromMR.x,waveOld); roughnessFactor=mix(roughnessFactor,uFromMR.y,waveOld);")
        .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
          { vec3 rw=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
            float da=abs(mod(atan(rw.x,rw.z)-uArcA0+3.14159265,6.2831853)-3.14159265);
            float am=mix(uArcLo,uArcHi,1.-smoothstep(uArcF-0.7,uArcF,da));
            reflectedLight.indirectSpecular*=am; reflectedLight.indirectDiffuse*=am;
            #ifdef USE_CLEARCOAT
              clearcoatSpecularIndirect*=am;
            #endif
          }`)
        .replace("#include <opaque_fragment>", `outgoingLight *= mix(0.08, 1.0, smoothstep(-0.8, -0.25, inverseTransformDirection(normal, viewMatrix).y));
          { float zl=dot(vPw.xz,uHeading), e=(zl-uWave)/0.07; outgoingLight+=vec3(1.,.98,.95)*exp(-e*e)*uWaveEdge; }
          #include <opaque_fragment>`);
    };
    car.paintMats.push(m); return m;
  };
  const paintBody = mkPaint(THREE.DoubleSide), paintPart = mkPaint(THREE.FrontSide);
  const seen = new Set<THREE.Material>();
  for (const partRoot of root.children) {
    const isPart = partRoot.name !== "body";
    if (isPart) car.parts[partRoot.name as PartName] = { obj: partRoot, v: 0, target: 0, base: partRoot.position.clone() };
    const liners: THREE.Mesh[] = [];
    partRoot.traverse((o) => {
      if (!isMesh(o)) return;
      const m = o.material as THREE.MeshPhysicalMaterial;
      if (cfg.paint.test(m.name)) { o.material = isPart ? paintPart : paintBody; if (isPart && partRoot.name !== "wing") liners.push(o); }
      else if (!seen.has(m)) {
        seen.add(m);
        const glass = (m.transmission ?? 0) > 0 || /glass|window/i.test(m.name);
        if (glass && !/Bumped|not_transparent/i.test(m.name)) {
          const red = /red/i.test(m.name) || (m.color.r > 0.3 && m.color.g < 0.1);
          m.transmission = 0; m.transparent = true; m.depthWrite = false; m.metalness = 0; m.roughness = 0.14;
          m.color.set(red ? 0x5a0606 : 0x05070a); m.opacity = red ? 0.55 : 0.34; m.envMapIntensity = 0.85; m.side = THREE.DoubleSide;
          if ("specularIntensity" in m) m.specularIntensity = 1;
        }
        if (/Tyre|Rubber/i.test(m.name)) { m.metalness = 0; m.roughness = 0.85; }
        if (/Carbon/i.test(m.name)) { m.metalness = 0; m.roughness = Math.max(m.roughness, 0.42); m.envMapIntensity = 0.55; }
        for (const e of cfg.lights.emissive) if (e.re.test(m.name)) {
          m.emissive = new THREE.Color(e.color); if (e.map && m.map) m.emissiveMap = m.map; m.emissiveIntensity = 0;
          car.emissive.push({ m, k: e.k });
        }
      }
      if (isPart) car.hit.push(o);
    });
    for (const o of liners) { const l = new THREE.Mesh(o.geometry, linerMat); l.raycast = () => {}; o.add(l); }
  }
  // lamps: real spot lights for the walls (the glow comes from the lamp geometry itself: emissive + bloom)
  const lamps = new THREE.Group(); root.add(lamps);
  const [hx, hy, hz] = cfg.lights.head;
  car.spots = [hx, -hx].map((x) => {
    const s = new THREE.SpotLight(0xe6eeff, 0, 16, 0.42, 0.85, 1.4); s.visible = false; s.position.set(x, hy, hz); s.target.position.set(x * 1.3, 0.35, hz + 9); lamps.add(s, s.target); return s;
  });
  // Dark wheel-arch liners. The models are open behind the bumpers, so the floor mirror could look up through a wheel
  // arch and show a patch of the warm wall under the car. A liner plate in front of and behind each wheel closes that.
  {
    const [bx] = cfg.half, liner = new THREE.MeshBasicMaterial({ color: 0x030303, side: THREE.DoubleSide });
    for (const zw of cfg.axles) for (const sx of [-1, 1]) for (const dz of [-0.44, 0.44]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(bx - 0.14 - 0.5, 0.54), liner); m.position.set(sx * (0.5 + (bx - 0.14 - 0.5) / 2), 0.35, zw + dz); m.raycast = () => {}; root.add(m);
    }
  }
  root.visible = false; turntable.add(root);
  return car;
}

/** New paint: the material takes it at once; the shader keeps the old colour behind a front that runs nose to tail. */
export function setPaint(car: Car, key: PaintKey, turn: number, instant?: boolean) {
  car.paintKey = key; const p = PAINTS[key]; const to = new THREE.Color(p.hex);
  const from = car.paintMats[0].color.clone(), m0 = car.paintMats[0].metalness, r0 = car.paintMats[0].roughness;
  const apply = (k: number) => { for (const m of car.paintMats) { m.color.copy(from).lerp(to, k); m.metalness = m0 + (p.metal - m0) * k; m.roughness = r0 + (p.rough - r0) * k; } };
  const W = car.wave, id = (car.waveId += 1);
  if (instant || !FX.paintWave || reduced) { W.uWave.value = -100; W.uWaveEdge.value = 0; if (instant) apply(1); else tween(0.7, (t) => apply(easeIO(t))); return; }
  W.uFrom.value.copy(from); W.uFromMR.value.set(m0, r0); apply(1);
  const L = car.cfg.half[1] + 0.35;
  tween(0.85, (t) => {
    if (car.waveId !== id) return;
    W.uHeading.value.set(Math.sin(turn), Math.cos(turn));
    W.uWave.value = L - 2 * L * easeIO(t); W.uWaveEdge.value = 0.5 * Math.sin(Math.PI * t);
    if (t >= 1) { W.uWave.value = -100; W.uWaveEdge.value = 0; }
  });
}

export function applyParts(car: Car, dt: number) {
  const c = car.cfg.parts;
  for (const [name, p] of Object.entries(car.parts) as [PartName, PartState][]) {
    if (Math.abs(p.target - p.v) > 1e-4) p.v += (p.target - p.v) * (1 - Math.exp(-dt * 4.2)); else p.v = p.target;
    const e = p.v;
    if (name === "doorR") p.obj.rotation.y = -c.door.angle * DEG * e;
    else if (name === "doorL") p.obj.rotation.y = c.door.angle * DEG * e;
    else if (name === "hood" && c.hood) p.obj.rotation.x = -c.hood.angle * DEG * e;
    else if (name === "trunk" && c.trunk) p.obj.rotation.x = -c.trunk.angle * DEG * e;
    else if (name === "wing" && c.wing) { p.obj.position.set(p.base.x, p.base.y + c.wing.lift * e, p.base.z - c.wing.back * e); p.obj.rotation.x = -c.wing.tilt * DEG * e; }
  }
  if (car.lightsOn !== car.lightsTarget) {
    car.lightsOn += (car.lightsTarget - car.lightsOn) * (1 - Math.exp(-dt * 9)); if (Math.abs(car.lightsTarget - car.lightsOn) < 1e-3) car.lightsOn = car.lightsTarget;
    const k = car.lightsOn;
    for (const e of car.emissive) e.m.emissiveIntensity = e.k * 2.1 * k;
    for (const s of car.spots) { s.intensity = 95 * k; s.visible = k > 0; } // off lights cost nothing in the shaders
  }
}
