import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { ThemePalette } from '../types';
import {
  createBarkTextures,
  createBotanicalSpruceTextures,
  createContactShadowTexture,
  createPineNeedleTexture,
  createSilkRibbonTexture,
  createSnowTerraceTextures,
} from './proceduralTextures';

export interface MorphPose {
  treePos: THREE.Vector3;
  treeQuat: THREE.Quaternion;
  treeScale: THREE.Vector3;
  nebulaPos: THREE.Vector3;
  nebulaQuat: THREE.Quaternion;
  nebulaScale: THREE.Vector3;
  phase: number;
  orbitRadius: number;
  orbitSpeed: number;
}

export interface ChristmasTreeRig {
  rootGroup: THREE.Group;
  treeAssembly: THREE.Group;
  starGroup: THREE.Group;
  ribbonGroup: THREE.Group;
  baseGroup: THREE.Group;
  giftsGroup: THREE.Group;
  starLight: THREE.PointLight;
  innerLight: THREE.PointLight;
  update: (time: number, morph: number, dt: number) => void;
  applyTheme: (theme: ThemePalette) => void;
  dispose: () => void;
}

// Reusable scratch math objects (zero GC in render loop)
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _mat = new THREE.Matrix4();
const _euler = new THREE.Euler();
const _spinQuat = new THREE.Quaternion();
const _upAxis = new THREE.Vector3(0, 1, 0);
const _color = new THREE.Color();

/**
 * Deterministic PRNG for consistent sculpted tree silhouette across renders.
 */
function createRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Computes the organic spruce silhouette radius at normalized height t in [0, 1].
 * Combines a natural parabolic taper with scalloped evergreen tier whorls.
 */
export function getTreeRadiusAtHeight(t: number, angle: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  // Parabolic Nordmann fir curve (wider graceful skirt at bottom, refined point at top)
  const baseProfile = Math.pow(1 - clamped, 0.86) * 2.55 + 0.08 * (1 - clamped);
  // 9 cascading bough tiers with subtle droop bulge
  const tierWave = 0.88 + 0.2 * Math.pow(Math.sin(clamped * Math.PI * 9.0), 2);
  // Radial branch star-whorl scallops (7 main limbs per tier, staggered by height)
  const limbScallop = 0.92 + 0.12 * Math.cos(angle * 7.0 + clamped * 14.0);
  return baseProfile * tierWave * limbScallop;
}

/**
 * Builds a gently arched & cupped 3D botanical sprig card with vertex-baked
 * volumetric Ambient Occlusion (aBoughAo) and outer-tip weight (aTipWeight).
 */
function createCurvedSprigCard(
  width: number,
  length: number,
  droopY: number,
  cupY: number,
  yaw: number,
  pitch: number,
  roll: number,
  offsetX: number,
  offsetY: number,
  offsetZ: number
): THREE.BufferGeometry {
  const segX = 2;
  const segY = 3;
  const geo = new THREE.PlaneGeometry(width, length, segX, segY);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  const aoArr = new Float32Array(pos.count);
  const tipArr = new Float32Array(pos.count);

  // Remap PlaneGeometry (XY centered) so v=0 sits at twig base (z=0) and v=1 extends outward (+Z)
  for (let i = 0; i < pos.count; i++) {
    const u = uv.getX(i); // 0..1 across width
    const v = uv.getY(i); // 0..1 from base to tip
    const x = (u - 0.5) * width;
    const z = v * length;
    // Organic gravity droop along length + subtle V-cup across needle blades
    const y = -Math.pow(v, 1.75) * droopY + Math.abs(u - 0.5) * 2.0 * cupY * (0.3 + 0.7 * v);
    pos.setXYZ(i, x, y, z);

    // Deeper forest AO at inner twig base; bright & responsive to breeze/SSS toward outer feathered tips
    aoArr[i] = 0.42 + 0.58 * Math.pow(v, 0.78);
    tipArr[i] = Math.pow(v, 1.25);
  }

  geo.setAttribute('aBoughAo', new THREE.BufferAttribute(aoArr, 1));
  geo.setAttribute('aTipWeight', new THREE.BufferAttribute(tipArr, 1));

  // Orient & offset card into the composite 3D bough fan
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(offsetX, offsetY, offsetZ),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ')),
    new THREE.Vector3(1, 1, 1)
  );
  geo.applyMatrix4(m);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a lush 3-card curved 3D feathery Nordmann fir bough spray
 * (full volumetric density with ~60% lower GPU alpha-overdraw during rotation & retraction).
 */
function createPineBoughGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    // 1. Wide central drooping evergreen spray
    createCurvedSprigCard(0.58, 0.56, 0.11, 0.045, 0, 0.04, 0, 0, 0, -0.02),
    // 2. Crossed left V-feathered spray (volumetric fullness from side, bottom & top angles)
    createCurvedSprigCard(0.5, 0.49, 0.09, 0.036, -0.32, -0.06, 0.56, -0.03, 0.015, 0.01),
    // 3. Crossed right V-feathered spray
    createCurvedSprigCard(0.5, 0.49, 0.09, 0.036, 0.32, -0.06, -0.56, 0.03, 0.015, 0.01),
  ];

  const merged = BufferGeometryUtils.mergeGeometries(parts, false);
  parts.forEach((g) => g.dispose());
  merged.computeVertexNormals();
  return merged;
}

/**
 * Builds a subtle dark-evergreen shadowed inner core canopy so alpha-cutout
 * feathery pine sprigs always read with infinite plush depth and zero hollow gaps.
 */
function createInnerEvergreenCore(
  theme: ThemePalette,
  maxAnisotropy: number,
  disposables: Array<{ dispose: () => void }>
) {
  const radSegs = 28;
  const hSegs = 24;
  const geo = new THREE.CylinderGeometry(0.06, 1.0, 5.75, radSegs, hSegs, false);
  geo.translate(0, 1.05 + 5.75 * 0.5, 0);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const origR = Math.hypot(x, z);
    if (origR > 0.001) {
      const t = THREE.MathUtils.clamp((y - 1.05) / 5.75, 0, 1);
      const ang = Math.atan2(z, x);
      const targetR = getTreeRadiusAtHeight(t, ang) * 0.58;
      const scale = targetR / origR;
      pos.setX(i, x * scale);
      pos.setZ(i, z * scale);
    }
  }
  geo.computeVertexNormals();

  const tex = createPineNeedleTexture(maxAnisotropy);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 5);
  const mat = new THREE.MeshStandardMaterial({
    color: theme.foliageDark,
    map: tex,
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.25,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  disposables.push(geo, tex, mat);
  return { mesh, mat };
}

/**
 * Builds a sculpted European antique glass teardrop finial via LatheGeometry.
 */
function createFinialGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, -0.24),
    new THREE.Vector2(0.018, -0.17),
    new THREE.Vector2(0.068, -0.07),
    new THREE.Vector2(0.088, 0.01),
    new THREE.Vector2(0.062, 0.09),
    new THREE.Vector2(0.026, 0.14),
    new THREE.Vector2(0.032, 0.17),
    new THREE.Vector2(0.018, 0.19),
    new THREE.Vector2(0.001, 0.2),
  ];
  const geo = new THREE.LatheGeometry(pts, 18);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a fluted brass bauble crown cap via LatheGeometry.
 */
function createOrnamentCapGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.044, 0.0),
    new THREE.Vector2(0.048, 0.022),
    new THREE.Vector2(0.036, 0.052),
    new THREE.Vector2(0.024, 0.064),
    new THREE.Vector2(0.014, 0.085),
    new THREE.Vector2(0.001, 0.09),
  ];
  const geo = new THREE.LatheGeometry(pts, 12);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds the hero 6-part sculpted Bethlehem Crown Star Topper.
 */
