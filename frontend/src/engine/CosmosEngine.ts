import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CelestialBodySpec, GovernorMetrics, UniverseSector } from '../types/cosmos';
import { FrameGovernor } from './FrameGovernor';
import {
  BLACK_HOLE_FRAGMENT,
  BLACK_HOLE_VERTEX,
  STAR_BULGE_FRAGMENT,
  STAR_BULGE_VERTEX,
} from './shaders';

export const UNIVERSE_SECTORS: UniverseSector[] = [
  {
    id: 'solar',
    name: 'SOLAR SYSTEM // SECTOR 01',
    position: [0, 0, 0],
    accentHex: '#38bdf8',
    bodies: [
      { id: 'sun', universeId: 'solar', name: 'SOL (G2V)', kind: 'star', radius: 3.4, orbitRadius: 0, orbitSpeed: 0, colorHex: '#ffaa33', accentHex: '#ffdd77', tempK: 5778, gravityG: 27.9, description: 'G-type main-sequence star driving heliospheric space weather.' },
      { id: 'earth', universeId: 'solar', name: 'EARTH', kind: 'planet', radius: 1.05, orbitRadius: 11, orbitSpeed: 0.24, colorHex: '#2563eb', accentHex: '#60a5fa', tempK: 288, gravityG: 1.0, description: 'Magnetosphere-shielded ocean world tracked via CelesTrak & NOAA SWPC.' },
      { id: 'mars', universeId: 'solar', name: 'MARS', kind: 'planet', radius: 0.72, orbitRadius: 16, orbitSpeed: 0.16, colorHex: '#dc2626', accentHex: '#f87171', tempK: 210, gravityG: 0.38, description: 'Iron-oxide desert world with Olympus Mons & Valles Marineris.' },
      { id: 'saturn', universeId: 'solar', name: 'SATURN', kind: 'planet', radius: 2.1, orbitRadius: 24, orbitSpeed: 0.09, colorHex: '#eab308', accentHex: '#fde047', tempK: 134, gravityG: 1.06, description: 'Gas giant encircled by icy Cassini-division ring systems.' },
    ],
  },
  {
    id: 'trappist',
    name: 'TRAPPIST-1 // EXOPLANET SYSTEM',
    position: [120, 18, -90],
    accentHex: '#34d399',
    bodies: [
      { id: 'trappist_1e', universeId: 'trappist', name: 'TRAPPIST-1e', kind: 'exoplanet', radius: 0.96, orbitRadius: 8, orbitSpeed: 0.35, colorHex: '#10b981', accentHex: '#6ee7b7', tempK: 251, gravityG: 0.93, description: 'Habitable-zone terrestrial exoplanet (ESI 0.85, 12.43 pc).' },
    ],
  },
  {
    id: 'galactic_core',
    name: 'SAGITTARIUS A* // RELATIVISTIC CORE',
    position: [-140, -12, -130],
    accentHex: '#f97316',
    bodies: [
      { id: 'sagittarius_a', universeId: 'galactic_core', name: 'SAGITTARIUS A*', kind: 'black_hole', radius: 9.5, orbitRadius: 0, orbitSpeed: 0, colorHex: '#fb923c', accentHex: '#fdba74', tempK: 10000000, gravityG: 1e9, description: '4.3M solar-mass supermassive black hole with geodesic lensed accretion disk.' },
    ],
  },
];

export class CosmosEngine {
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private controls: OrbitControls;
  private governor: FrameGovernor;

  private starUniforms: Record<string, THREE.IUniform>;
  private blackHoleUniforms: Record<string, THREE.IUniform>;
  private bodyMeshes = new Map<string, THREE.Mesh>();
  private bodySpecs = new Map<string, CelestialBodySpec>();

  private mouseNdc = new THREE.Vector2(0, 0);
  private bulgeCurrent = 0;
  private bulgeTarget = 0;
  private warpFactor = 0;

  private cameraGoalPos = new THREE.Vector3(0, 14, 34);
  private controlsGoalTarget = new THREE.Vector3(0, 0, 0);
  private activeBodyId = 'earth';

  private rafId = 0;
  private clock = new THREE.Clock();

  constructor(
    private readonly container: HTMLElement,
    private readonly onMetrics: (m: GovernorMetrics) => void,
    private readonly onSelectBody: (spec: CelestialBodySpec) => void
  ) {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#02040a');

    this.camera = new THREE.PerspectiveCamera(60, container.clientWidth / container.clientHeight, 0.1, 2000);
    this.camera.position.copy(this.cameraGoalPos);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    container.appendChild(this.renderer.domElement);

    this.governor = new FrameGovernor(this.renderer);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;

    this.starUniforms = {
      uMouse: { value: this.mouseNdc },
      uAspect: { value: container.clientWidth / container.clientHeight },
      uBulge: { value: 0 },
      uWarpFactor: { value: 0 },
      uTime: { value: 0 },
    };

    this.blackHoleUniforms = {
      uTime: { value: 0 },
      uSpin: { value: 0.72 },
      uTempScale: { value: 1.0 },
      uMaxSteps: { value: 170 },
      uHoleCenter: { value: new THREE.Vector3(-140, -12, -130) },
    };

    this.buildStarfield();
    this.buildUniverseSectors();
    this.bindEvents();
    this.animate();
  }

