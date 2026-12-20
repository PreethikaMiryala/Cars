// The hall (Dots look: pale walls with a dot grid, a coral ring lamp, a light floor of dots): the arcade of eight arches, the outer wall and ceiling, the halo lamp with its haze and dust,
// the lamp's analytic lighting on the architecture, the reflective floor and the reflection environment.
import * as THREE from "three";
import { Reflector } from "three/addons/objects/Reflector.js";
import { DEG, clamp, flutedCanvas, noiseCanvas } from "./util";

export const HALL = {
  arches: 8, // openings around the hall
  rIn: 7.6, // inner radius of the arcade
  thick: 1.1, // arcade wall thickness
  alpha: 12 * DEG, // half-angle of an opening
  spring: 3.1, // height where the arch starts to curve
  height: 6.6, // ceiling height
  rWall: 12.6, // outer wall of the corridor
  platform: 3.55, // turntable radius
  lampR: 3.3, lampY: 3.15, lampW: 0.5,
};
export const PERIOD = (Math.PI * 2) / HALL.arches;
export const WASH = new THREE.Color(1.0, 0.42, 0.3); // coral light washing the outer wall
export const BG_DARK = new THREE.Color(0x0d0d0f), BG_LIGHT = new THREE.Color(0xe9e9eb);
export const BG = BG_DARK.clone(); // fades between the two with the light level

type Shader = THREE.WebGLProgramParametersWithUniforms;
type U<T> = { value: T };

const archY = (u: number) => HALL.spring + HALL.alpha * HALL.rIn * Math.sqrt(Math.max(0, 1 - (u / HALL.alpha) ** 2));
const localU = (a: number) => { let u = ((a % PERIOD) + PERIOD) % PERIOD; if (u > PERIOD / 2) u -= PERIOD; return u; };
const polar = (a: number, r: number, y: number) => new THREE.Vector3(Math.sin(a) * r, y, Math.cos(a) * r);

interface Buf { p: number[]; n: number[]; uv: number[] }
function buildArcade() {
  const wall: Buf = { p: [], n: [], uv: [] }, soffit: Buf = { p: [], n: [], uv: [] };
  const quad = (dst: Buf, v: THREE.Vector3[], n: THREE.Vector3[], uv: number[][]) => {
    // v: 4 corners in loop order; n: 4 normals. Fix winding from the first normal.
    const e1 = v[1].clone().sub(v[0]), e2 = v[2].clone().sub(v[0]);
    const order = e1.cross(e2).dot(n[0]) >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
    for (const i of order) { dst.p.push(v[i].x, v[i].y, v[i].z); dst.n.push(n[i].x, n[i].y, n[i].z); dst.uv.push(uv[i][0], uv[i][1]); }
  };
  const step = 0.75 * DEG, count = Math.round((Math.PI * 2) / step);
  const rIn = HALL.rIn, rOut = HALL.rIn + HALL.thick, H = HALL.height, A = HALL.alpha, rise = A * rIn;
  const Uu = (a: number) => (a / (Math.PI * 2)) * 16, Vv = (y: number) => y / 3;
  const rad = (a: number) => new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
  const tan = (a: number) => new THREE.Vector3(Math.cos(a), 0, -Math.sin(a));
  const soffitN = (a: number) => {
    const u = clamp(localU(a), -A, A), st = u / A, ct = Math.sqrt(Math.max(0, 1 - st * st));
    return tan(a).multiplyScalar(-st / (A * (rIn + rOut) / 2)).add(new THREE.Vector3(0, -ct / rise, 0)).normalize();
  };
  for (let i = 0; i < count; i++) {
    const a0 = i * step, a1 = a0 + step, mid = (a0 + a1) / 2;
    const open = Math.abs(localU(mid)) < A;
    const yb = (a: number) => (open ? archY(clamp(localU(a), -A, A)) : 0);
    const y0 = yb(a0), y1 = yb(a1);
    for (const [r, s] of [[rIn, -1], [rOut, 1]]) {
      const n0 = rad(a0).multiplyScalar(s), n1 = rad(a1).multiplyScalar(s);
      quad(wall, [polar(a0, r, y0), polar(a1, r, y1), polar(a1, r, H), polar(a0, r, H)], [n0, n1, n1, n0],
        [[Uu(a0), Vv(y0)], [Uu(a1), Vv(y1)], [Uu(a1), Vv(H)], [Uu(a0), Vv(H)]]);
    }
    if (open) {
      const n0 = soffitN(a0), n1 = soffitN(a1);
      quad(soffit, [polar(a0, rIn, y0), polar(a1, rIn, y1), polar(a1, rOut, y1), polar(a0, rOut, y0)], [n0, n1, n1, n0],
        [[Uu(a0), 0], [Uu(a1), 0], [Uu(a1), 0.4], [Uu(a0), 0.4]]);
      // jambs
      const u0 = localU(a0), u1 = localU(a1);
      if (Math.abs(u0 + A) < 1e-4) { const n = tan(a0); quad(soffit, [polar(a0, rIn, 0), polar(a0, rOut, 0), polar(a0, rOut, HALL.spring), polar(a0, rIn, HALL.spring)], [n, n, n, n], [[0, 0], [0.4, 0], [0.4, 1], [0, 1]]); }
      if (Math.abs(u1 - A) < 1e-4) { const n = tan(a1).multiplyScalar(-1); quad(soffit, [polar(a1, rIn, 0), polar(a1, rOut, 0), polar(a1, rOut, HALL.spring), polar(a1, rIn, HALL.spring)], [n, n, n, n], [[0, 0], [0.4, 0], [0.4, 1], [0, 1]]); }
    }
  }
  const geo = (d: Buf) => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(d.p, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(d.n, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(d.uv, 2)); return g; };
  return { wall: geo(wall), soffit: geo(soffit) };
}