function createCrownStarTopper(
  theme: ThemePalette,
  disposables: Array<{ dispose: () => void }>
) {
  const group = new THREE.Group();
  group.position.set(0, 7.32, 0);

  // 1. Primary beveled 8-point faceted star (ExtrudeGeometry)
  const starShape = new THREE.Shape();
  const outerR = 0.56;
  const midR = 0.34;
  const innerR = 0.13;
  for (let i = 0; i < 16; i++) {
    const angle = (i * Math.PI) / 8 - Math.PI / 2;
    let r = innerR;
    if (i % 4 === 0) r = outerR;
    else if (i % 2 === 0) r = midR;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;
    if (i === 0) starShape.moveTo(x, y);
    else starShape.lineTo(x, y);
  }
  starShape.closePath();

  const starGeo = new THREE.ExtrudeGeometry(starShape, {
    depth: 0.07,
    bevelEnabled: true,
    bevelThickness: 0.045,
    bevelSize: 0.024,
    bevelSegments: 3,
  });
  starGeo.center();

  const starMat = new THREE.MeshPhysicalMaterial({
    color: theme.starColor,
    emissive: theme.starEmissive,
    emissiveIntensity: 0.96,
    metalness: 0.88,
    roughness: 0.14,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.5,
  });
  const mainStar = new THREE.Mesh(starGeo, starMat);
  group.add(mainStar);

  // 2. Orthogonal cross-star for 3D silhouette richness from every camera angle
  const crossStar = new THREE.Mesh(starGeo, starMat);
  crossStar.rotation.y = Math.PI * 0.5;
  crossStar.scale.set(0.86, 0.86, 0.86);
  group.add(crossStar);

  // 3. Filigree brushed-gold outer halo ring
  const haloGeo = new THREE.TorusGeometry(0.45, 0.015, 14, 64);
  const haloMat = new THREE.MeshPhysicalMaterial({
    color: theme.ornamentPrimary,
    emissive: theme.starEmissive,
    emissiveIntensity: 0.44,
    metalness: 0.94,
    roughness: 0.16,
  });
  const haloMesh = new THREE.Mesh(haloGeo, haloMat);
  group.add(haloMesh);

  // 4. Inner crystalline glow core (warm golden jewel with soft non-glaring radiance)
  const coreGeo = new THREE.OctahedronGeometry(0.15, 1);
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0xfff8e6,
    emissive: theme.starEmissive,
    emissiveIntensity: 1.55,
    roughness: 0.08,
    metalness: 0.08,
    toneMapped: true,
  });
  const coreMesh = new THREE.Mesh(coreGeo, coreMat);
  group.add(coreMesh);

  // 5. Procedural radial starlight aura & subtle 4-ray diffraction sprite
  const auraCanvas = document.createElement('canvas');
  auraCanvas.width = 256;
  auraCanvas.height = 256;
  const aCtx = auraCanvas.getContext('2d')!;
  const cx = 128;
  const cy = 128;
  const radGrad = aCtx.createRadialGradient(cx, cy, 4, cx, cy, 126);
  radGrad.addColorStop(0, 'rgba(255, 248, 226, 0.85)');
  radGrad.addColorStop(0.24, 'rgba(255, 224, 150, 0.48)');
  radGrad.addColorStop(0.56, 'rgba(255, 195, 100, 0.13)');
  radGrad.addColorStop(1, 'rgba(255, 190, 90, 0)');
  aCtx.fillStyle = radGrad;
  aCtx.fillRect(0, 0, 256, 256);

  // Subtle vertical & horizontal starlight flare rays
  const drawRay = (rot: number, len: number, width: number, alpha: number) => {
    aCtx.save();
    aCtx.translate(cx, cy);
    aCtx.rotate(rot);
    const rg = aCtx.createLinearGradient(-len, 0, len, 0);
    rg.addColorStop(0, 'rgba(255, 240, 200, 0)');
    rg.addColorStop(0.5, `rgba(255, 244, 214, ${alpha})`);
    rg.addColorStop(1, 'rgba(255, 240, 200, 0)');
    aCtx.fillStyle = rg;
    aCtx.fillRect(-len, -width * 0.5, len * 2, width);
    aCtx.restore();
  };
  drawRay(0, 114, 5, 0.38);
  drawRay(Math.PI * 0.5, 114, 5, 0.38);
  drawRay(Math.PI * 0.25, 78, 3.5, 0.2);
  drawRay(-Math.PI * 0.25, 78, 3.5, 0.2);

  const auraTex = new THREE.CanvasTexture(auraCanvas);
  auraTex.colorSpace = THREE.SRGBColorSpace;
  const auraMat = new THREE.SpriteMaterial({
    map: auraTex,
    color: theme.starColor,
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const auraSprite = new THREE.Sprite(auraMat);
  auraSprite.scale.set(1.62, 1.62, 1);
  group.add(auraSprite);

  // 6. Sculpted brass finial base cone mounting star to tree peak
  const mountPts = [
    new THREE.Vector2(0.11, -0.58),
    new THREE.Vector2(0.085, -0.44),
    new THREE.Vector2(0.045, -0.32),
    new THREE.Vector2(0.062, -0.24),
    new THREE.Vector2(0.032, -0.18),
    new THREE.Vector2(0.001, -0.15),
  ];
  const mountGeo = new THREE.LatheGeometry(mountPts, 24);
  const mountMat = new THREE.MeshStandardMaterial({
    color: theme.ornamentPrimary,
    metalness: 0.9,
    roughness: 0.26,
  });
  const mountMesh = new THREE.Mesh(mountGeo, mountMat);
  group.add(mountMesh);

  // 7. Gentle warm star point light illuminating the upper crown
  const starLight = new THREE.PointLight(theme.starEmissive, 1.85, 9.5, 1.8);
  starLight.position.set(0, 0.05, 0);
  group.add(starLight);

  disposables.push(
    starGeo,
    starMat,
    haloGeo,
    haloMat,
    coreGeo,
    coreMat,
    auraTex,
    auraMat,
    mountGeo,
    mountMat
  );

  return {
    group,
    starLight,
    starMat,
    haloMat,
    coreMat,
    auraMat,
    auraSprite,
    mountMat,
    haloMesh,
  };
}

/**
 * Builds the composite 5-part grounded tree stand, velvet skirt, and textured bark trunk.
 */
function createTreeBaseAndTrunk(
  theme: ThemePalette,
  maxAnisotropy: number,
  disposables: Array<{ dispose: () => void }>
) {
  const group = new THREE.Group();

  // 1. Pleated plush circular velvet tree skirt grounded flush at y = 0.025
  const skirtPts: THREE.Vector2[] = [];
  for (let i = 0; i <= 20; i++) {
    const u = i / 20;
    const r = 0.36 + u * 2.15;
    const y = 0.12 * Math.pow(1 - u, 1.8) + 0.02 + Math.sin(u * Math.PI * 5) * 0.012 * u;
    skirtPts.push(new THREE.Vector2(r, y));
  }
  const skirtGeo = new THREE.LatheGeometry(skirtPts, 64);
  // Add subtle radial pleat undulations to skirt vertices
  const posAttr = skirtGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    const rad = Math.hypot(x, z);
    const ang = Math.atan2(z, x);
    const pleat = Math.sin(ang * 18) * 0.014 * Math.min(1, rad / 2.2);
    posAttr.setY(i, Math.max(0.018, y + pleat));
  }
  skirtGeo.computeVertexNormals();

  const skirtMat = new THREE.MeshPhysicalMaterial({
    color: theme.skirtColor,
    roughness: 0.88,
    metalness: 0.04,
    sheen: 0.85,
    sheenRoughness: 0.55,
    sheenColor: new THREE.Color(theme.ornamentPrimary).multiplyScalar(0.55),
  });
  const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat);
  skirtMesh.receiveShadow = true;
  group.add(skirtMesh);

  // 2. Gold embroidered outer trim ring on velvet skirt
  const trimGeo = new THREE.TorusGeometry(2.49, 0.022, 12, 72);
  trimGeo.rotateX(Math.PI * 0.5);
  trimGeo.translate(0, 0.028, 0);
  const brassMat = new THREE.MeshStandardMaterial({
    color: theme.ornamentPrimary,
    metalness: 0.9,
    roughness: 0.24,
  });
  const trimMesh = new THREE.Mesh(trimGeo, brassMat);
  group.add(trimMesh);

  // 3. Fluted brushed-brass architectural tree pot / pedestal plinth
  const potPts = [
    new THREE.Vector2(0.001, 0.03),
    new THREE.Vector2(0.58, 0.03),
    new THREE.Vector2(0.62, 0.12),
    new THREE.Vector2(0.54, 0.18),
    new THREE.Vector2(0.46, 0.24),
    new THREE.Vector2(0.52, 0.56),
    new THREE.Vector2(0.58, 0.64),
    new THREE.Vector2(0.55, 0.68),
    new THREE.Vector2(0.44, 0.66),
    new THREE.Vector2(0.38, 0.54),
    new THREE.Vector2(0.001, 0.54),
  ];
  const potGeo = new THREE.LatheGeometry(potPts, 36);
  const potMat = new THREE.MeshPhysicalMaterial({
    color: 0x161b26,
    metalness: 0.65,
    roughness: 0.36,
    clearcoat: 0.4,
  });
  const potMesh = new THREE.Mesh(potGeo, potMat);
  potMesh.castShadow = true;
  potMesh.receiveShadow = true;
  group.add(potMesh);

  // 4. Brass collar band around pedestal lip
  const collarGeo = new THREE.TorusGeometry(0.565, 0.026, 14, 48);
  collarGeo.rotateX(Math.PI * 0.5);
  collarGeo.translate(0, 0.64, 0);
  const collarMesh = new THREE.Mesh(collarGeo, brassMat);
  group.add(collarMesh);

  // 5. Realistic furrowed conifer trunk
  const { map: barkMap, bumpMap: barkBump } = createBarkTextures(maxAnisotropy);
  const trunkGeo = new THREE.CylinderGeometry(0.075, 0.24, 5.2, 18, 6);
  trunkGeo.translate(0, 2.95, 0);
  const trunkMat = new THREE.MeshStandardMaterial({
    map: barkMap,
    bumpMap: barkBump,
    bumpScale: 0.04,
    roughness: 0.92,
    metalness: 0.02,
  });
  const trunkMesh = new THREE.Mesh(trunkGeo, trunkMat);
  trunkMesh.castShadow = true;
  trunkMesh.receiveShadow = true;
  group.add(trunkMesh);

  disposables.push(
    skirtGeo,
    skirtMat,
    trimGeo,
    brassMat,
    potGeo,
    potMat,
    collarGeo,
    barkMap,
    barkBump,
    trunkGeo,
    trunkMat
  );

  return { group, skirtMat, brassMat };
}

/**
 * Builds 6 composite wrapped luxury gift boxes (each a multi-part THREE.Group grounded at y = 0).
 */