  private buildStarfield(): void {
    const count = 24000;
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    const colors = new Float32Array(count * 3);
    const palette = [new THREE.Color('#bae6fd'), new THREE.Color('#fef08a'), new THREE.Color('#e9d5ff'), new THREE.Color('#ffffff')];

    for (let i = 0; i < count; i++) {
      const r = 180 + Math.random() * 650;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      positions[i * 3 + 2] = r * Math.cos(phi);
      seeds[i] = Math.random();
      const col = palette[i % palette.length];
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.ShaderMaterial({
      uniforms: this.starUniforms,
      vertexShader: STAR_BULGE_VERTEX,
      fragmentShader: STAR_BULGE_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.scene.add(new THREE.Points(geo, mat));
  }

  private buildUniverseSectors(): void {
    const ambient = new THREE.AmbientLight('#1e293b', 1.4);
    const sunLight = new THREE.PointLight('#fff4d6', 4.5, 160);
    this.scene.add(ambient, sunLight);

    for (const sector of UNIVERSE_SECTORS) {
      const origin = new THREE.Vector3(...sector.position);
      for (const spec of sector.bodies) {
        this.bodySpecs.set(spec.id, spec);

        if (spec.kind === 'black_hole') {
          const bhGeo = new THREE.SphereGeometry(spec.radius * 1.45, 64, 64);
          const bhMat = new THREE.ShaderMaterial({
            uniforms: this.blackHoleUniforms,
            vertexShader: BLACK_HOLE_VERTEX,
            fragmentShader: BLACK_HOLE_FRAGMENT,
            transparent: true,
            side: THREE.BackSide,
            depthWrite: false,
          });
          const bhMesh = new THREE.Mesh(bhGeo, bhMat);
          bhMesh.position.copy(origin);
          this.scene.add(bhMesh);
          this.bodyMeshes.set(spec.id, bhMesh);
          continue;
        }

        const geo = new THREE.SphereGeometry(spec.radius, 96, 96);
        const mat =
          spec.kind === 'star'
            ? new THREE.MeshBasicMaterial({ color: spec.colorHex })
            : new THREE.MeshStandardMaterial({
                color: spec.colorHex,
                roughness: 0.62,
                metalness: 0.12,
                emissive: spec.accentHex,
                emissiveIntensity: 0.08,
              });

        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(origin.x + spec.orbitRadius, origin.y, origin.z);
        mesh.userData = { bodyId: spec.id, origin };
        this.scene.add(mesh);
        this.bodyMeshes.set(spec.id, mesh);
      }
    }
  }

  public flyToBody(bodyId: string, zoomMode: 'orbit' | 'surface_skim' = 'orbit'): void {
    const mesh = this.bodyMeshes.get(bodyId);
    const spec = this.bodySpecs.get(bodyId);
    if (!mesh || !spec) return;

    this.activeBodyId = bodyId;
    this.warpFactor = 1.0;

    const standoff = zoomMode === 'surface_skim' ? spec.radius * 1.75 : Math.max(spec.radius * 3.6, 5.5);
    this.controlsGoalTarget.copy(mesh.position);
    this.cameraGoalPos.copy(mesh.position).add(new THREE.Vector3(standoff * 0.7, standoff * 0.42, standoff));
    this.onSelectBody(spec);
  }

  public setBlackHoleParams(spin: number, tempScale: number): void {
    this.blackHoleUniforms.uSpin.value = spin;
    this.blackHoleUniforms.uTempScale.value = tempScale;
  }

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    const onPointerMove = (e: PointerEvent) => {
      const rect = dom.getBoundingClientRect();
      this.mouseNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.mouseNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    };
    const onPointerDown = () => {
      this.bulgeTarget = 1.0;
    };
    const onPointerUp = () => {
      this.bulgeTarget = 0.0;
    };
    const onResize = () => {
      const w = this.container.clientWidth;
      const h = this.container.clientHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      this.starUniforms.uAspect.value = w / h;
    };

    dom.addEventListener('pointermove', onPointerMove);
    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('resize', onResize);
  }

  private animate = (): void => {
    this.rafId = requestAnimationFrame(this.animate);
    const dt = this.clock.getDelta();
    const elapsed = this.clock.elapsedTime;

    const metrics = this.governor.tick(dt, performance.now());
    this.blackHoleUniforms.uMaxSteps.value = metrics.raymarchSteps;
    this.onMetrics(metrics);

    this.bulgeCurrent += (this.bulgeTarget - this.bulgeCurrent) * Math.min(1, dt * 9.0);
    this.warpFactor = Math.max(0, this.warpFactor - dt * 0.85);

    this.starUniforms.uBulge.value = this.bulgeCurrent;
    this.starUniforms.uWarpFactor.value = this.warpFactor;
    this.starUniforms.uTime.value = elapsed;
    this.blackHoleUniforms.uTime.value = elapsed;

    const targetFov = 60 + this.warpFactor * 26;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 6.0);
      this.camera.updateProjectionMatrix();
    }

    for (const [id, spec] of this.bodySpecs.entries()) {
      const mesh = this.bodyMeshes.get(id);
      if (!mesh || spec.orbitRadius === 0) continue;
      const origin: THREE.Vector3 = mesh.userData.origin;
      const angle = elapsed * spec.orbitSpeed;
      mesh.position.x = origin.x + Math.cos(angle) * spec.orbitRadius;
      mesh.position.z = origin.z + Math.sin(angle) * spec.orbitRadius;
      mesh.rotation.y += dt * 0.35;
      if (id === this.activeBodyId) {
        this.controlsGoalTarget.copy(mesh.position);
      }
    }

    this.camera.position.lerp(this.cameraGoalPos, Math.min(1, dt * 3.2));
    this.controls.target.lerp(this.controlsGoalTarget, Math.min(1, dt * 4.5));
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.renderer.dispose();
  }
}