/** The ring lamp can light up along its arc: only the part within uArcF radians of uArcA0 glows. uArcF ≥ π + 0.22 = all of it. */
export const ARC = { uArcA0: { value: 0 }, uArcF: { value: 10 }, uArcHi: { value: 1 }, uArcLo: { value: 1 } };

function buildLamp(emitColor: THREE.Color) {
  const g = new THREE.Group();
  const ri = HALL.lampR - HALL.lampW / 2, ro = HALL.lampR + HALL.lampW / 2, h = 0.16;
  const shape = [new THREE.Vector2(ri, 0), new THREE.Vector2(ro, 0), new THREE.Vector2(ro, h), new THREE.Vector2(ri, h), new THREE.Vector2(ri, 0)];
  const housing = new THREE.Mesh(new THREE.LatheGeometry(shape, 128), new THREE.MeshStandardMaterial({ color: 0xf6f6f7, roughness: 0.4, metalness: 0.1, envMapIntensity: 0.5 }));
  const emitMat = new THREE.MeshBasicMaterial({ color: emitColor, fog: false, side: THREE.DoubleSide });
  const emit = new THREE.Mesh(new THREE.RingGeometry(ri + 0.025, ro - 0.025, 128, 1), emitMat);
  emit.rotation.x = Math.PI / 2; emit.position.y = -0.002;
  // thin luminous edge so the lamp reads from the side as well
  const edgeMat = new THREE.MeshBasicMaterial({ color: emitColor, fog: false });
  const edge = new THREE.Mesh(new THREE.CylinderGeometry(ro + 0.001, ro + 0.001, 0.035, 128, 1, true), edgeMat);
  edge.position.y = 0.018;
  g.add(housing, emit, edge);
  const emitters = [emitMat, edgeMat];
  for (const m of emitters) m.onBeforeCompile = (sh: Shader) => {
    Object.assign(sh.uniforms, ARC);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vArcW;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvArcW=(modelMatrix*vec4(transformed,1.)).xyz;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vArcW; uniform float uArcA0,uArcF;")
      .replace("#include <color_fragment>", "#include <color_fragment>\n{ float da=abs(mod(atan(vArcW.x,vArcW.z)-uArcA0+3.14159265,6.2831853)-3.14159265); diffuseColor.rgb*=mix(0.04,1.,1.-smoothstep(uArcF-0.22,uArcF,da)); }");
  };
  const cableMat = new THREE.MeshBasicMaterial({ color: 0x3a3a3e });
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4;
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, HALL.height - HALL.lampY, 5), cableMat);
    c.position.set(Math.sin(a) * HALL.lampR, (HALL.height - HALL.lampY) / 2 + h, Math.cos(a) * HALL.lampR); g.add(c);
  }
  g.position.y = HALL.lampY;
  return { group: g, emitters };
}

/** The halo lights the architecture analytically (six samples around the ring), so glossy car surfaces only ever see
 *  the lamp through the environment map, never as a point highlight. */