function createGiftBoxes(
  theme: ThemePalette,
  disposables: Array<{ dispose: () => void }>
) {
  const giftsGroup = new THREE.Group();
  const giftSpecs = [
    { x: 1.52, z: 1.12, w: 0.68, h: 0.52, d: 0.64, rot: 0.42 },
    { x: -1.48, z: 1.24, w: 0.56, h: 0.66, d: 0.54, rot: -0.58 },
    { x: 0.52, z: 1.78, w: 0.78, h: 0.36, d: 0.52, rot: 0.18 },
    { x: -1.78, z: -0.68, w: 0.64, h: 0.48, d: 0.62, rot: 1.12 },
    { x: 1.72, z: -0.92, w: 0.54, h: 0.62, d: 0.54, rot: -0.95 },
    { x: -0.46, z: -1.72, w: 0.72, h: 0.44, d: 0.56, rot: 2.65 },
  ];

  const boxMaterials: THREE.MeshStandardMaterial[] = [];
  const lidMaterials: THREE.MeshStandardMaterial[] = [];
  const ribbonMaterials: THREE.MeshPhysicalMaterial[] = [];

  // Shared bow loop geometry
  const bowLoopGeo = new THREE.TorusGeometry(0.085, 0.022, 10, 22);
  const knotGeo = new THREE.SphereGeometry(0.036, 12, 10);
  disposables.push(bowLoopGeo, knotGeo);

  giftSpecs.forEach((spec, idx) => {
    const pal = theme.giftPalettes[idx % theme.giftPalettes.length];
    const gift = new THREE.Group();
    gift.position.set(spec.x, 0.032, spec.z);
    gift.rotation.y = spec.rot;

    const bodyMat = new THREE.MeshStandardMaterial({
      color: pal.box,
      roughness: 0.72,
      metalness: 0.08,
    });
    const lidMat = new THREE.MeshStandardMaterial({
      color: pal.lid,
      roughness: 0.58,
      metalness: 0.14,
    });
    const ribMat = new THREE.MeshPhysicalMaterial({
      color: pal.ribbon,
      roughness: 0.24,
      metalness: 0.72,
      clearcoat: 0.5,
    });
    boxMaterials.push(bodyMat);
    lidMaterials.push(lidMat);
    ribbonMaterials.push(ribMat);
    disposables.push(bodyMat, lidMat, ribMat);

    // 1. Box body grounded at y = 0 in local space
    const bodyH = spec.h * 0.84;
    const bodyGeo = new THREE.BoxGeometry(spec.w, bodyH, spec.d);
    const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
    bodyMesh.position.y = bodyH * 0.5;
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    gift.add(bodyMesh);

    // 2. Overhanging box lid
    const lidH = spec.h * 0.22;
    const lidGeo = new THREE.BoxGeometry(spec.w + 0.04, lidH, spec.d + 0.04);
    const lidMesh = new THREE.Mesh(lidGeo, lidMat);
    lidMesh.position.y = bodyH + lidH * 0.35;
    lidMesh.castShadow = true;
    lidMesh.receiveShadow = true;
    gift.add(lidMesh);

    const topY = bodyH + lidH * 0.85;

    // 3. Crossed satin ribbon straps
    const ribW = Math.min(spec.w, spec.d) * 0.17;
    const strap1Geo = new THREE.BoxGeometry(ribW, spec.h + 0.015, spec.d + 0.052);
    const strap1 = new THREE.Mesh(strap1Geo, ribMat);
    strap1.position.y = spec.h * 0.5;
    gift.add(strap1);

    const strap2Geo = new THREE.BoxGeometry(spec.w + 0.052, spec.h + 0.015, ribW);
    const strap2 = new THREE.Mesh(strap2Geo, ribMat);
    strap2.position.y = spec.h * 0.5;
    gift.add(strap2);

    // 4. Sculpted 4-loop satin bow + center knot
    const bowGroup = new THREE.Group();
    bowGroup.position.y = topY + 0.03;
    for (let b = 0; b < 4; b++) {
      const loop = new THREE.Mesh(bowLoopGeo, ribMat);
      const ang = (b * Math.PI) / 2 + Math.PI / 4;
      loop.rotation.y = ang;
      loop.rotation.x = 0.55;
      loop.position.set(Math.cos(ang) * 0.045, 0.03, Math.sin(ang) * 0.045);
      bowGroup.add(loop);
    }
    const knot = new THREE.Mesh(knotGeo, ribMat);
    knot.position.y = 0.02;
    bowGroup.add(knot);
    gift.add(bowGroup);

    disposables.push(bodyGeo, lidGeo, strap1Geo, strap2Geo);
    giftsGroup.add(gift);
  });

  return { giftsGroup, boxMaterials, lidMaterials, ribbonMaterials };
}

/**
 * Builds twin sweeping silk-gold helical garlands using TubeGeometry.
 */
function createRibbonGarlands(
  theme: ThemePalette,
  maxAnisotropy: number,
  disposables: Array<{ dispose: () => void }>
) {
  const ribbonGroup = new THREE.Group();
  const ribbonTex = createSilkRibbonTexture(maxAnisotropy);
  const ribbonMat = new THREE.MeshPhysicalMaterial({
    color: theme.ribbonColor,
    map: ribbonTex,
    metalness: 0.78,
    roughness: 0.28,
    clearcoat: 0.45,
    envMapIntensity: 1.35,
  });

  for (let strand = 0; strand < 2; strand++) {
    const pts: THREE.Vector3[] = [];
    const steps = 130;
    const phaseOffset = strand * Math.PI;
    const turns = 4.6;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const y = 1.18 + t * 5.65;
      const angle = t * Math.PI * 2 * turns + phaseOffset;
      const baseR = getTreeRadiusAtHeight(t, angle) + 0.08;
      // Gentle catenary drape droop between branches
      const droop = Math.sin(angle * 3.5) * 0.075 * (1 - t * 0.5);
      pts.push(new THREE.Vector3(Math.cos(angle) * baseR, y + droop, Math.sin(angle) * baseR));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const tubeGeo = new THREE.TubeGeometry(curve, 180, 0.044, 10, false);
    // Slightly flatten ribbon cross-section for woven silk tape feel
    const mesh = new THREE.Mesh(tubeGeo, ribbonMat);
    mesh.castShadow = false;
    ribbonGroup.add(mesh);
    disposables.push(tubeGeo);
  }

  disposables.push(ribbonTex, ribbonMat);
  return { ribbonGroup, ribbonMat };
}

/**
 * Builds custom GLSL GPU particle magic gold dust vortex + snowfall system.
 */
function createParticleAtmosphere(
  theme: ThemePalette,
  disposables: Array<{ dispose: () => void }>
) {
  const rng = createRng(90210);

  // --- 1. Magic Gold Dust Vortex (1,200 delicate whisper-fine stardust particles) ---
  const dustCount = 1200;
  const dustGeo = new THREE.BufferGeometry();
  const treePositions = new Float32Array(dustCount * 3);
  const nebulaPositions = new Float32Array(dustCount * 3);
  const sizes = new Float32Array(dustCount);
  const phases = new Float32Array(dustCount);
  const colorMix = new Float32Array(dustCount);

  for (let i = 0; i < dustCount; i++) {
    const i3 = i * 3;
    const t = Math.pow(rng(), 0.78);
    const y = 0.65 + t * 6.95;
    const spiralAngle = t * Math.PI * 12 + (rng() - 0.5) * 1.4;
    const baseR = getTreeRadiusAtHeight(t, spiralAngle);
    const radialOffset = 0.14 + rng() * 1.05;
    const r = baseR + radialOffset;

    treePositions[i3] = Math.cos(spiralAngle) * r;
    treePositions[i3 + 1] = y;
    treePositions[i3 + 2] = Math.sin(spiralAngle) * r;

    // Swirling cosmic galaxy disc in nebula state
    const galAngle = rng() * Math.PI * 2;
    const galArm = Math.floor(rng() * 3) * ((Math.PI * 2) / 3);
    const galR = 2.4 + Math.pow(rng(), 0.72) * 8.2;
    const twistedAngle = galAngle + galArm + galR * 0.28;
    const galY = 3.6 + (rng() - 0.5) * (4.6 - galR * 0.22);

    nebulaPositions[i3] = Math.cos(twistedAngle) * galR;
    nebulaPositions[i3 + 1] = galY;
    nebulaPositions[i3 + 2] = Math.sin(twistedAngle) * galR;

    sizes[i] = 2.6 + rng() * 5.2;
    phases[i] = rng() * Math.PI * 2;
    colorMix[i] = rng();
  }

  dustGeo.setAttribute('position', new THREE.BufferAttribute(treePositions, 3));
  dustGeo.setAttribute('aNebulaPos', new THREE.BufferAttribute(nebulaPositions, 3));
  dustGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  dustGeo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  dustGeo.setAttribute('aColorMix', new THREE.BufferAttribute(colorMix, 1));

  const dustMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uMorph: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio, 1.5) },
      uColorA: { value: new THREE.Color(theme.dustPrimary) },
      uColorB: { value: new THREE.Color(theme.dustSecondary) },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uMorph;
      uniform float uPixelRatio;
      attribute vec3 aNebulaPos;
      attribute float aSize;
      attribute float aPhase;
      attribute float aColorMix;
      varying float vTwinkle;
      varying float vColorMix;
      varying float vMorph;

      void main() {
        vec3 basePos = mix(position, aNebulaPos, uMorph);

        // Gentle orbital swirl & upward buoyancy
        float swirl = uTime * (0.16 + 0.12 * uMorph) + aPhase * 0.25;
        float drift = sin(uTime * 0.9 + aPhase) * (0.08 + 0.24 * uMorph);
        basePos.y += drift;
        float ca = cos(swirl * 0.25);
        float sa = sin(swirl * 0.25);
        vec2 rotatedXZ = mat2(ca, -sa, sa, ca) * basePos.xz;
        basePos.xz = mix(basePos.xz, rotatedXZ, 0.35 + 0.65 * uMorph);

        vec4 mvPos = modelViewMatrix * vec4(basePos, 1.0);
        gl_Position = projectionMatrix * mvPos;

        float twinkle = 0.45 + 0.55 * sin(uTime * 2.2 + aPhase * 3.1);
        vTwinkle = twinkle;
        vColorMix = aColorMix;
        vMorph = uMorph;

        float pointSize = aSize * (0.85 + 0.28 * twinkle) * (1.0 + 0.24 * uMorph) * uPixelRatio;
        gl_PointSize = clamp(pointSize * (10.8 / max(1.0, -mvPos.z)), 1.3, 13.5);
      }
    `,
    fragmentShader: `
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      varying float vTwinkle;
      varying float vColorMix;
      varying float vMorph;

      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float d = length(uv);
        if (d > 0.5) discard;

        // Delicate pinpoint sparkle in tree mode; luminous velvet glow (non-glaring) in nebula mode
        float core = exp(-d * d * mix(34.0, 22.0, vMorph));
        float halo = smoothstep(0.5, 0.0, d) * mix(0.24, 0.36, vMorph);
        float crossFlare = max(
          exp(-abs(uv.x) * 40.0) * exp(-abs(uv.y) * 10.5),
          exp(-abs(uv.y) * 40.0) * exp(-abs(uv.x) * 10.5)
        ) * mix(0.22, 0.28, vMorph);

        float intensity = clamp((core * 0.85 + halo + crossFlare) * (0.45 + 0.55 * vTwinkle), 0.0, 1.0);
        vec3 rawCol = mix(uColorA, uColorB, vColorMix) * mix(0.82 + 0.28 * core, 0.96 + 0.24 * core, vMorph);
        // Soft shoulder roll-off keeps exploded stardust rich & warm without blinding white hotspots
        vec3 col = rawCol / (1.0 + rawCol * 0.32);
        float baseOpacity = mix(0.36, 0.56, vMorph);
        gl_FragColor = vec4(col, intensity * baseOpacity);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const dustPoints = new THREE.Points(dustGeo, dustMat);
  dustPoints.frustumCulled = false;

  // --- 2. Gentle Drifting Midnight Snowfall (540 delicate flakes) ---
  const snowCount = 540;
  const snowGeo = new THREE.BufferGeometry();
  const snowPositions = new Float32Array(snowCount * 3);
  const snowSeeds = new Float32Array(snowCount * 3);

  for (let i = 0; i < snowCount; i++) {
    const i3 = i * 3;
    const rad = 1.6 + Math.sqrt(rng()) * 17.5;
    const ang = rng() * Math.PI * 2;
    snowPositions[i3] = Math.cos(ang) * rad;
    snowPositions[i3 + 1] = rng() * 14.0;
    snowPositions[i3 + 2] = Math.sin(ang) * rad;

    snowSeeds[i3] = 0.35 + rng() * 0.72; // fall speed
    snowSeeds[i3 + 1] = rng() * Math.PI * 2; // sway phase
    snowSeeds[i3 + 2] = 2.6 + rng() * 4.4; // refined smaller flake size
  }

  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPositions, 3));
  snowGeo.setAttribute('aSeed', new THREE.BufferAttribute(snowSeeds, 3));

  const snowMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio, 1.5) },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uPixelRatio;
      attribute vec3 aSeed;
      varying float vAlpha;

      void main() {
        vec3 p = position;
        float speed = aSeed.x;
        float phase = aSeed.y;
        p.y = mod(p.y - uTime * speed * 0.62, 14.0);
        p.x += sin(uTime * 0.55 + phase) * 0.45;
        p.z += cos(uTime * 0.48 + phase * 1.3) * 0.45;

        vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPos;

        float fadeTop = smoothstep(14.0, 11.8, p.y);
        float fadeBot = smoothstep(0.0, 1.2, p.y);
        vAlpha = fadeTop * fadeBot * 0.28;

        gl_PointSize = clamp(aSeed.z * uPixelRatio * (10.0 / max(1.0, -mvPos.z)), 1.2, 8.0);
      }
    `,
    fragmentShader: `
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        float soft = smoothstep(0.5, 0.08, d);
        gl_FragColor = vec4(0.88, 0.94, 1.0, soft * vAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const snowPoints = new THREE.Points(snowGeo, snowMat);
  snowPoints.frustumCulled = false;

  disposables.push(dustGeo, dustMat, snowGeo, snowMat);
  return { dustPoints, dustMat, snowPoints, snowMat };
}

