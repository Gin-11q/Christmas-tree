import * as THREE from 'three';
import { PhotoMemory, ThemePalette } from '../types';
import { createPresetPhotoTexture, createUploadedPhotoTexture } from './proceduralTextures';
import { getTreeRadiusAtHeight } from './treeBuilder';

export interface PhotoFrameEntry {
  id: string;
  index: number;
  group: THREE.Group;
  photoMesh: THREE.Mesh;
  hitMesh: THREE.Mesh;
  texture: THREE.Texture;
  treePos: THREE.Vector3;
  treeQuat: THREE.Quaternion;
  nebulaPos: THREE.Vector3;
  nebulaAngle: number;
  nebulaRadius: number;
  nebulaY: number;
  phase: number;
  // Sub-stepped phase-locked focus spring (0 = resting in tree/nebula, 1 = focused in front of camera)
  focusWeight: number;
  focusVel: number;
  lastFocusPos: THREE.Vector3;
  lastFocusQuat: THREE.Quaternion;
  hasFocusAnchor: boolean;
  restScaleVal: number;
  diffuseVal: number;
  emissiveVal: number;
}

export interface PhotoGalleryRig {
  group: THREE.Group;
  entries: PhotoFrameEntry[];
  getHitMeshes: () => THREE.Object3D[];
  rebuildPhotos: (memories: PhotoMemory[]) => Promise<void>;
  update: (
    time: number,
    morph: number,
    focusedIndex: number | null,
    camera: THREE.Camera,
    treeWorldRotationY: number,
    dt: number
  ) => void;
  applyTheme: (theme: ThemePalette) => void;
  dispose: () => void;
}

// Pre-allocated scratch helpers (zero GC in render loop)
const _targetPos = new THREE.Vector3();
const _targetQuat = new THREE.Quaternion();
const _targetScale = new THREE.Vector3();
const _camDir = new THREE.Vector3();
const _worldFocusPos = new THREE.Vector3();
const _localFocusPos = new THREE.Vector3();
const _invParentQuat = new THREE.Quaternion();
const _worldLookMat = new THREE.Matrix4();
const _worldFocusQuat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _swayQuat = new THREE.Quaternion();
const _treeSwayQuat = new THREE.Quaternion();
const _nebulaQuat = new THREE.Quaternion();
const _restQuat = new THREE.Quaternion();
const _restPos = new THREE.Vector3();
const _focusPosOffset = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

export const PHOTO_RAYCAST_LAYER = 1;

/**
 * Creates a composite 5-part tactile 3D Gold-Leaf Polaroid Keepsake Frame manager.
 */
