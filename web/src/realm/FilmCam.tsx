// DEV only: a camera (and light) the film recorder can drive through window.__filmcam, laid over whatever owns the
// camera (the map controls, the player rig or a hall game). Runs after them (priority 0.5) and before the post chain
// renders (1). Nothing here ships: Realm mounts it only in dev.
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { ground } from './heights.ts';
import { CAPITAL, HOUSES, LANDMARKS } from './layout.ts';
import { SUN } from './Realm.tsx';
import { LOW } from './play.ts';

export interface FilmShot { p: [number, number, number]; t: [number, number, number]; fov?: number; roll?: number }
export interface FilmLight { sun?: [number, number, number]; color?: string; intensity?: number; exposure?: number; fog?: [string, number, number]; hemi?: number; sky?: { turbidity?: number; rayleigh?: number; mie?: number; g?: number }; bg?: string }
export const film = { cam: null as FilmShot | null, light: null as FilmLight | null, baseFov: 42 };
if (import.meta.env.DEV) Object.assign(window, { __filmcam: film, __THREE: THREE, __layout: { ground, CAPITAL, HOUSES, LANDMARKS } });

const look = new THREE.Vector3();
const base = { sun: new THREE.Vector3(), color: new THREE.Color(), intensity: 0, exposure: 1, hemi: 0, sky: {} as Record<string, number>, saved: false };
export function FilmCam() {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const scene = useThree((s) => s.scene);
  const gl = useThree((s) => s.gl);
  useFrame(() => {
    // Only while a shot sets its own light: otherwise the day's light (DayNight.tsx) is left alone.
    if (film.light) lightPass(scene, gl);
    const c = film.cam;
    // A positive priority turns off R3F's own render; without the post chain (phones) we render here instead.
    if (!c) {
      if (camera.fov !== film.baseFov) { camera.fov = film.baseFov; camera.updateProjectionMatrix(); }
      if (LOW) gl.render(scene, camera);
      return;
    }
    camera.position.set(c.p[0], c.p[1], c.p[2]);
    camera.up.set(0, 1, 0);
    camera.lookAt(look.set(c.t[0], c.t[1], c.t[2]));
    if (c.roll) camera.rotateZ(c.roll);
    const fov = c.fov ?? film.baseFov;
    if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
    if (LOW) gl.render(scene, camera);
  }, 0.5);
  return null;
}

function lightPass(scene: THREE.Scene, gl: THREE.WebGLRenderer) {
  let sun: THREE.DirectionalLight | undefined, sky: THREE.Mesh | undefined, hemi: THREE.HemisphereLight | undefined;
  scene.traverse((o) => {
    if ((o as THREE.DirectionalLight).isDirectionalLight && (o as THREE.DirectionalLight).castShadow && (o as THREE.DirectionalLight).intensity > 0) sun = o as THREE.DirectionalLight;
    else if ((o as THREE.HemisphereLight).isHemisphereLight) hemi = o as THREE.HemisphereLight;
    else if ((o as THREE.Mesh).isMesh && ((o as THREE.Mesh).material as THREE.ShaderMaterial)?.uniforms?.sunPosition) sky = o as THREE.Mesh;
  });
  if (!sun) return;
  if (!base.saved) { base.sun.copy(SUN); base.color.copy(sun.color); base.intensity = sun.intensity; base.exposure = gl.toneMappingExposure; base.hemi = hemi?.intensity ?? 0; base.saved = true; }
  const L = film.light;
  if (L?.sun) SUN.set(...L.sun).normalize(); else SUN.copy(base.sun);
  sun.color.set(L?.color ?? base.color);
  sun.intensity = L?.intensity ?? base.intensity;
  gl.toneMappingExposure = L?.exposure ?? base.exposure;
  if (hemi) hemi.intensity = L?.hemi ?? base.hemi;
  if (sky) {
    const u = (sky.material as THREE.ShaderMaterial).uniforms;
    (u.sunPosition.value as THREE.Vector3).copy(SUN).multiplyScalar(1000);
    const map = { turbidity: 'turbidity', rayleigh: 'rayleigh', mie: 'mieCoefficient', g: 'mieDirectionalG' } as const;
    for (const [k, name] of Object.entries(map)) {
      if (!(name in base.sky)) base.sky[name] = u[name].value;
      u[name].value = (L?.sky as Record<string, number> | undefined)?.[k] ?? base.sky[name];
    }
  }
  if (L?.fog && scene.fog instanceof THREE.Fog) { scene.fog.color.set(L.fog[0]); scene.fog.near = L.fog[1]; scene.fog.far = L.fog[2]; }
}