/**
 * Builds 3,560 soft, dreamy GPU bokeh particles matched 1-to-1 with the pine boughs
 * and frost tufts so exploded tree leaves dissolve seamlessly into silky luminous particles.
 */
function createLeafDissolveParticles(
  boughPoses: MorphPose[],
  frostPoses: MorphPose[],
  theme: ThemePalette,
  disposables: Array<{ dispose: () => void }>
) {
  const rng = createRng(771225);
  const totalCount = boughPoses.length * 2 + frostPoses.length;

  const geo = new THREE.BufferGeometry();
  const treePositions = new Float32Array(totalCount * 3);
  const nebulaPositions = new Float32Array(totalCount * 3);
  const sizes = new Float32Array(totalCount);
  const phases = new Float32Array(totalCount);
  const orbitSpeeds = new Float32Array(totalCount);
  const colorMix = new Float32Array(totalCount); // 0..0.65 foliage emerald/jade, 0.65..1.0 warm gold, >1.0 frost pearl

  let ptr = 0;

  // 2 soft particles per sculpted pine bough (main velvety bokeh orb + companion micro-wisp)
  for (let i = 0; i < boughPoses.length; i++) {
    const p = boughPoses[i];

    // Particle A: main soft bokeh orb matching exact bough trajectory
    {
      const i3 = ptr * 3;
      treePositions[i3] = p.treePos.x;
      treePositions[i3 + 1] = p.treePos.y;
      treePositions[i3 + 2] = p.treePos.z;

      nebulaPositions[i3] = p.nebulaPos.x;
      nebulaPositions[i3 + 1] = p.nebulaPos.y;
      nebulaPositions[i3 + 2] = p.nebulaPos.z;

      sizes[ptr] = 6.2 + rng() * 7.8;
      phases[ptr] = p.phase;
      orbitSpeeds[ptr] = p.orbitSpeed;
      colorMix[ptr] = rng() * 0.78;
      ptr++;
    }

    // Particle B: companion drifting wisp dispersing gently around the bough's path
    {
      const i3 = ptr * 3;
      treePositions[i3] = p.treePos.x + (rng() - 0.5) * 0.22;
      treePositions[i3 + 1] = p.treePos.y + (rng() - 0.5) * 0.18;
      treePositions[i3 + 2] = p.treePos.z + (rng() - 0.5) * 0.22;

      nebulaPositions[i3] = p.nebulaPos.x + (rng() - 0.5) * 0.85;
      nebulaPositions[i3 + 1] = p.nebulaPos.y + (rng() - 0.5) * 0.65;
      nebulaPositions[i3 + 2] = p.nebulaPos.z + (rng() - 0.5) * 0.85;

      sizes[ptr] = 3.4 + rng() * 5.4;
      phases[ptr] = p.phase + rng() * 2.4;
      orbitSpeeds[ptr] = p.orbitSpeed * (0.85 + rng() * 0.3);
      colorMix[ptr] = 0.35 + rng() * 0.65;
      ptr++;
    }
  }

  // 1 soft pearl-frost bokeh particle per frost tuft
  for (let i = 0; i < frostPoses.length; i++) {
    const f = frostPoses[i];
    const i3 = ptr * 3;
    treePositions[i3] = f.treePos.x;
    treePositions[i3 + 1] = f.treePos.y;
    treePositions[i3 + 2] = f.treePos.z;

    nebulaPositions[i3] = f.nebulaPos.x;
    nebulaPositions[i3 + 1] = f.nebulaPos.y;
    nebulaPositions[i3 + 2] = f.nebulaPos.z;

    sizes[ptr] = 5.2 + rng() * 6.8;
    phases[ptr] = f.phase;
    orbitSpeeds[ptr] = f.orbitSpeed;
    colorMix[ptr] = 1.15; // frost pearl signal
    ptr++;
  }

  geo.setAttribute('position', new THREE.BufferAttribute(treePositions, 3));
  geo.setAttribute('aNebulaPos', new THREE.BufferAttribute(nebulaPositions, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geo.setAttribute('aOrbitSpeed', new THREE.BufferAttribute(orbitSpeeds, 1));
  geo.setAttribute('aColorMix', new THREE.BufferAttribute(colorMix, 1));

  // Lift foliage colors into luminous dreamy emerald/jade/ice-mist tones for nebula particles
  const leafColorA = new THREE.Color(theme.foliageTip).lerp(new THREE.Color(0x8be8c2), 0.38);
  const leafColorB = new THREE.Color(theme.dustPrimary);
  const frostColor = new THREE.Color(theme.frostTint);

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uMorph: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio, 1.5) },
      uLeafColor: { value: leafColorA },
      uGoldColor: { value: leafColorB },
      uFrostColor: { value: frostColor },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uMorph;
      uniform float uPixelRatio;
      attribute vec3 aNebulaPos;
      attribute float aSize;
      attribute float aPhase;
      attribute float aOrbitSpeed;
      attribute float aColorMix;

      varying float vReveal;
      varying float vTwinkle;
      varying float vColorMix;
      varying float vSoftness;

      void main() {
        float smoothMorph = uMorph * uMorph * (3.0 - 2.0 * uMorph);
        vec3 p = mix(position, aNebulaPos, smoothMorph);

        // Exact same swirling galaxy orbit & buoyancy as the dissolving 3D boughs
        float orbAngle = uTime * aOrbitSpeed * smoothMorph;
        float ca = cos(orbAngle);
        float sa = sin(orbAngle);
        p.xz = mat2(ca, -sa, sa, ca) * p.xz;
        p.y += sin(uTime * 0.85 + aPhase) * 0.18 * smoothMorph;

        // Subtle organic breath drift in nebula space
        p.x += cos(uTime * 0.55 + aPhase * 1.7) * 0.14 * smoothMorph;
        p.z += sin(uTime * 0.52 + aPhase * 1.3) * 0.14 * smoothMorph;

        vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPos;

        float reveal = smoothstep(0.14, 0.56, smoothMorph);
        vReveal = reveal;
        vTwinkle = 0.58 + 0.42 * sin(uTime * 1.65 + aPhase * 2.7);
        vColorMix = aColorMix;
        vSoftness = clamp((aSize - 3.4) / 10.6, 0.0, 1.0);

        float breath = 0.88 + 0.18 * vTwinkle;
        float sizeGrow = (0.42 + 0.58 * reveal) * breath;
        gl_PointSize = clamp(aSize * sizeGrow * uPixelRatio * (10.4 / max(1.2, -mvPos.z)), 1.5, 17.5);
      }
    `,
    fragmentShader: `
      uniform vec3 uLeafColor;
      uniform vec3 uGoldColor;
      uniform vec3 uFrostColor;

      varying float vReveal;
      varying float vTwinkle;
      varying float vColorMix;
      varying float vSoftness;

      void main() {
        if (vReveal <= 0.002) discard;

        vec2 uv = gl_PointCoord - 0.5;
        float d = length(uv);
        if (d > 0.5) discard;

        // Silky, ultra-soft dreamy bokeh orb (zero sharp edges, zero harsh glare)
        float outerMist = pow(smoothstep(0.5, 0.0, d), 2.1);
        float softBokeh = smoothstep(0.46, 0.05, d) * 0.34;
        float pearlCore = exp(-d * d * mix(18.0, 10.5, vSoftness)) * mix(0.62, 0.38, vSoftness);

        vec3 baseCol;
        if (vColorMix > 1.02) {
          baseCol = mix(uFrostColor, uGoldColor, 0.22);
        } else {
          baseCol = mix(uLeafColor, uGoldColor, clamp(vColorMix, 0.0, 1.0));
        }

        // Gentle luminous highlight at center with soft shoulder roll-off (never blinding)
        vec3 rawCol = baseCol * (0.78 + 0.34 * pearlCore);
        vec3 col = rawCol / (1.0 + rawCol * 0.46);

        // Larger bokeh orbs are airier & more translucent for rich atmospheric depth
        float shapeAlpha = clamp(outerMist * 0.62 + softBokeh + pearlCore * 0.48, 0.0, 1.0);
        float opacity = mix(0.48, 0.28, vSoftness) * vReveal * (0.68 + 0.32 * vTwinkle);
        gl_FragColor = vec4(col, shapeAlpha * opacity);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  // Keep visible during initial renderer.compile() pre-warm; first update() hides it when morph <= 0.12
  points.visible = true;

  disposables.push(geo, mat);
  return { leafPoints: points, leafMat: mat };
}

/**
 * Generates a natural swirling galaxy pose for nebula explosion state.
 */
function makeNebulaPose(
  rng: () => number,
  radiusMin: number,
  radiusMax: number,
  ySpread: number,
  baseScale: THREE.Vector3
): { pos: THREE.Vector3; quat: THREE.Quaternion; scale: THREE.Vector3; orbitRadius: number; orbitSpeed: number } {
  const arm = Math.floor(rng() * 3) * ((Math.PI * 2) / 3);
  const r = radiusMin + Math.pow(rng(), 0.75) * (radiusMax - radiusMin);
  const angle = arm + r * 0.38 + (rng() - 0.5) * 1.35;
  const y = 3.55 + (rng() - 0.5) * ySpread * (1.0 - (r / radiusMax) * 0.45);
  const pos = new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r);
  const quat = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(rng() * Math.PI * 2, rng() * Math.PI * 2, rng() * Math.PI * 2)
  );
  const scale = baseScale.clone().multiplyScalar(0.75 + rng() * 0.35);
  return {
    pos,
    quat,
    scale,
    orbitRadius: r,
    orbitSpeed: (0.12 + rng() * 0.16) * (rng() > 0.5 ? 1 : -1),
  };
}