export function createPhotoGalleryRig(
  initialTheme: ThemePalette,
  maxAnisotropy: number
): PhotoGalleryRig {
  const group = new THREE.Group();
  let entries: PhotoFrameEntry[] = [];

  // Shared geometries across all photo frames
  const frameW = 0.72;
  const frameH = 0.88;
  const frameD = 0.032;

  // 1. Matte archival ivory Polaroid card body (low reflectance to prevent bloom glare)
  const cardGeo = new THREE.BoxGeometry(frameW, frameH, frameD);
  const cardBaseColor = new THREE.Color(0xc2b8a6);
  const cardFocusColor = new THREE.Color(0x9a9182);
  const cardMat = new THREE.MeshStandardMaterial({
    color: cardBaseColor.clone(),
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: 0.18,
  });

  // 2. Brushed-gold beveled outer trim bezel (4 thin mitered bars merged as clean trim)
  const bezelThick = 0.022;
  const bezelDepth = frameD + 0.012;
  const topBarGeo = new THREE.BoxGeometry(frameW + bezelThick * 2, bezelThick, bezelDepth);
  const sideBarGeo = new THREE.BoxGeometry(bezelThick, frameH, bezelDepth);

  const goldTrimMat = new THREE.MeshPhysicalMaterial({
    color: initialTheme.ornamentPrimary,
    metalness: 0.9,
    roughness: 0.24,
    clearcoat: 0.72,
    clearcoatRoughness: 0.16,
    envMapIntensity: 1.35,
  });

  // 3. Recessed glossy photo canvas plane
  const photoPlaneGeo = new THREE.PlaneGeometry(0.61, 0.61);

  // 4. Embossed dark velvet backplate
  const backGeo = new THREE.PlaneGeometry(frameW - 0.04, frameH - 0.04);
  const backMat = new THREE.MeshStandardMaterial({
    color: 0x171c29,
    roughness: 0.65,
    metalness: 0.35,
  });

  // 5. Delicate brushed-gold hanging loop at top center
  const loopGeo = new THREE.TorusGeometry(0.055, 0.011, 10, 24);

  // Invisible simplified raycast hit proxy on layer 1
  const hitGeo = new THREE.BoxGeometry(frameW + 0.14, frameH + 0.14, 0.14);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });

  function clearCurrentEntries() {
    entries.forEach((entry) => {
      group.remove(entry.group);
      (entry.photoMesh.material as THREE.Material).dispose();
      entry.texture.dispose();
    });
    entries = [];
  }

  async function rebuildPhotos(memories: PhotoMemory[]) {
    clearCurrentEntries();
    const count = Math.max(1, memories.length);

    for (let i = 0; i < memories.length; i++) {
      const mem = memories[i];
      let texture: THREE.Texture;

      if (mem.isUserUpload && mem.sourceUrl) {
        try {
          texture = await createUploadedPhotoTexture(mem.sourceUrl, maxAnisotropy);
        } catch {
          texture = createPresetPhotoTexture(i, mem.title, mem.subtitle, maxAnisotropy);
        }
      } else {
        texture = createPresetPhotoTexture(
          mem.presetIndex ?? i,
          mem.title,
          mem.subtitle,
          maxAnisotropy
        );
      }

      const frameGroup = new THREE.Group();

      // Part 1: Ivory archival Polaroid card
      const cardMesh = new THREE.Mesh(cardGeo, cardMat);
      cardMesh.castShadow = true;
      frameGroup.add(cardMesh);

      // Part 2: Brushed-gold outer trim bezel
      const topBar = new THREE.Mesh(topBarGeo, goldTrimMat);
      topBar.position.y = frameH * 0.5 + bezelThick * 0.5;
      const botBar = new THREE.Mesh(topBarGeo, goldTrimMat);
      botBar.position.y = -frameH * 0.5 - bezelThick * 0.5;
      const leftBar = new THREE.Mesh(sideBarGeo, goldTrimMat);
      leftBar.position.x = -frameW * 0.5 - bezelThick * 0.5;
      const rightBar = new THREE.Mesh(sideBarGeo, goldTrimMat);
      rightBar.position.x = frameW * 0.5 + bezelThick * 0.5;
      frameGroup.add(topBar, botBar, leftBar, rightBar);

      // Part 3: Crisp matte fine-art photo surface (no harsh specular glare or bloom blow-out)
      const photoMat = new THREE.MeshStandardMaterial({
        color: 0xd6d6d6,
        map: texture,
        roughness: 0.9,
        metalness: 0.0,
        envMapIntensity: 0.12,
        emissive: 0xffffff,
        emissiveMap: texture,
        emissiveIntensity: 0.09,
      });
      const photoMesh = new THREE.Mesh(photoPlaneGeo, photoMat);
      photoMesh.position.set(0, 0.065, frameD * 0.5 + 0.004);
      frameGroup.add(photoMesh);

      // Part 4: Elegant backplate
      const backMesh = new THREE.Mesh(backGeo, backMat);
      backMesh.rotation.y = Math.PI;
      backMesh.position.z = -(frameD * 0.5 + 0.004);
      frameGroup.add(backMesh);

      // Part 5: Gold hanging loop
      const loopMesh = new THREE.Mesh(loopGeo, goldTrimMat);
      loopMesh.position.set(0, frameH * 0.5 + 0.055, 0);
      frameGroup.add(loopMesh);

      // Raycast hit proxy (layer 1)
      const hitMesh = new THREE.Mesh(hitGeo, hitMat);
      hitMesh.layers.set(PHOTO_RAYCAST_LAYER);
      hitMesh.userData.photoIndex = i;
      hitMesh.userData.photoId = mem.id;
      frameGroup.add(hitMesh);

      // Arrange along a graceful golden spiral nestled snugly right against the soft outer spruce canopy
      const t = 0.14 + (i / Math.max(1, count - 1)) * 0.66;
      const angle = i * 2.15 + 0.45;
      const treeY = 1.52 + t * 4.95;
      // Match treeBuilder's exact height mapping (y = 1.02 + tTree * 5.95)
      const tTree = THREE.MathUtils.clamp((treeY - 1.02) / 5.95, 0, 1);

      // Tight local contour sample directly behind the Polaroid so frames hug the tree without a gap or clipping
      let canopyEnvelopeR = 0;
      for (const dtSample of [-0.04, 0, 0.04]) {
        const ts = THREE.MathUtils.clamp(tTree + dtSample, 0, 1);
        for (const daSample of [-0.14, 0, 0.14]) {
          canopyEnvelopeR = Math.max(canopyEnvelopeR, getTreeRadiusAtHeight(ts, angle + daSample));
        }
      }
      // Snug fit kissing the outer feathery Nordmann fir tips (zero floating gap, zero needle piercing)
      const treeR = canopyEnvelopeR + 0.27 + (1 - tTree) * 0.04;
      const treePos = new THREE.Vector3(Math.cos(angle) * treeR, treeY, Math.sin(angle) * treeR);

      // Face outward along the spiral normal, pitched parallel to the conical tree slope
      const outYaw = Math.atan2(treePos.x, treePos.z);
      _euler.set(-0.26, outYaw, (i % 2 === 0 ? 1 : -1) * 0.05, 'YXZ');
      const treeQuat = new THREE.Quaternion().setFromEuler(_euler);

      // Nebula orbit gallery ring around the viewer
      const nebulaAngle = (i / count) * Math.PI * 2;
      const nebulaRadius = 4.65 + (i % 2) * 0.65;
      const nebulaY = 3.55 + Math.sin(nebulaAngle * 2) * 0.85;
      const nebulaPos = new THREE.Vector3(
        Math.cos(nebulaAngle) * nebulaRadius,
        nebulaY,
        Math.sin(nebulaAngle) * nebulaRadius
      );

      frameGroup.position.copy(treePos);
      frameGroup.quaternion.copy(treeQuat);
      group.add(frameGroup);

      entries.push({
        id: mem.id,
        index: i,
        group: frameGroup,
        photoMesh,
        hitMesh,
        texture,
        treePos,
        treeQuat,
        nebulaPos,
        nebulaAngle,
        nebulaRadius,
        nebulaY,
        phase: i * 1.17,
        focusWeight: 0,
        focusVel: 0,
        lastFocusPos: new THREE.Vector3(),
        lastFocusQuat: new THREE.Quaternion(),
        hasFocusAnchor: false,
        restScaleVal: 1.0,
        diffuseVal: 0.84,
        emissiveVal: 0.09,
      });
    }
  }

  function applyTheme(theme: ThemePalette) {
    goldTrimMat.color.setHex(theme.ornamentPrimary);
  }

  function update(
    time: number,
    morph: number,
    focusedIndex: number | null,
    camera: THREE.Camera,
    treeWorldRotationY: number,
    dt: number
  ) {
    const smoothMorph = morph * morph * (3 - 2 * morph);
    const clampedDt = Math.min(dt, 0.05);
    const matDamp = 1 - Math.exp(-6.0 * clampedDt);
    const restScaleDamp = 1 - Math.exp(-5.5 * clampedDt);

    // Precompute camera-front world target once (used when a photo is focused)
    if (focusedIndex !== null) {
      camera.getWorldDirection(_camDir);
      _worldFocusPos.copy(camera.position).addScaledVector(_camDir, 2.42);

      // Convert world focus position into treeAssembly's local coordinate frame
      _invParentQuat.setFromAxisAngle(_up, -treeWorldRotationY);
      _localFocusPos.copy(_worldFocusPos).applyQuaternion(_invParentQuat);

      // Face camera cleanly (oriented upright toward camera)
      _worldLookMat.lookAt(_worldFocusPos, camera.position, _up);
      _worldFocusQuat.setFromRotationMatrix(_worldLookMat);
      _swayQuat.setFromAxisAngle(_up, Math.PI);
      _worldFocusQuat.multiply(_swayQuat);
      _worldFocusQuat.premultiply(_invParentQuat);

      _focusPosOffset.copy(_localFocusPos);
      _focusPosOffset.y += Math.sin(time * 1.6) * 0.018;
    }

    // Fixed-timestep sub-stepping keeps spring integration mathematically identical even if a webcam frame spikes dt
    const subSteps = clampedDt > 0.022 ? 3 : 2;
    const stepDt = clampedDt / subSteps;

    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      const isFocused = focusedIndex === i;

      // 1. Always compute exact resting pose (tree <-> orbiting nebula ring)
      const orbitAng = e.nebulaAngle + time * 0.14;
      const nx = Math.cos(orbitAng) * e.nebulaRadius;
      const nz = Math.sin(orbitAng) * e.nebulaRadius;
      const ny = e.nebulaY + Math.sin(time * 0.9 + e.phase) * 0.18;

      _restPos.set(
        THREE.MathUtils.lerp(e.treePos.x, nx, smoothMorph),
        THREE.MathUtils.lerp(e.treePos.y, ny, smoothMorph),
        THREE.MathUtils.lerp(e.treePos.z, nz, smoothMorph)
      );

      const swayZ = Math.sin(time * 1.15 + e.phase) * 0.035;
      _euler.set(0, 0, swayZ);
      _swayQuat.setFromEuler(_euler);
      _treeSwayQuat.copy(e.treeQuat).multiply(_swayQuat);

      const outYaw = Math.atan2(_restPos.x, _restPos.z);
      _euler.set(0.05 * Math.sin(time + e.phase), outYaw, swayZ * 0.8, 'YXZ');
      _nebulaQuat.setFromEuler(_euler);
      _restQuat.slerpQuaternions(_treeSwayQuat, _nebulaQuat, smoothMorph);

      // Update live camera-front anchor while focused; freeze anchor smoothly on retract so it flies cleanly home
      if (isFocused) {
        if (!e.hasFocusAnchor) {
          e.lastFocusPos.copy(_focusPosOffset);
          e.lastFocusQuat.copy(_worldFocusQuat);
          e.hasFocusAnchor = true;
        } else {
          const anchorDamp = 1 - Math.exp(-14.0 * clampedDt);
          e.lastFocusPos.lerp(_focusPosOffset, anchorDamp);
          e.lastFocusQuat.slerp(_worldFocusQuat, anchorDamp);
        }
      }

      // 2. Sub-stepped critically-damped spring for unified focusWeight in [0, 1]
      // Responsive on open, feather-light velvety glide on retract
      const targetFocus = isFocused ? 1 : 0;
      const fStiff = isFocused ? 28.0 : 17.0;
      const fDamp = 2.0 * Math.sqrt(fStiff);
      for (let s = 0; s < subSteps; s++) {
        const accel = (targetFocus - e.focusWeight) * fStiff - e.focusVel * fDamp;
        e.focusVel += accel * stepDt;
        e.focusWeight += e.focusVel * stepDt;
      }
      if (e.focusWeight < 0.0005 && !isFocused && Math.abs(e.focusVel) < 0.001) {
        e.focusWeight = 0;
        e.focusVel = 0;
        e.hasFocusAnchor = false;
      } else {
        e.focusWeight = THREE.MathUtils.clamp(e.focusWeight, 0, 1);
      }

      // 3. Smoothly damp resting scale (slight dim for background frames when another photo is open)
      const targetRestScale = focusedIndex !== null && !isFocused ? 0.8 : 1.0 + smoothMorph * 0.22;
      e.restScaleVal = THREE.MathUtils.lerp(e.restScaleVal, targetRestScale, restScaleDamp);

      // 4. Phase-locked position, quaternion & scale interpolation (zero drift, zero stiffness jump, zero twist lag)
      const u = e.focusWeight;
      if (u > 0.0001 && e.hasFocusAnchor) {
        _targetPos.lerpVectors(_restPos, e.lastFocusPos, u);
        // Gentle graceful outward & upward arc mid-flight so photo sweeps around foliage without ever clipping
        const arc = Math.sin(u * Math.PI);
        const horizLen = Math.hypot(_targetPos.x, _targetPos.z);
        if (horizLen > 0.001) {
          const outwardPush = arc * (1 - smoothMorph) * 0.52;
          _targetPos.x += (_targetPos.x / horizLen) * outwardPush;
          _targetPos.z += (_targetPos.z / horizLen) * outwardPush;
        }
        _targetPos.y += arc * 0.18;
        e.group.position.copy(_targetPos);

        _targetQuat.slerpQuaternions(_restQuat, e.lastFocusQuat, u);
        e.group.quaternion.copy(_targetQuat);

        const sc = THREE.MathUtils.lerp(e.restScaleVal, 1.48, u);
        e.group.scale.setScalar(sc);
      } else {
        e.group.position.copy(_restPos);
        e.group.quaternion.copy(_restQuat);
        e.group.scale.setScalar(e.restScaleVal);
      }

      // 5. Calibrate photo exposure smoothly with focusWeight so brightness never pops on open/retract
      const pMat = e.photoMesh.material as THREE.MeshStandardMaterial;
      const targetDiffuse = THREE.MathUtils.lerp(
        focusedIndex !== null && !isFocused ? 0.58 : 0.84,
        0.28,
        u
      );
      const targetEmissive = THREE.MathUtils.lerp(
        focusedIndex !== null && !isFocused ? 0.05 : 0.09,
        0.36,
        u
      );
      e.diffuseVal = THREE.MathUtils.lerp(e.diffuseVal, targetDiffuse, matDamp);
      e.emissiveVal = THREE.MathUtils.lerp(e.emissiveVal, targetEmissive, matDamp);
      pMat.color.setRGB(e.diffuseVal, e.diffuseVal, e.diffuseVal);
      pMat.emissiveIntensity = e.emissiveVal;
    }

    // Gently tone Polaroid card & gold bezel brightness when a photo is brought close to the camera
    cardMat.color.lerp(focusedIndex !== null ? cardFocusColor : cardBaseColor, matDamp);
    goldTrimMat.envMapIntensity = THREE.MathUtils.lerp(
      goldTrimMat.envMapIntensity,
      focusedIndex !== null ? 0.65 : 1.35,
      matDamp
    );
  }

  function getHitMeshes(): THREE.Object3D[] {
    return entries.map((e) => e.hitMesh);
  }

  function dispose() {
    clearCurrentEntries();
    cardGeo.dispose();
    cardMat.dispose();
    topBarGeo.dispose();
    sideBarGeo.dispose();
    goldTrimMat.dispose();
    photoPlaneGeo.dispose();
    backGeo.dispose();
    backMat.dispose();
    loopGeo.dispose();
    hitGeo.dispose();
    hitMat.dispose();
  }

  return {
    group,
    get entries() {
      return entries;
    },
    getHitMeshes,
    rebuildPhotos,
    update,
    applyTheme,
    dispose,
  };
}