export const lampU = {
  uLampP: { value: new THREE.Vector3(0, HALL.lampY - 0.1, 0) }, uLampI: { value: 15 }, uLampR: { value: HALL.lampR },
  uWash: { value: 0.28 }, uWashCol: { value: WASH },
};
// washK: how much of the warm wall light this surface gets; whole = lit everywhere (outer wall) or only where it faces outward
function lampLit(mat: THREE.MeshStandardMaterial, washK: number, whole: boolean) {
  const own = { uWashK: { value: washK }, uWashWhole: { value: whole ? 1 : 0 } };
  mat.onBeforeCompile = (sh: Shader) => {
    Object.assign(sh.uniforms, lampU, own);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWp;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvWp=(modelMatrix*vec4(transformed,1.)).xyz;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vWp; uniform float uLampI,uLampR,uWash,uWashK,uWashWhole; uniform vec3 uLampP,uWashCol;").replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
      { vec3 wn=inverseTransformDirection(normal,viewMatrix); float acc=0.;
        for(int i=0;i<6;i++){ float a=float(i)*1.0471976; vec3 L=uLampP+vec3(sin(a),0.,cos(a))*uLampR-vWp; float d2=dot(L,L); acc+=max(dot(wn,L*inversesqrt(d2)),0.)/d2; }
        totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.975,.94)*acc*(uLampI/6.);
        float tx=1.;
        #ifdef USE_MAP
          tx=texture2D(map,vMapUv).r;
        #endif
        float facing=mix(max(dot(wn,normalize(vec3(vWp.x,0.,vWp.z))),0.),1.,uWashWhole);
        totalEmissiveRadiance+=uWashCol*uWash*uWashK*facing*(exp(-vWp.y*.95)+.02)*(.1+1.25*tx*tx); }`);
  };
  return mat;
}

const floorShader = {
  name: "FloorShader",
  uniforms: {
    color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null },
    uTurn: { value: 0 }, uPlat: { value: HALL.platform }, uCar: { value: new THREE.Vector2(1, 2.2) }, uShadow: { value: 1 },
    uHead: { value: 0 }, uHeadZ: { value: 1.9 }, uLamp: { value: 1 }, uWashCol: { value: WASH }, uLampR: { value: HALL.lampR }, uFog: { value: BG }, uFogD: { value: 0.03 },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vW;
    void main(){ vUv = textureMatrix * vec4(position,1.0); vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uTurn,uPlat,uShadow,uHead,uHeadZ,uLampR,uFogD,uLamp; uniform vec2 uCar; uniform vec3 uFog,uWashCol;
    varying vec4 vUv; varying vec3 vW;
    float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
    float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+1.),f.x),f.y);}
    float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(p);p=p*2.03+7.1;a*=.5;}return s;}
    float sdRB(vec2 p, vec2 b, float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
    void main(){
      vec2 p=vW.xz; float r=length(p);
      float plat=1.-smoothstep(uPlat-.012,uPlat+.012,r);
      float n=fbm(p*.8), n2=fbm(p*5.+3.);
      vec3 V=normalize(cameraPosition-vW); float cosT=clamp(V.y,0.,1.);
      float pud=(1.-plat)*smoothstep(.56,.68,fbm(p*.34+4.7));          // standing water on the concrete
      float gloss=max(plat,pud);
      float F=mix(.04,.06,gloss); F=F+(1.-F)*pow(1.-cosT,5.);
      float lod=mix(mix(1.6+3.2*n2,1.,pud),.35,plat);
      vec2 uv=vUv.xy/vUv.w; uv+=(vec2(n2,fbm(p*5.-9.))-.5)*.008*(1.-gloss);
      vec3 refl=texture2D(tDiffuse,uv,lod).rgb;
      float reflK=mix(mix(.2*(.45+1.1*n),.55,pud),1.,plat);
      float c=cos(uTurn),s=sin(uTurn); vec2 q=vec2(p.x*c-p.y*s,p.x*s+p.y*c);
      float pool=1./pow(1.+(r*r)/(uLampR*uLampR*1.5),1.7);
      float sh=smoothstep(-.45,.8,sdRB(q,uCar,.55)); sh=mix(1.,mix(.4,1.,sh),uShadow);
      vec3 alb=mix(vec3(.86,.86,.875)*(.95+.1*n)*(1.-.08*pud),vec3(.97,.97,.98),plat);
      float gd=length((fract(p/.6+.5)-.5)*.6); float aa=fwidth(gd)*1.2;
      alb*=1.-.3*smoothstep(.03+aa,.02-aa,gd)*(1.-plat)/(1.+aa*30.);     // the floor is a grid of dots
      vec3 col=alb*mix(.7,1.,pool)*sh*uLamp;
      col+=alb*uWashCol*smoothstep(7.2,12.4,r)*.2*uLamp;                   // warm spill from the wall
      float f=q.y-uHeadZ; float beam=smoothstep(.0,1.6,f)*exp(-f*.3)*exp(-pow(q.x/(.75+.22*f),2.));
      col+=(alb+.003)*beam*uHead*.5*vec3(1.,.95,.9);
      col+=refl*F*reflK;
      col*=1.-.5*smoothstep(.016,.0,abs(r-uPlat));
      float ang=atan(q.x,q.y)/6.2831853;
      float isMajor=step(abs(fract(ang*12.+.5)-.5),.5/6.);
      float inner=uPlat-mix(.2,.27,isMajor);
      float band=smoothstep(.0,.01,r-inner)*smoothstep(.0,.01,(uPlat-.13)-r);
      float tk=length(vec2(abs(fract(ang*72.+.5)-.5)*(6.2831853*r/72.),r-(uPlat-.165-.035*isMajor)));
      float dr=mix(.016,.034,isMajor);
      col=mix(col,mix(vec3(.07),vec3(.95,.33,.18),isMajor),smoothstep(dr+.004,dr-.004,tk)*step(.5,band+.5*isMajor)*mix(.3,1.,uLamp));
      float fd=length(cameraPosition-vW); col=mix(col,uFog,1.-exp(-uFogD*uFogD*fd*fd));
      gl_FragColor=vec4(col,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

export interface FloorUniforms {
  uTurn: U<number>; uCar: U<THREE.Vector2>; uHead: U<number>; uHeadZ: U<number>; uLamp: U<number>;
}

export function buildHall(scene: THREE.Scene) {
  const arcadeGeo = buildArcade();
  const noiseTex = noiseCanvas();
  const flutedTex = flutedCanvas();
  const shellTex = flutedTex.clone(); shellTex.repeat.set(36, 2.2); shellTex.needsUpdate = true;

  const wallMat = new THREE.MeshStandardMaterial({ color: 0xf2f2f4, roughness: 0.92, metalness: 0, map: flutedTex, bumpMap: flutedTex, bumpScale: 0.5, envMapIntensity: 0.9 });
  const soffitMat = new THREE.MeshStandardMaterial({ color: 0xfafafa, roughness: 0.9, bumpMap: noiseTex, bumpScale: 0.15, envMapIntensity: 0.9 });
  const hall = new THREE.Group(); scene.add(hall);
  hall.add(new THREE.Mesh(arcadeGeo.wall, wallMat), new THREE.Mesh(arcadeGeo.soffit, soffitMat));

  // outer wall + ceiling
  const shellMat = new THREE.MeshStandardMaterial({ color: 0xe6e6e9, roughness: 0.95, side: THREE.BackSide, map: shellTex, bumpMap: shellTex, bumpScale: 0.4, envMapIntensity: 0.5 });
  const outer = new THREE.Mesh(new THREE.CylinderGeometry(HALL.rWall, HALL.rWall, HALL.height, 96, 1, true), shellMat);
  outer.position.y = HALL.height / 2; hall.add(outer);
  const ceiling = new THREE.Mesh(new THREE.CircleGeometry(HALL.rWall, 96), new THREE.MeshStandardMaterial({ color: 0xf4f4f5, roughness: 1, envMapIntensity: 0 }));
  ceiling.rotation.x = Math.PI / 2; ceiling.position.y = HALL.height; hall.add(ceiling);

  const lamp = buildLamp(new THREE.Color(1.3, 0.4, 0.2)); hall.add(lamp.group);
  const lampBase = lamp.emitters.map((m) => m.color.clone());

  // haze: a faint curtain of light falling from the ring, plus slow dust in the air
  const coneMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uI: { value: 0 } },
    vertexShader: "varying vec3 vW,vN; void main(){ vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }",
    fragmentShader: `uniform float uI; varying vec3 vW,vN;
      void main(){ float h=clamp(vW.y/${HALL.lampY.toFixed(2)},0.,1.); float f=pow(abs(dot(normalize(vN),normalize(cameraPosition-vW))),1.6);
        float a=uI*f*mix(.18,1.,h*h)*smoothstep(0.,.1,h)*smoothstep(1.,.93,h); gl_FragColor=vec4(vec3(.95,.33,.18),a*0.5); }`,
  });
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(HALL.lampR, HALL.lampR * 1.32, HALL.lampY, 96, 1, true), coneMat);
  cone.position.y = HALL.lampY / 2; cone.renderOrder = 3; hall.add(cone);
  const n = 420, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * 5.2; pos.set([Math.sin(a) * r, 0.15 + Math.random() * 3.2, Math.cos(a) * r], i * 3); }
  const dustGeo = new THREE.BufferGeometry(); dustGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const dustMat = new THREE.PointsMaterial({ color: 0x111111, size: 0.024, sizeAttenuation: true, transparent: true, opacity: 0, depthWrite: false, fog: false });
  const dust = new THREE.Points(dustGeo, dustMat); dust.renderOrder = 4; hall.add(dust);

  lampLit(ceiling.material as THREE.MeshStandardMaterial, 0, false); lampLit(wallMat, 0.16, false); lampLit(soffitMat, 0.1, false); lampLit(shellMat, 0.8, true);

  const floor = new Reflector(new THREE.CircleGeometry(HALL.rWall, 128), { textureWidth: 1024, textureHeight: 1024, clipBias: 0.003, multisample: 0, shader: floorShader });
  floor.rotation.x = -Math.PI / 2; scene.add(floor);
  const rt = floor.getRenderTarget(); rt.texture.generateMipmaps = true; rt.texture.minFilter = THREE.LinearMipmapLinearFilter;
  const FU = (floor.material as THREE.ShaderMaterial).uniforms as unknown as FloorUniforms;

  /** Bakes the reflection environment: a dark copy of the hall, the warm wall, a brighter ring lamp and the HDRI. */
  function buildEnvironment(renderer: THREE.WebGLRenderer, hdr: THREE.Texture | null) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const env = new THREE.Scene();
    if (hdr) { hdr.mapping = THREE.EquirectangularReflectionMapping; env.background = hdr; env.backgroundIntensity = 0.1; env.backgroundBlurriness = 0.12; env.backgroundRotation.y = 0.6; }
    else env.background = new THREE.Color(0xd4d4d8);
    const dark = new THREE.MeshBasicMaterial({ color: 0xdcdce0 });
    env.add(new THREE.Mesh(arcadeGeo.wall, new THREE.MeshBasicMaterial({ color: 0xcfcfd4 })), new THREE.Mesh(arcadeGeo.soffit, new THREE.MeshBasicMaterial({ color: 0xe6e6ea })));
    // the coral wall, so the paint picks up a coral edge along its lower body
    {
      const wc = document.createElement("canvas"); wc.width = 4; wc.height = 128; const wx = wc.getContext("2d")!; const wg = wx.createLinearGradient(0, 128, 0, 0);
      wg.addColorStop(0, "#f2542d"); wg.addColorStop(0.25, "#e6c8c0"); wg.addColorStop(0.6, "#e3e3e6"); wg.addColorStop(1, "#d6d6da"); wx.fillStyle = wg; wx.fillRect(0, 0, 4, 128);
      const wt = new THREE.CanvasTexture(wc); wt.colorSpace = THREE.SRGBColorSpace;
      const w = new THREE.Mesh(new THREE.CylinderGeometry(HALL.rWall, HALL.rWall, HALL.height, 48, 1, true), new THREE.MeshBasicMaterial({ map: wt, side: THREE.BackSide, color: new THREE.Color(0.8, 0.8, 0.8) }));
      w.position.y = HALL.height / 2; env.add(w);
    }
    env.add(buildLamp(new THREE.Color(4.4, 1.5, 0.8)).group);
    // floor: pale grey with a soft pool of light under the lamp
    const c = document.createElement("canvas"); c.width = c.height = 256; const x = c.getContext("2d")!;
    const gr = x.createRadialGradient(128, 128, 0, 128, 128, 128); gr.addColorStop(0, "#f4f4f5"); gr.addColorStop(0.3, "#e3e3e6"); gr.addColorStop(0.7, "#d0d0d4"); gr.addColorStop(1, "#c4c4c8");
    x.fillStyle = gr; x.fillRect(0, 0, 256, 256);
    const fl = new THREE.Mesh(new THREE.CircleGeometry(HALL.rWall, 64), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c) })); fl.rotation.x = -Math.PI / 2; env.add(fl);
    const cap = new THREE.Mesh(new THREE.RingGeometry(HALL.rIn, 30, 64), dark); cap.rotation.x = Math.PI / 2; cap.position.y = HALL.height; env.add(cap);
    const tex = pmrem.fromScene(env, 0, 0.1, 80, { size: 512, position: new THREE.Vector3(0, 0.85, 0) }).texture;
    scene.environment = tex; scene.environmentIntensity = 1;
  }

  return { lampEmitters: lamp.emitters, lampBase, coneMat, dust, dustMat, floor, FU, buildEnvironment };
}