/**
 * Main factory building the complete sculpted Christmas Tree & snowy terrace sanctuary.
 */
export function buildChristmasTreeRig(
  initialTheme: ThemePalette,
  maxAnisotropy: number
): ChristmasTreeRig {
  const disposables: Array<{ dispose: () => void }> = [];
  const rng = createRng(20251225);

  const rootGroup = new THREE.Group();
  const treeAssembly = new THREE.Group();
  rootGroup.add(treeAssembly);

  // =========================================================================
  // 1. ARCHITECTURAL SNOW-DUSTED TERRACE & CONTACT SHADOW (GROUNDED AT Y = 0)
  // =========================================================================
  const { map: floorMap, roughnessMap: floorRough } = createSnowTerraceTextures(maxAnisotropy);
  const floorGeo = new THREE.CircleGeometry(36, 72);
  floorGeo.rotateX(-Math.PI * 0.5);
  const floorMat = new THREE.MeshStandardMaterial({
    map: floorMap,
    roughnessMap: floorRough,
    roughness: 0.72,
    metalness: 0.18,
    envMapIntensity: 0.65,
  });
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.receiveShadow = true;
  rootGroup.add(floorMesh);

  // Recessed brushed-brass compass accent ring on terrace (offset +0.012 to prevent Z-fighting)
  const terraceRingGeo = new THREE.RingGeometry(3.25, 3.31, 96);
  terraceRingGeo.rotateX(-Math.PI * 0.5);
  const terraceRingMat = new THREE.MeshStandardMaterial({
    color: initialTheme.ornamentPrimary,
    metalness: 0.85,
    roughness: 0.32,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const terraceRing = new THREE.Mesh(terraceRingGeo, terraceRingMat);
  terraceRing.position.y = 0.012;
  rootGroup.add(terraceRing);

  // Soft radial contact shadow directly beneath tree base & gifts
  const contactTex = createContactShadowTexture();
  const contactGeo = new THREE.PlaneGeometry(7.8, 7.8);
  contactGeo.rotateX(-Math.PI * 0.5);
  const contactMat = new THREE.MeshBasicMaterial({
    map: contactTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.72,
  });
  const contactShadow = new THREE.Mesh(contactGeo, contactMat);
  contactShadow.position.y = 0.016;
  rootGroup.add(contactShadow);

  disposables.push(
    floorMap,
    floorRough,
    floorGeo,
    floorMat,
    terraceRingGeo,
    terraceRingMat,
    contactTex,
    contactGeo,
    contactMat
  );

  // =========================================================================
  // 2. COMPOSITE BASE, VELVET SKIRT, BARK TRUNK & WRAPPED LUXURY GIFTS
  // =========================================================================
  const { group: baseGroup, skirtMat, brassMat: baseBrassMat } = createTreeBaseAndTrunk(
    initialTheme,
    maxAnisotropy,
    disposables
  );
  treeAssembly.add(baseGroup);

  const { giftsGroup, boxMaterials, lidMaterials, ribbonMaterials } = createGiftBoxes(
    initialTheme,
    disposables
  );
  treeAssembly.add(giftsGroup);

  // =========================================================================
  // 3. CINEMA-GRADE BOTANICAL NORDMANN FIR BOUGHS (1,650 GPU-morphed sprays)
  //    + SHADOWED INNER EVERGREEN CORE + REAL-TIME SSS / FROST-RIM SHADER
  // =========================================================================
  const innerCore = createInnerEvergreenCore(initialTheme, maxAnisotropy, disposables);
  treeAssembly.add(innerCore.mesh);

  const boughCount = 1150;
  const boughGeo = createPineBoughGeometry();
  const spruceTex = createBotanicalSpruceTextures(Math.min(maxAnisotropy, 4));

  // Custom shader uniforms injected into MeshStandardMaterial for 100% GPU morph, SSS, frost rim & breeze
  const boughUniforms = {
    uTime: { value: 0 },
    uMorph: { value: 0 },
    uSssColor: { value: new THREE.Color(initialTheme.innerLightHex).lerp(new THREE.Color(0x52c47a), 0.4) },
    uFrostRimColor: { value: new THREE.Color(initialTheme.frostTint).lerp(new THREE.Color(initialTheme.rimLightHex), 0.35) },
    uInnerCorePos: { value: new THREE.Vector3(0, 3.2, 0) },
    uStarPos: { value: new THREE.Vector3(0, 7.32, 0) },
  };

  const boughMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: spruceTex.map,
    alphaMap: spruceTex.alphaMap,
    normalMap: spruceTex.normalMap,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughness: 0.8,
    metalness: 0.02,
    alphaTest: 0.36,
    side: THREE.DoubleSide,
    envMapIntensity: 0.34,
  });

  boughMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = boughUniforms.uTime;
    shader.uniforms.uMorph = boughUniforms.uMorph;
    shader.uniforms.uSssColor = boughUniforms.uSssColor;
    shader.uniforms.uFrostRimColor = boughUniforms.uFrostRimColor;
    shader.uniforms.uInnerCorePos = boughUniforms.uInnerCorePos;
    shader.uniforms.uStarPos = boughUniforms.uStarPos;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aBoughAo;
        attribute float aTipWeight;
        attribute vec3 aDeltaPos;
        attribute vec2 aOrbitData;
        uniform float uTime;
        uniform float uMorph;
        varying float vBoughAo;
        varying float vTipWeight;
        varying vec3 vFoliageWorldPos;
        varying vec3 vCanopyViewNormal;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float sm = uMorph * uMorph * (3.0 - 2.0 * uMorph);
        float leafRaw = clamp(1.0 - (uMorph - 0.04) / 0.44, 0.0, 1.0);
        float leafScale = leafRaw * leafRaw * (3.0 - 2.0 * leafRaw);
        #ifdef USE_INSTANCING
          vec3 instOrigin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        #else
          vec3 instOrigin = vec3(0.0);
        #endif
        float windPhase = uTime * 1.45 + instOrigin.x * 1.35 + instOrigin.y * 0.9 + instOrigin.z * 1.15;
        float flutter = (1.0 - sm) * aTipWeight;
        transformed.y += sin(windPhase) * 0.014 * flutter;
        transformed.x += cos(windPhase * 0.82) * 0.008 * flutter;
        transformed *= leafScale;`
      )
      .replace(
        '#include <project_vertex>',
        `vBoughAo = aBoughAo;
        vTipWeight = aTipWeight;
        vec4 instPos = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          instPos = instanceMatrix * instPos;
        #endif
        // 100% GPU-driven Tree <-> Nebula morph (zero CPU matrix loop, zero bufferSubData stutter!)
        if (sm > 0.0005) {
          instPos.xyz += aDeltaPos * sm;
          float orbAng = uTime * aOrbitData.x * sm;
          float oca = cos(orbAng);
          float osa = sin(orbAng);
          instPos.xz = mat2(oca, -osa, osa, oca) * instPos.xz;
          instPos.y += sin(uTime * 0.85 + aOrbitData.y) * 0.16 * sm;
        } else {
          instPos.y += sin(uTime * 1.1 + aOrbitData.y) * 0.008;
        }
        vec4 fWorldPos = modelMatrix * instPos;
        vFoliageWorldPos = fWorldPos.xyz;
        vec3 canopyDirW = normalize(vec3(fWorldPos.x, (fWorldPos.y - 3.0) * 0.25 + 0.48, fWorldPos.z) + vec3(0.0001));
        vCanopyViewNormal = normalize((viewMatrix * vec4(canopyDirW, 0.0)).xyz);
        vec4 mvPosition = viewMatrix * fWorldPos;
        gl_Position = projectionMatrix * mvPosition;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uSssColor;
        uniform vec3 uFrostRimColor;
        uniform vec3 uInnerCorePos;
        uniform vec3 uStarPos;
        uniform float uMorph;
        varying float vBoughAo;
        varying float vTipWeight;
        varying vec3 vFoliageWorldPos;
        varying vec3 vCanopyViewNormal;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // Deep sculpted forest shadow at twig interior -> crisp luminous pine needles at outer tips
        diffuseColor.rgb *= mix(0.36, 1.02, vBoughAo);`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        // Blend card normal smoothly toward spherical tree canopy normal to eliminate card intersection seams
        // while preserving per-needle cylindrical micro-normal relief
        normal = normalize(mix(normal, normalize(vCanopyViewNormal), 0.38));`
      )
      .replace(
        '#include <opaque_fragment>',
        `// Subtle Dual-Lobe Subsurface Scattering (preserves deep pine contrast while warming translucent tips)
        vec3 viewDirW = normalize(cameraPosition - vFoliageWorldPos);
        vec3 toCore = uInnerCorePos - vFoliageWorldPos;
        float coreDist = length(toCore);
        vec3 coreDir = toCore / max(coreDist, 0.001);
        float coreAtten = pow(smoothstep(4.2, 0.4, coreDist), 1.65);
        float coreWrap = 0.4 + 0.6 * pow(clamp(dot(viewDirW, -coreDir), 0.0, 1.0), 2.2);
        float coreSss = coreAtten * coreWrap * (0.2 + 0.8 * vTipWeight) * (1.0 - uMorph * 0.85);

        vec3 toStar = uStarPos - vFoliageWorldPos;
        float starDist = length(toStar);
        float starSss = pow(smoothstep(3.4, 0.4, starDist), 2.0) * vTipWeight * (1.0 - uMorph * 0.85);

        outgoingLight += diffuseColor.rgb * uSssColor * (coreSss * 0.34 + starSss * 0.22);

        // Delicate moonlight & frost Fresnel rim sheen on feathery outer needle tips
        vec3 viewDirV = normalize(vViewPosition);
        float fresnel = pow(1.0 - clamp(abs(dot(normal, viewDirV)), 0.0, 1.0), 3.0);
        outgoingLight += uFrostRimColor * fresnel * vTipWeight * (0.15 * (1.0 - uMorph * 0.7));
        #include <opaque_fragment>`
      );
  };
  boughMat.customProgramCacheKey = () => 'aurelia-botanical-spruce-gpu-v3';

  const boughMesh = new THREE.InstancedMesh(boughGeo, boughMat, boughCount);
  boughMesh.castShadow = false;
  boughMesh.receiveShadow = false;
  boughMesh.frustumCulled = false;

  const boughPoses: MorphPose[] = [];
  const boughHeightNorms: number[] = [];
  const boughRadialNorms: number[] = [];
  const boughToneSeeds: number[] = [];
  const deltaPosArr = new Float32Array(boughCount * 3);
  const orbitDataArr = new Float32Array(boughCount * 2);

  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < boughCount; i++) {
    // Distribute denser near lower/wider tiers using area-weighted height curve
    const u = i / boughCount;
    const t = 1 - Math.sqrt(1 - u * 0.992); // more sprays toward bottom
    const y = 1.02 + t * 5.95 + (rng() - 0.5) * 0.12;
    const angle = i * goldenAngle + (rng() - 0.5) * 0.35;
    const maxR = getTreeRadiusAtHeight(t, angle);
    // Keep outer feathery tips neatly groomed right up to the sculpted contour (plush & snug with photos)
    const radialFraction = 0.24 + Math.pow(rng(), 0.56) * 0.56;
    const r = maxR * radialFraction;

    const treePos = new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r);
    // Natural Nordmann fir graceful outward arch & gentle downward drape
    const droopPitch = 0.22 + (1 - t) * 0.28 + (rng() - 0.5) * 0.18;
    const yaw = Math.atan2(treePos.x, treePos.z);
    const roll = (rng() - 0.5) * 0.34;
    _euler.set(droopPitch, yaw, roll, 'YXZ');
    const treeQuat = new THREE.Quaternion().setFromEuler(_euler);

    const scaleBase = (0.82 + (1 - t) * 0.74) * (0.88 + rng() * 0.24);
    const treeScale = new THREE.Vector3(scaleBase * 1.12, scaleBase, scaleBase * 1.04);

    const neb = makeNebulaPose(rng, 2.2, 8.8, 4.4, treeScale);
    const phase = rng() * Math.PI * 2;
    boughPoses.push({
      treePos,
      treeQuat,
      treeScale,
      nebulaPos: neb.pos,
      nebulaQuat: neb.quat,
      nebulaScale: neb.scale.multiplyScalar(0.55),
      phase,
      orbitRadius: neb.orbitRadius,
      orbitSpeed: neb.orbitSpeed,
    });
    boughHeightNorms.push(t);
    boughRadialNorms.push(radialFraction);
    boughToneSeeds.push(rng());

    // Bake resting tree matrix ONCE on CPU; all morph animation runs 100% on GPU!
    _mat.compose(treePos, treeQuat, treeScale);
    boughMesh.setMatrixAt(i, _mat);

    deltaPosArr[i * 3] = neb.pos.x - treePos.x;
    deltaPosArr[i * 3 + 1] = neb.pos.y - treePos.y;
    deltaPosArr[i * 3 + 2] = neb.pos.z - treePos.z;
    orbitDataArr[i * 2] = neb.orbitSpeed;
    orbitDataArr[i * 2 + 1] = phase;
  }
  boughMesh.instanceMatrix.needsUpdate = true;
  boughGeo.setAttribute('aDeltaPos', new THREE.InstancedBufferAttribute(deltaPosArr, 3));
  boughGeo.setAttribute('aOrbitData', new THREE.InstancedBufferAttribute(orbitDataArr, 2));

  treeAssembly.add(boughMesh);
  disposables.push(
    boughGeo,
    spruceTex.map,
    spruceTex.alphaMap,
    spruceTex.normalMap,
    spruceTex.roughnessMap,
    boughMat
  );

  // =========================================================================
  // 4. SOFT POWDER SNOW-DUST PILLOWS ON UPPER BOUGHS (260 instances)
  // =========================================================================
  const frostCount = 260;
  const frostGeo = new THREE.SphereGeometry(0.075, 8, 6);
  frostGeo.scale(1.6, 0.45, 1.25);
  const frostMat = new THREE.MeshStandardMaterial({
    color: initialTheme.frostTint,
    roughness: 0.68,
    metalness: 0.04,
    envMapIntensity: 0.65,
  });
  const frostMesh = new THREE.InstancedMesh(frostGeo, frostMat, frostCount);
  frostMesh.frustumCulled = false;

  const frostPoses: MorphPose[] = [];
  for (let i = 0; i < frostCount; i++) {
    const t = Math.pow(rng(), 0.8);
    const y = 1.25 + t * 5.75;
    const angle = i * goldenAngle * 2.1 + rng() * 0.4;
    const r = getTreeRadiusAtHeight(t, angle) * (0.72 + rng() * 0.2);
    const treePos = new THREE.Vector3(Math.cos(angle) * r, y + 0.08, Math.sin(angle) * r);
    const yaw = Math.atan2(treePos.x, treePos.z);
    const treeQuat = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(0.22, yaw, (rng() - 0.5) * 0.3, 'YXZ')
    );
    const s = (0.76 + rng() * 0.85) * (1 - t * 0.38);
    const treeScale = new THREE.Vector3(s, s, s);
    const neb = makeNebulaPose(rng, 2.8, 9.4, 4.8, treeScale);
    frostPoses.push({
      treePos,
      treeQuat,
      treeScale,
      nebulaPos: neb.pos,
      nebulaQuat: neb.quat,
      nebulaScale: neb.scale.multiplyScalar(0.65),
      phase: rng() * Math.PI * 2,
      orbitRadius: neb.orbitRadius,
      orbitSpeed: neb.orbitSpeed,
    });
  }
  treeAssembly.add(frostMesh);
  disposables.push(frostGeo, frostMat);

  // =========================================================================
  // 5. PBR METALLIC & BLOWN-GLASS BAUBLES + MATCHED BRASS CAPS (175 pairs)
  // =========================================================================
  const baubleCount = 175;
  const baubleGeo = new THREE.SphereGeometry(0.115, 22, 18);
  const baubleMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    metalness: 0.88,
    roughness: 0.14,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.55,
  });
  const baubleMesh = new THREE.InstancedMesh(baubleGeo, baubleMat, baubleCount);
  baubleMesh.castShadow = false;
  baubleMesh.frustumCulled = false;

  const capGeo = createOrnamentCapGeometry();
  const capMat = new THREE.MeshStandardMaterial({
    color: initialTheme.ornamentPrimary,
    metalness: 0.94,
    roughness: 0.2,
  });
  const capMesh = new THREE.InstancedMesh(capGeo, capMat, baubleCount);
  capMesh.frustumCulled = false;

  const baublePoses: MorphPose[] = [];
  const baubleColorSlots: number[] = [];

  for (let i = 0; i < baubleCount; i++) {
    const u = (i + 0.5) / baubleCount;
    const t = 0.05 + Math.pow(u, 0.82) * 0.88;
    const y = 1.15 + t * 5.72;
    const angle = i * goldenAngle * 1.618 + rng() * 0.32;
    const r = getTreeRadiusAtHeight(t, angle) * (0.94 + rng() * 0.14);

    const treePos = new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r);
    const treeQuat = new THREE.Quaternion();
    const s = (0.72 + rng() * 0.58) * (1 - t * 0.34);
    const treeScale = new THREE.Vector3(s, s, s);
    const neb = makeNebulaPose(rng, 2.5, 8.2, 4.0, treeScale);

    baublePoses.push({
      treePos,
      treeQuat,
      treeScale,
      nebulaPos: neb.pos,
      nebulaQuat: neb.quat,
      nebulaScale: neb.scale.multiplyScalar(1.05),
      phase: rng() * Math.PI * 2,
      orbitRadius: neb.orbitRadius,
      orbitSpeed: neb.orbitSpeed,
    });
    baubleColorSlots.push(i % 5 === 0 ? 2 : i % 2 === 0 ? 0 : 1);
  }
  treeAssembly.add(baubleMesh, capMesh);
  disposables.push(baubleGeo, baubleMat, capGeo, capMat);

  // =========================================================================
  // 6. ANTIQUE EUROPEAN LATHE TEARDROP FINIALS (64 instances)
  // =========================================================================
  const finialCount = 64;
  const finialGeo = createFinialGeometry();
  const finialMat = new THREE.MeshPhysicalMaterial({
    color: initialTheme.finialColor,
    metalness: 0.68,
    roughness: 0.12,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.5,
  });
  const finialMesh = new THREE.InstancedMesh(finialGeo, finialMat, finialCount);
  finialMesh.frustumCulled = false;

  const finialPoses: MorphPose[] = [];
  for (let i = 0; i < finialCount; i++) {
    const u = (i + 0.3) / finialCount;
    const t = 0.08 + Math.pow(u, 0.85) * 0.82;
    const y = 1.2 + t * 5.65;
    const angle = i * goldenAngle * 3.1 + 0.8;
    const r = getTreeRadiusAtHeight(t, angle) + 0.06;
    const treePos = new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r);
    const treeQuat = new THREE.Quaternion();
    const s = (0.78 + rng() * 0.42) * (1 - t * 0.28);
    const treeScale = new THREE.Vector3(s, s, s);
    const neb = makeNebulaPose(rng, 2.9, 8.6, 4.2, treeScale);
    finialPoses.push({
      treePos,
      treeQuat,
      treeScale,
      nebulaPos: neb.pos,
      nebulaQuat: neb.quat,
      nebulaScale: neb.scale,
      phase: rng() * Math.PI * 2,
      orbitRadius: neb.orbitRadius,
      orbitSpeed: neb.orbitSpeed,
    });
  }
  treeAssembly.add(finialMesh);
  disposables.push(finialGeo, finialMat);

  // =========================================================================
  // 7. WARM-FILAMENT HELICAL FAIRY LIGHTS (320 refined micro-bulbs)
  // =========================================================================
  const lightCount = 320;
  const bulbGeo = new THREE.SphereGeometry(0.027, 10, 8);
  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xffe6b3,
    emissiveIntensity: 1.15,
    roughness: 0.2,
    metalness: 0.0,
    toneMapped: true,
  });
  const bulbMesh = new THREE.InstancedMesh(bulbGeo, bulbMat, lightCount);
  bulbMesh.frustumCulled = false;

  const bulbPoses: MorphPose[] = [];
  const bulbColorSlots: number[] = [];

  for (let i = 0; i < lightCount; i++) {
    const u = i / lightCount;
    const strand = i % 3;
    const t = 0.02 + u * 0.95;
    const y = 1.08 + t * 5.88;
    const angle = u * Math.PI * 2 * 9.5 + strand * ((Math.PI * 2) / 3);
    const r = getTreeRadiusAtHeight(t, angle) + 0.06 + (rng() - 0.5) * 0.09;
    const treePos = new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r);
    const treeQuat = new THREE.Quaternion();
    const s = 0.85 + rng() * 0.5;
    const treeScale = new THREE.Vector3(s, s, s);
    const neb = makeNebulaPose(rng, 1.8, 9.2, 4.6, treeScale);
    bulbPoses.push({
      treePos,
      treeQuat,
      treeScale,
      nebulaPos: neb.pos,
      nebulaQuat: neb.quat,
      nebulaScale: neb.scale.multiplyScalar(1.25),
      phase: rng() * Math.PI * 2,
      orbitRadius: neb.orbitRadius,
      orbitSpeed: neb.orbitSpeed,
    });
    bulbColorSlots.push(i % 3);
  }
  treeAssembly.add(bulbMesh);
  disposables.push(bulbGeo, bulbMat);

  // =========================================================================
  // 8. TWIN SILK-GOLD RIBBON GARLANDS & HERO CROWN STAR TOPPER
  // =========================================================================
  const { ribbonGroup, ribbonMat } = createRibbonGarlands(initialTheme, maxAnisotropy, disposables);
  treeAssembly.add(ribbonGroup);

  const star = createCrownStarTopper(initialTheme, disposables);
  treeAssembly.add(star.group);

  // Warm inner hearth point light inside the foliage core
  const innerLight = new THREE.PointLight(initialTheme.innerLightHex, 2.95, 10.5, 1.75);
  innerLight.position.set(0, 3.2, 0);
  treeAssembly.add(innerLight);

  // =========================================================================
  // 9. SOFT FOLIAGE-TO-PARTICLE DISSOLVE, MAGIC GOLD DUST & WINTER SNOWFALL
  // =========================================================================
  const { leafPoints, leafMat } = createLeafDissolveParticles(
    boughPoses,
    frostPoses,
    initialTheme,
    disposables
  );
  treeAssembly.add(leafPoints);

  const { dustPoints, dustMat, snowPoints, snowMat } = createParticleAtmosphere(
    initialTheme,
    disposables
  );
  treeAssembly.add(dustPoints);
  rootGroup.add(snowPoints);

  // Active theme reference for live fairy-light twinkle modulation
  let activeTheme = initialTheme;

  // =========================================================================
  // THEME APPLICATION
  // =========================================================================
  function applyTheme(theme: ThemePalette) {
    activeTheme = theme;

    // Sculptural 5-band foliage layering: deep midnight-pine interior -> lush emerald mid -> frosted tips
    // plus 9-tier underside shadow banding and natural per-bough botanical variation
    const darkCol = new THREE.Color(theme.foliageDark).multiplyScalar(0.68);
    const midCol = new THREE.Color(theme.foliageMid).multiplyScalar(0.84);
    const tipCol = new THREE.Color(theme.foliageTip).multiplyScalar(0.9);
    for (let i = 0; i < boughCount; i++) {
      const h = boughHeightNorms[i];
      const radF = boughRadialNorms[i];
      const radNorm = THREE.MathUtils.clamp((radF - 0.24) / 0.56, 0, 1);

      // Deep shadowed inner boughs transitioning smoothly to rich emerald and frosted crown tips
      _color.copy(darkCol).lerp(midCol, Math.pow(radNorm, 0.85));
      if (radNorm > 0.62 || h > 0.72) {
        const tipMix = THREE.MathUtils.clamp((radNorm - 0.58) * 0.95 + Math.max(0, h - 0.65) * 0.42, 0, 0.85);
        _color.lerp(tipCol, tipMix);
      }

      // 9-tier underside shadow contrast + subtle organic botanical value variation
      const tierShade = 0.76 + 0.26 * Math.pow(Math.sin(h * Math.PI * 9.0), 2);
      const heightShade = 0.82 + h * 0.22;
      const organicJitter = 0.88 + boughToneSeeds[i] * 0.22;
      _color.multiplyScalar(tierShade * heightShade * organicJitter);
      boughMesh.setColorAt(i, _color);
    }
    if (boughMesh.instanceColor) boughMesh.instanceColor.needsUpdate = true;

    // Deep velvety inner evergreen core & subtle SSS / frost-rim uniforms
    innerCore.mat.color.setHex(theme.foliageDark).multiplyScalar(0.58);
    boughUniforms.uSssColor.value
      .setHex(theme.innerLightHex)
      .lerp(new THREE.Color(theme.id === 'frost' ? 0x72d4ff : 0x52c47a), 0.4);
    boughUniforms.uFrostRimColor.value
      .setHex(theme.frostTint)
      .lerp(new THREE.Color(theme.rimLightHex), 0.35);

    // Bauble colors
    const bCols = [
      new THREE.Color(theme.ornamentPrimary),
      new THREE.Color(theme.ornamentSecondary),
      new THREE.Color(theme.ornamentAccent),
    ];
    for (let i = 0; i < baubleCount; i++) {
      baubleMesh.setColorAt(i, bCols[baubleColorSlots[i]]);
    }
    if (baubleMesh.instanceColor) baubleMesh.instanceColor.needsUpdate = true;

    // Other materials
    frostMat.color.setHex(theme.frostTint);
    capMat.color.setHex(theme.ornamentPrimary);
    finialMat.color.setHex(theme.finialColor);
    ribbonMat.color.setHex(theme.ribbonColor);
    skirtMat.color.setHex(theme.skirtColor);
    skirtMat.sheenColor.setHex(theme.ornamentPrimary).multiplyScalar(0.55);
    baseBrassMat.color.setHex(theme.ornamentPrimary);
    terraceRingMat.color.setHex(theme.ornamentPrimary);

    // Star & lights
    star.starMat.color.setHex(theme.starColor);
    star.starMat.emissive.setHex(theme.starEmissive);
    star.haloMat.color.setHex(theme.ornamentPrimary);
    star.haloMat.emissive.setHex(theme.starEmissive);
    star.coreMat.emissive.setHex(theme.starEmissive);
    star.auraMat.color.setHex(theme.starColor);
    star.mountMat.color.setHex(theme.ornamentPrimary);
    star.starLight.color.setHex(theme.starEmissive);
    innerLight.color.setHex(theme.innerLightHex);

    // Particles (soft foliage bokeh + stardust)
    leafMat.uniforms.uLeafColor.value
      .setHex(theme.foliageTip)
      .lerp(new THREE.Color(theme.id === 'frost' ? 0xb4ecff : 0x8be8c2), 0.38);
    leafMat.uniforms.uGoldColor.value.setHex(theme.dustPrimary);
    leafMat.uniforms.uFrostColor.value.setHex(theme.frostTint);
    dustMat.uniforms.uColorA.value.setHex(theme.dustPrimary);
    dustMat.uniforms.uColorB.value.setHex(theme.dustSecondary);

    // Gifts
    boxMaterials.forEach((m, i) => {
      const p = theme.giftPalettes[i % theme.giftPalettes.length];
      m.color.setHex(p.box);
      lidMaterials[i].color.setHex(p.lid);
      ribbonMaterials[i].color.setHex(p.ribbon);
    });
  }

  applyTheme(initialTheme);

  // =========================================================================
  // PER-FRAME MORPH & KINEMATIC UPDATE (ZERO GC)
  // =========================================================================
  function updateInstancedMorph(
    mesh: THREE.InstancedMesh,
    poses: MorphPose[],
    time: number,
    morph: number,
    capTarget?: THREE.InstancedMesh,
    scaleMultiplier = 1
  ) {
    const smoothMorph = morph * morph * (3 - 2 * morph);
    for (let i = 0; i < poses.length; i++) {
      const p = poses[i];
      _pos.lerpVectors(p.treePos, p.nebulaPos, smoothMorph);

      if (smoothMorph > 0.002) {
        // Gentle orbital swirl & buoyancy in nebula state
        const orbAngle = time * p.orbitSpeed * smoothMorph;
        const ca = Math.cos(orbAngle);
        const sa = Math.sin(orbAngle);
        const rx = _pos.x * ca - _pos.z * sa;
        const rz = _pos.x * sa + _pos.z * ca;
        _pos.x = rx;
        _pos.z = rz;
        _pos.y += Math.sin(time * 0.85 + p.phase) * 0.16 * smoothMorph;

        _quat.slerpQuaternions(p.treeQuat, p.nebulaQuat, smoothMorph);
        if (smoothMorph > 0.05) {
          _spinQuat.setFromAxisAngle(_upAxis, time * 0.35 * smoothMorph + p.phase * 0.1);
          _quat.premultiply(_spinQuat);
        }
        _scale.lerpVectors(p.treeScale, p.nebulaScale, smoothMorph).multiplyScalar(scaleMultiplier);
      } else {
        // Fast path when settled in tree pose (zero trig quaternion slerps)
        _pos.y += Math.sin(time * 1.1 + p.phase) * 0.008;
        _quat.copy(p.treeQuat);
        _scale.copy(p.treeScale).multiplyScalar(scaleMultiplier);
      }

      _mat.compose(_pos, _quat, _scale);
      mesh.setMatrixAt(i, _mat);

      if (capTarget) {
        // Position brass cap directly atop the bauble pole
        _pos.y += 0.105 * _scale.y * (1 - smoothMorph * 0.5);
        _mat.compose(_pos, _quat, _scale);
        capTarget.setMatrixAt(i, _mat);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (capTarget) capTarget.instanceMatrix.needsUpdate = true;
  }

  // Track whether instanced ornaments & frost are already baked in resting tree pose (avoids ~1,000 matrix uploads/frame!)
  let instancedSettledAtRest = false;

  function update(time: number, morph: number, _dt: number) {
    // 1. 100% GPU-morphed botanical pine boughs (zero CPU matrix loop during tree retraction!)
    const leafSolidRaw = THREE.MathUtils.clamp(1 - (morph - 0.04) / 0.44, 0, 1);
    const leafSolid = leafSolidRaw * leafSolidRaw * (3 - 2 * leafSolidRaw);

    innerCore.mesh.visible = leafSolid > 0.004;
    innerCore.mesh.scale.setScalar(Math.max(0.001, leafSolid));

    boughUniforms.uTime.value = time;
    boughUniforms.uMorph.value = morph;
    boughUniforms.uStarPos.value.y = 7.32 - morph * 2.85;
    boughMesh.visible = morph < 0.49;

    frostMesh.visible = leafSolid > 0.004;

    const isAtRest = morph < 0.0008;
    if (!isAtRest || !instancedSettledAtRest) {
      const mVal = isAtRest ? 0 : morph;
      if (frostMesh.visible) {
        updateInstancedMorph(frostMesh, frostPoses, isAtRest ? 0 : time, mVal, undefined, isAtRest ? 1 : leafSolid);
      }
      updateInstancedMorph(baubleMesh, baublePoses, isAtRest ? 0 : time, mVal, capMesh);
      updateInstancedMorph(finialMesh, finialPoses, isAtRest ? 0 : time, mVal);
      updateInstancedMorph(bulbMesh, bulbPoses, isAtRest ? 0 : time, mVal);
      instancedSettledAtRest = isAtRest;
    }

    // 2. Twinkle fairy lights smoothly per bulb (luminous in nebula yet softly controlled)
    bulbMat.emissiveIntensity = 1.24 + morph * 0.3;
    const cList = activeTheme.fairyLightColors;
    const baseGain = 0.46 + morph * 0.14;
    for (let i = 0; i < lightCount; i++) {
      const tw = 0.45 + 0.55 * Math.sin(time * 2.5 + bulbPoses[i].phase * 4.0);
      _color.setHex(cList[bulbColorSlots[i]]).multiplyScalar(baseGain + tw * 0.5);
      bulbMesh.setColorAt(i, _color);
    }
    if (bulbMesh.instanceColor) bulbMesh.instanceColor.needsUpdate = true;

    // 3. Smoothly retract/re-materialize ribbons, trunk base, and gifts with zero pop
    const rawSolid = THREE.MathUtils.clamp(1 - morph / 0.82, 0, 1);
    const easedSolid = rawSolid * rawSolid * (3 - 2 * rawSolid);
    ribbonGroup.visible = easedSolid > 0.003;
    ribbonGroup.scale.setScalar(Math.max(0.001, easedSolid));
    ribbonGroup.rotation.y = (1 - easedSolid) * 1.4;

    baseGroup.visible = easedSolid > 0.003;
    baseGroup.scale.set(
      0.25 + 0.75 * easedSolid,
      Math.max(0.001, easedSolid),
      0.25 + 0.75 * easedSolid
    );

    giftsGroup.visible = easedSolid > 0.003;
    giftsGroup.scale.setScalar(Math.max(0.001, easedSolid));
    contactShadow.material.opacity = 0.72 * easedSolid;

    // 4. Hero star topper: warm, luminous golden jewel (never glaring or harsh)
    star.group.position.y = 7.32 - morph * 2.85 + Math.sin(time * 1.35) * 0.05;
    star.group.rotation.y = time * 0.42;
    star.haloMesh.rotation.x = Math.sin(time * 0.7) * 0.25;
    const starPulse = 1.0 + Math.sin(time * 2.4) * 0.06;
    star.auraSprite.scale.setScalar((1.62 + morph * 0.22) * starPulse);
    star.auraMat.opacity = 0.56 + Math.sin(time * 2.4) * 0.05;
    star.starLight.intensity = 1.85 + morph * 0.25 + Math.sin(time * 2.4) * 0.16;
    innerLight.intensity = 2.45 + morph * 0.4 + Math.sin(time * 1.9) * 0.18;

    // 5. Particle shaders (soft foliage bokeh + stardust + snowfall)
    leafPoints.visible = morph > 0.12;
    leafMat.uniforms.uTime.value = time;
    leafMat.uniforms.uMorph.value = morph;
    dustMat.uniforms.uTime.value = time;
    dustMat.uniforms.uMorph.value = morph;
    snowMat.uniforms.uTime.value = time;
  }

  function dispose() {
    disposables.forEach((d) => d.dispose());
  }

  return {
    rootGroup,
    treeAssembly,
    starGroup: star.group,
    ribbonGroup,
    baseGroup,
    giftsGroup,
    starLight: star.starLight,
    innerLight,
    update,
    applyTheme,
    dispose,
  };
}
