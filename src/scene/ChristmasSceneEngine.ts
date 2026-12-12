import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { PhotoMemory, SceneCallbacks, TreeMode, TreeThemeId } from '../types';
import { createPhotoGalleryRig, PHOTO_RAYCAST_LAYER, PhotoGalleryRig } from './photoFrames';
import { TREE_THEMES } from './themes';
import { buildChristmasTreeRig, ChristmasTreeRig } from './treeBuilder';

function detectSoftwareWebGL(): boolean {
  const probeCanvas = document.createElement('canvas');
  const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param) || '');
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

export class ChristmasSceneEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private pmremEnv: THREE.Texture | null = null;
  private treeRig: ChristmasTreeRig;
  private photoRig: PhotoGalleryRig;
  private isSoftwareGl: boolean;

  private keyLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private starfieldPoints: THREE.Points;

  private callbacks: SceneCallbacks;
  private mode: TreeMode = 'tree';
  private targetMorph = 0;
  private currentMorph = 0;
  private morphVelocity = 0;
  private focusedPhotoIndex: number | null = null;
  private focusBlend = 0;
  private autoRotate = true;
  private currentBaseSpin = 0.22;
  private gestureSpinVelocity = 0;
  private targetGestureSpin = 0;
  private lastGestureSpinAt = 0;
  private lastSliderSyncTime = 0;

  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private pointerDownPos = new THREE.Vector2();
  private lastHoverRaycast = 0;

  private frameId = 0;
  private lastTime = performance.now();
  private elapsed = 0;
  private disposed = false;

  // Camera smooth spring transition targets (cancelled on user drag)
  private camTransitionActive = false;
  private camTargetPos = new THREE.Vector3(0, 4.05, 10.6);
  private camLookTarget = new THREE.Vector3(0, 3.65, 0);
  private camPosVel = new THREE.Vector3();
  private camLookVel = new THREE.Vector3();

  constructor(
    container: HTMLElement,
    initialThemeId: TreeThemeId,
    initialPhotos: PhotoMemory[],
    callbacks: SceneCallbacks
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();
    const theme = TREE_THEMES[initialThemeId];

    // 1. Renderer setup following Three.js studio PBR + software-GL standards
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.98;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.5));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    container.appendChild(this.renderer.domElement);

    // 2. Scene & horizon-matched fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(theme.backgroundHex);
    this.scene.fog = new THREE.FogExp2(theme.fogHex, 0.032);

    // 3. Mandatory Studio Environment Reflections (RoomEnvironment + PMREM)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.pmremEnv = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.pmremEnv;
    this.scene.environmentIntensity = 0.66;
    pmrem.dispose();

    // 4. Camera & OrbitControls (balanced 54° wide-angle lens)
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(54, width / height, 0.1, 130);
    this.camera.position.set(0, 4.05, 10.6);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0, 3.65, 0);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.055;
    this.controls.minDistance = 4.5;
    this.controls.maxDistance = 19.5;
    this.controls.maxPolarAngle = Math.PI * 0.492; // keep above snowy terrace floor
    this.controls.minPolarAngle = 0.25;
    this.controls.enablePan = false;
    this.controls.addEventListener('start', () => {
      // Cancel scripted camera glide immediately when user interacts
      this.camTransitionActive = false;
      this.camPosVel.set(0, 0, 0);
      this.camLookVel.set(0, 0, 0);
    });

    // 5. Balanced 3-Point Warm/Cool Studio Lighting Rig
    this.hemiLight = new THREE.HemisphereLight(0x88b4e8, 0x15121d, 0.48);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(theme.keyLightHex, 1.76);
    this.keyLight.position.set(6.5, 10.5, 7.5);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.width = 1024;
    this.keyLight.shadow.mapSize.height = 1024;
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 28;
    const d = 8.5;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.025;
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(theme.rimLightHex, 1.08);
    this.rimLight.position.set(-7.5, 7.5, -7.2);
    this.scene.add(this.rimLight);

    // 6. Distant subtle night sky starfield dome
    this.starfieldPoints = this.createNightSkyStarfield();
    this.scene.add(this.starfieldPoints);

    // 7. Build sculpted Christmas tree & photo keepsake gallery
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.treeRig = buildChristmasTreeRig(theme, maxAniso);
    this.scene.add(this.treeRig.rootGroup);

    this.photoRig = createPhotoGalleryRig(theme, maxAniso);
    this.treeRig.treeAssembly.add(this.photoRig.group);
    void this.photoRig.rebuildPhotos(initialPhotos);

    // 8. Cinematic Bloom Post-Processing (GPU only; skipped on software WebGL)
    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, Math.floor(width * 0.5)), Math.max(1, Math.floor(height * 0.5))),
        0.36, // makes the bright crown star radiate while keeping foliage crisp
        0.52,
        0.88
      );
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());

      // Pre-warm shaders once on GPU
      this.renderer.compile(this.scene, this.camera);
    }

    // 9. Raycasting dedicated to photo layer
    this.raycaster.layers.set(PHOTO_RAYCAST_LAYER);

    // 10. Event listeners
    window.addEventListener('resize', this.handleResize);
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.addEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);

    // Kick off animation loop
    this.tick();
  }

  private createNightSkyStarfield(): THREE.Points {
    const count = 650;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const c = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const r = 34 + Math.random() * 28;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(0.08 + Math.random() * 0.92); // upper sky hemisphere
      pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      pos[i * 3 + 1] = r * Math.cos(phi) + 2;
      pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      c.setHSL(0.58 + (Math.random() - 0.5) * 0.16, 0.35, 0.78 + Math.random() * 0.22);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.2,
      vertexColors: true,
      transparent: true,
      opacity: 0.56,
      sizeAttenuation: true,
      fog: false,
      depthWrite: false,
    });
    return new THREE.Points(geo, mat);
  }

  // =========================================================================
  // PUBLIC CONTROLS API
  // =========================================================================

  public setMode(newMode: TreeMode) {
    const wasFocused = this.focusedPhotoIndex !== null;
    this.mode = newMode;
    if (newMode === 'tree') {
      const alreadyTree = this.currentMorph < 0.15;
      this.targetMorph = 0;
      this.targetGestureSpin = 0;
      if (wasFocused) {
        this.focusedPhotoIndex = null;
        this.callbacks.onPhotoFocused(null);
      }
      // Only glide camera if switching from nebula (keeps photo retraction rock-steady when already in tree mode)
      if (!alreadyTree) {
        this.camTargetPos.set(0, 4.05, 10.6);
        this.camLookTarget.set(0, 3.65, 0);
        this.camTransitionActive = true;
      }
    } else if (newMode === 'nebula') {
      const alreadyNebula = this.currentMorph > 0.85;
      this.targetMorph = 1;
      if (wasFocused) {
        this.focusedPhotoIndex = null;
        this.callbacks.onPhotoFocused(null);
      }
      if (!alreadyNebula) {
        this.camTargetPos.set(0, 4.45, 12.0);
        this.camLookTarget.set(0, 3.55, 0);
        this.camTransitionActive = true;
      }
    } else if (newMode === 'focus') {
      this.grabPhotoByGesture();
      return;
    }
    this.callbacks.onModeChanged(this.mode);
  }

  /**
   * Opens a photo smoothly (cycles to the next memory if one is already open,
   * or picks the next keepsake in sequence so repeated pinch gestures feel natural).
   */
  public grabPhotoByGesture() {
    const count = this.photoRig.entries.length;
    if (count === 0) return;
    const nextIdx =
      this.focusedPhotoIndex === null
        ? Math.floor(Math.random() * count)
        : (this.focusedPhotoIndex + 1) % count;
    this.focusPhoto(nextIdx);
  }

  public setMorphSlider(value: number) {
    const clamped = Math.max(0, Math.min(1, value));
    this.targetMorph = clamped;
    if (this.focusedPhotoIndex !== null) {
      this.focusedPhotoIndex = null;
      this.callbacks.onPhotoFocused(null);
    }
    const inferred: TreeMode = clamped > 0.5 ? 'nebula' : 'tree';
    if (this.mode !== inferred) {
      this.mode = inferred;
      this.callbacks.onModeChanged(inferred);
    }
  }

  public focusPhoto(index: number | null) {
    const count = this.photoRig.entries.length;
    if (index === null || count === 0) {
      this.focusedPhotoIndex = null;
      this.callbacks.onPhotoFocused(null);
      this.mode = this.targetMorph > 0.5 ? 'nebula' : 'tree';
      this.callbacks.onModeChanged(this.mode);
      return;
    }
    const safeIdx = ((index % count) + count) % count;
    this.focusedPhotoIndex = safeIdx;
    this.targetGestureSpin = 0;
    this.mode = 'focus';
    this.callbacks.onPhotoFocused(safeIdx);
    this.callbacks.onModeChanged('focus');
  }

  public focusNextPhoto(delta: number) {
    const count = this.photoRig.entries.length;
    if (count === 0) return;
    const base = this.focusedPhotoIndex === null ? 0 : this.focusedPhotoIndex + delta;
    this.focusPhoto(base);
  }

  public setTheme(themeId: TreeThemeId) {
    const theme = TREE_THEMES[themeId];
    this.scene.background = new THREE.Color(theme.backgroundHex);
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.setHex(theme.fogHex);
    }
    this.keyLight.color.setHex(theme.keyLightHex);
    this.rimLight.color.setHex(theme.rimLightHex);
    this.treeRig.applyTheme(theme);
    this.photoRig.applyTheme(theme);
  }

  public setAutoRotate(enabled: boolean) {
    this.autoRotate = enabled;
  }

  public applyGestureSpin(velocity: number) {
    this.targetGestureSpin = THREE.MathUtils.clamp(velocity, -2.6, 2.6);
    this.lastGestureSpinAt = performance.now();
  }

  public async updatePhotos(memories: PhotoMemory[]) {
    const wasFocused = this.focusedPhotoIndex;
    await this.photoRig.rebuildPhotos(memories);
    if (wasFocused !== null && wasFocused >= memories.length) {
      this.focusPhoto(memories.length > 0 ? 0 : null);
    }
  }

  // =========================================================================
  // INTERACTION & RAYCASTING
  // =========================================================================

  private updatePointer(event: PointerEvent) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  }

  private handlePointerDown = (event: PointerEvent) => {
    this.pointerDownPos.set(event.clientX, event.clientY);
  };

  private handlePointerUp = (event: PointerEvent) => {
    // Distinguish tap/click from orbit drag
    const dist = Math.hypot(
      event.clientX - this.pointerDownPos.x,
      event.clientY - this.pointerDownPos.y
    );
    if (dist > 6) return;

    this.updatePointer(event);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.photoRig.getHitMeshes(), false);

    if (hits.length > 0) {
      const idx = hits[0].object.userData.photoIndex as number;
      if (this.focusedPhotoIndex === idx) {
        this.focusPhoto(null);
      } else {
        this.focusPhoto(idx);
      }
    } else if (this.focusedPhotoIndex !== null) {
      this.focusPhoto(null);
    }
  };

  private handlePointerMove = (event: PointerEvent) => {
    const now = performance.now();
    if (now - this.lastHoverRaycast < 65) return;
    this.lastHoverRaycast = now;

    this.updatePointer(event);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.photoRig.getHitMeshes(), false);
    this.renderer.domElement.style.cursor = hits.length > 0 ? 'pointer' : 'grab';
  };

  private handleResize = () => {
    if (this.disposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    if (this.composer) {
      this.composer.setSize(width, height);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(
        Math.max(1, Math.floor(width * 0.5)),
        Math.max(1, Math.floor(height * 0.5))
      );
    }
  };

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
  };

  // =========================================================================
  // RENDER LOOP (GPU rAF + Software-WebGL afterDraw Pacing)
  // =========================================================================

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 90);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = () => {
    if (this.disposed) return;

    const now = performance.now();
    const dt = Math.min((now - this.lastTime) / 1000, 0.05);
    this.lastTime = now;
    this.elapsed += dt;

    // 1. Sub-stepped critically-damped spring morph progression (velvet-smooth across webcam frames)
    const stiffness = 13.5; // velvet-smooth physical acceleration & settling
    const damping = 2.0 * Math.sqrt(stiffness); // critically damped: zero overshoot, zero jitter
    const mSubSteps = dt > 0.022 ? 3 : 2;
    const mStepDt = dt / mSubSteps;
    for (let s = 0; s < mSubSteps; s++) {
      const accel = (this.targetMorph - this.currentMorph) * stiffness - this.morphVelocity * damping;
      this.morphVelocity += accel * mStepDt;
      this.currentMorph = THREE.MathUtils.clamp(this.currentMorph + this.morphVelocity * mStepDt, 0, 1);
    }

    // Sync slider UI gently (~10Hz) so React re-renders never micro-stutter the 60fps loop
    if (this.callbacks.onMorphProgress && now - this.lastSliderSyncTime > 100) {
      if (Math.abs(this.targetMorph - this.currentMorph) > 0.008 || Math.abs(this.morphVelocity) > 0.008) {
        this.lastSliderSyncTime = now;
        this.callbacks.onMorphProgress(this.currentMorph);
      }
    }

    // 2. Smooth flywheel rotation of tree assembly (zero sawtooth stutter between webcam frames)
    const targetBaseSpin =
      this.focusedPhotoIndex === null && this.autoRotate
        ? this.currentMorph > 0.5
          ? 0.14
          : 0.22
        : 0;
    this.currentBaseSpin = THREE.MathUtils.damp(this.currentBaseSpin, targetBaseSpin, 3.6, dt);
    if (this.focusedPhotoIndex !== null || now - this.lastGestureSpinAt > 200) {
      this.targetGestureSpin = 0;
    }
    const spinDampRate = Math.abs(this.targetGestureSpin) > 0.01 ? 7.5 : 3.2;
    this.gestureSpinVelocity = THREE.MathUtils.damp(
      this.gestureSpinVelocity,
      this.targetGestureSpin,
      spinDampRate,
      dt
    );
    const activeGestureSpin = this.focusedPhotoIndex === null ? this.gestureSpinVelocity : 0;
    this.treeRig.treeAssembly.rotation.y += (this.currentBaseSpin + activeGestureSpin) * dt;

    // 3. Critically-damped camera transitions (zero abrupt frame-1 snap when gestures switch modes)
    if (this.camTransitionActive) {
      const cStiff = 10.5;
      const cDamp = 2.0 * Math.sqrt(cStiff);
      const safeDt = Math.min(dt, 0.033);

      this.camPosVel.x += ((this.camTargetPos.x - this.camera.position.x) * cStiff - this.camPosVel.x * cDamp) * safeDt;
      this.camPosVel.y += ((this.camTargetPos.y - this.camera.position.y) * cStiff - this.camPosVel.y * cDamp) * safeDt;
      this.camPosVel.z += ((this.camTargetPos.z - this.camera.position.z) * cStiff - this.camPosVel.z * cDamp) * safeDt;
      this.camera.position.addScaledVector(this.camPosVel, safeDt);

      this.camLookVel.x += ((this.camLookTarget.x - this.controls.target.x) * cStiff - this.camLookVel.x * cDamp) * safeDt;
      this.camLookVel.y += ((this.camLookTarget.y - this.controls.target.y) * cStiff - this.camLookVel.y * cDamp) * safeDt;
      this.camLookVel.z += ((this.camLookTarget.z - this.controls.target.z) * cStiff - this.camLookVel.z * cDamp) * safeDt;
      this.controls.target.addScaledVector(this.camLookVel, safeDt);

      if (
        this.camera.position.distanceTo(this.camTargetPos) < 0.025 &&
        this.controls.target.distanceTo(this.camLookTarget) < 0.025 &&
        this.camPosVel.lengthSq() < 0.002
      ) {
        this.camTransitionActive = false;
        this.camPosVel.set(0, 0, 0);
        this.camLookVel.set(0, 0, 0);
      }
    }

    this.controls.update();

    // 4. Advance tree & photo frame animations + soft nebula luminosity lift
    const targetFocusBlend = this.focusedPhotoIndex !== null ? 1 : 0;
    this.focusBlend = THREE.MathUtils.damp(this.focusBlend, targetFocusBlend, 6.0, dt);

    this.scene.environmentIntensity = (0.66 + this.currentMorph * 0.16) * (1 - this.focusBlend * 0.14);
    if (this.bloomPass) {
      // Wide, velvety glow when exploded; softly restrained when inspecting a photo so it never glares
      const baseStrength = 0.36 + this.currentMorph * 0.08;
      this.bloomPass.strength = baseStrength * (1 - this.focusBlend * 0.45);
      this.bloomPass.radius = 0.52 + this.currentMorph * 0.18;
      this.bloomPass.threshold = 0.88 + this.currentMorph * 0.04 + this.focusBlend * 0.18;
    }

    this.treeRig.update(this.elapsed, this.currentMorph, dt);
    this.photoRig.update(
      this.elapsed,
      this.currentMorph,
      this.focusedPhotoIndex,
      this.camera,
      this.treeRig.treeAssembly.rotation.y,
      dt
    );

    // 5. Render frame
    if (this.isSoftwareGl || !this.composer) {
      this.renderer.render(this.scene, this.camera);
    } else {
      this.composer.render();
    }

    // 6. Schedule next frame safely
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);

    window.removeEventListener('resize', this.handleResize);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.removeEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);

    this.controls.dispose();
    this.treeRig.dispose();
    this.photoRig.dispose();
    this.starfieldPoints.geometry.dispose();
    (this.starfieldPoints.material as THREE.Material).dispose();
    if (this.pmremEnv) this.pmremEnv.dispose();
    if (this.composer) this.composer.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
