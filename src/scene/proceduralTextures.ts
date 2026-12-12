import * as THREE from 'three';

function createCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return { canvas, ctx };
}

/**
 * Procedural furrowed conifer bark albedo & bump maps.
 */
export function createBarkTextures(maxAnisotropy: number) {
  const size = 512;
  const { canvas: albedoCanvas, ctx: aCtx } = createCanvas(size, size);
  const { canvas: bumpCanvas, ctx: bCtx } = createCanvas(size, size);

  aCtx.fillStyle = '#3b281c';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#707070';
  bCtx.fillRect(0, 0, size, size);

  // Vertical bark ridges
  for (let i = 0; i < 420; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const w = 3 + Math.random() * 14;
    const h = 40 + Math.random() * 140;
    const shade = Math.floor(38 + Math.random() * 44);
    aCtx.fillStyle = `rgb(${shade + 22}, ${shade + 8}, ${shade - 4})`;
    aCtx.fillRect(x, y, w, h);

    const bVal = Math.floor(85 + Math.random() * 145);
    bCtx.fillStyle = `rgb(${bVal}, ${bVal}, ${bVal})`;
    bCtx.fillRect(x, y, w * 0.85, h);
  }

  // Deep fissures
  for (let i = 0; i < 180; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const w = 1.5 + Math.random() * 3.5;
    const h = 30 + Math.random() * 110;
    aCtx.fillStyle = 'rgba(20, 11, 7, 0.72)';
    aCtx.fillRect(x, y, w, h);
    bCtx.fillStyle = 'rgba(18, 18, 18, 0.85)';
    bCtx.fillRect(x, y, w, h);
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 3);
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 3);
  bumpMap.anisotropy = maxAnisotropy;

  return { map, bumpMap };
}

/**
 * Procedural snowy frosted obsidian terrace floor texture set.
 */
export function createSnowTerraceTextures(maxAnisotropy: number) {
  const size = 512;
  const { canvas: albedoCanvas, ctx: aCtx } = createCanvas(size, size);
  const { canvas: roughCanvas, ctx: rCtx } = createCanvas(size, size);

  // Deep midnight slate base with frosted snow patches
  const grad = aCtx.createRadialGradient(size / 2, size / 2, 10, size / 2, size / 2, size * 0.55);
  grad.addColorStop(0, '#141d30');
  grad.addColorStop(0.55, '#0c1322');
  grad.addColorStop(1, '#060a14');
  aCtx.fillStyle = grad;
  aCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = '#909090';
  rCtx.fillRect(0, 0, size, size);

  // Subtle concentric architectural terrace rings
  aCtx.strokeStyle = 'rgba(220, 200, 155, 0.08)';
  aCtx.lineWidth = 2;
  for (let r = 56; r < size * 0.48; r += 58) {
    aCtx.beginPath();
    aCtx.arc(size / 2, size / 2, r, 0, Math.PI * 2);
    aCtx.stroke();
  }

  // Soft snow drifts & micro-frost crystalline sparkle
  for (let i = 0; i < 650; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const rad = 4 + Math.random() * 26;
    const snowGrad = aCtx.createRadialGradient(x, y, 0, x, y, rad);
    const alpha = 0.02 + Math.random() * 0.06;
    snowGrad.addColorStop(0, `rgba(215, 232, 250, ${alpha})`);
    snowGrad.addColorStop(1, 'rgba(215, 232, 250, 0)');
    aCtx.fillStyle = snowGrad;
    aCtx.beginPath();
    aCtx.arc(x, y, rad, 0, Math.PI * 2);
    aCtx.fill();

    const rVal = Math.floor(60 + Math.random() * 140);
    rCtx.fillStyle = `rgba(${rVal}, ${rVal}, ${rVal}, 0.25)`;
    rCtx.beginPath();
    rCtx.arc(x, y, rad * 0.7, 0, Math.PI * 2);
    rCtx.fill();
  }

  // Fine ice crystal glints
  for (let i = 0; i < 900; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    rCtx.fillStyle = 'rgba(25, 25, 25, 0.8)';
    rCtx.fillRect(x, y, 1.5, 1.5);
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.anisotropy = maxAnisotropy;

  return { map, roughnessMap };
}

/**
 * Soft radial contact shadow placed directly under the tree plinth and gift boxes.
 */
export function createContactShadowTexture() {
  const size = 256;
  const { canvas, ctx } = createCanvas(size, size);
  const grad = ctx.createRadialGradient(size / 2, size / 2, 10, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.85)');
  grad.addColorStop(0.42, 'rgba(0, 0, 0, 0.52)');
  grad.addColorStop(0.75, 'rgba(0, 0, 0, 0.16)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Woven metallic silk ribbon texture for the spiraling tree garlands.
 */
export function createSilkRibbonTexture(maxAnisotropy: number) {
  const width = 256;
  const height = 64;
  const { canvas, ctx } = createCanvas(width, height);

  ctx.fillStyle = '#e7c77a';
  ctx.fillRect(0, 0, width, height);

  // Subtle gold metallic sheen bands along edges
  ctx.fillStyle = '#fff0be';
  ctx.fillRect(0, 3, width, 4);
  ctx.fillRect(0, height - 7, width, 4);

  // Fine diagonal silk weave
  ctx.strokeStyle = 'rgba(255, 248, 224, 0.25)';
  ctx.lineWidth = 1;
  for (let x = -height; x < width + height; x += 6) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + height, height);
    ctx.stroke();
  }

  // Subtle diamond shimmer motif down the center
  ctx.fillStyle = 'rgba(255, 245, 210, 0.22)';
  for (let x = 16; x < width; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, height / 2 - 8);
    ctx.lineTo(x + 8, height / 2);
    ctx.lineTo(x, height / 2 + 8);
    ctx.lineTo(x - 8, height / 2);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(22, 1);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Subtle brushed-metal / foliage micro-needle texture for instanced pine boughs.
 */
export function createPineNeedleTexture(maxAnisotropy: number) {
  const size = 256;
  const { canvas, ctx } = createCanvas(size, size);

  ctx.fillStyle = '#c8d6cc';
  ctx.fillRect(0, 0, size, size);

  // Layered directional needle strokes for specular & tonal variation
  for (let i = 0; i < 600; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const len = 10 + Math.random() * 26;
    const angle = -Math.PI * 0.5 + (Math.random() - 0.5) * 0.9;
    const v = 165 + Math.floor(Math.random() * 85);
    ctx.strokeStyle = `rgba(${v - 14}, ${v}, ${v - 8}, 0.55)`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Generates a synchronized 4-map 512x512 botanical Nordmann fir sprig PBR texture suite:
 * - map: multi-layer chlorophyll albedo painted on a halo-free matching spruce background
 * - alphaMap: plush, softly rounded individual pine-needle silhouette (zero spiky polygon edges)
 * - normalMap: procedurally baked per-needle cylindrical tangent-space micro-normals
 * - roughnessMap: silky waxy needle cuticles + matte frosted tips
 */
export function createBotanicalSpruceTextures(maxAnisotropy: number) {
  const size = 512;
  const { canvas: albedoCanvas, ctx: aCtx } = createCanvas(size, size);
  const { canvas: alphaCanvas, ctx: mCtx } = createCanvas(size, size);
  const { canvas: normalCanvas, ctx: nCtx } = createCanvas(size, size);
  const { canvas: roughCanvas, ctx: rCtx } = createCanvas(size, size);

  // Deterministic PRNG for consistent botanical perfection
  let seed = 31415926;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // 1. Halo-free base fills (matching evergreen mid-tone on albedo prevents dark mipmap fringes!)
  aCtx.fillStyle = '#92aa9c';
  aCtx.fillRect(0, 0, size, size);

  mCtx.fillStyle = '#000000';
  mCtx.fillRect(0, 0, size, size);

  nCtx.fillStyle = '#8080ff';
  nCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = '#b8b8b8';
  rCtx.fillRect(0, 0, size, size);

  // Helper to paint a single plump, softly rounded Nordmann fir needle across all 4 PBR maps
  const drawNeedle = (
    x0: number,
    y0: number,
    angle: number,
    len: number,
    width: number,
    layer: number, // 0 = deep shadow back, 1 = rich mid, 2 = bright dew-tipped front
    frostTip: number
  ) => {
    const bend = (rng() - 0.5) * 0.22;
    const midAngle = angle + bend * 0.5;
    const x1 = x0 + Math.cos(angle) * len;
    const y1 = y0 + Math.sin(angle) * len;
    const cx = x0 + Math.cos(midAngle) * (len * 0.52);
    const cy = y0 + Math.sin(midAngle) * (len * 0.52);

    // Direction unit vector & perpendicular for cylindrical micro-normal baking
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const px = -dy;
    const py = dx;

    // --- A. Alpha silhouette (plump soft-rounded needle) ---
    mCtx.strokeStyle = '#ffffff';
    mCtx.lineWidth = width;
    mCtx.lineCap = 'round';
    mCtx.beginPath();
    mCtx.moveTo(x0, y0);
    mCtx.quadraticCurveTo(cx, cy, x1, y1);
    mCtx.stroke();

    // --- B. Albedo (rich botanical gradient from deep base to luminous soft tip) ---
    const grad = aCtx.createLinearGradient(x0, y0, x1, y1);
    if (layer === 0) {
      grad.addColorStop(0, '#5a6e62');
      grad.addColorStop(0.65, '#7c9486');
      grad.addColorStop(1, frostTip > 0.65 ? '#adc2b6' : '#95ae9f');
    } else if (layer === 1) {
      grad.addColorStop(0, '#789082');
      grad.addColorStop(0.58, '#a6c0b0');
      grad.addColorStop(1, frostTip > 0.5 ? '#d8e9df' : '#bfd8c8');
    } else {
      grad.addColorStop(0, '#93ad9e');
      grad.addColorStop(0.55, '#c2dbcc');
      grad.addColorStop(1, frostTip > 0.35 ? '#f0f8f4' : '#d8ebe0');
    }
    aCtx.strokeStyle = grad;
    aCtx.lineWidth = width * 1.16; // slightly wider than alpha so mipmaps never sample background
    aCtx.lineCap = 'round';
    aCtx.beginPath();
    aCtx.moveTo(x0, y0);
    aCtx.quadraticCurveTo(cx, cy, x1, y1);
    aCtx.stroke();

    // Subtle silvery-waxy central midrib highlight on front needles
    if (layer === 2 && width > 5.0) {
      aCtx.strokeStyle = 'rgba(242, 252, 246, 0.32)';
      aCtx.lineWidth = Math.max(1.2, width * 0.24);
      aCtx.beginPath();
      aCtx.moveTo(x0 + dx * 4, y0 + dy * 4);
      aCtx.quadraticCurveTo(cx, cy, x1 - dx * 3, y1 - dy * 3);
      aCtx.stroke();
    }

    // --- C. Tangent-Space Cylindrical Micro-Normal Map ---
    // Left flank normal tilted along -perp, right flank tilted along +perp, spine facing +Z
    const tilt = 0.58;
    const nz = Math.sqrt(1 - tilt * tilt);
    const encNormal = (nx: number, ny: number, zVal: number) => {
      const r = Math.round((nx * 0.5 + 0.5) * 255);
      // Canvas Y points down, Three.js tangent +Y points up
      const g = Math.round((-ny * 0.5 + 0.5) * 255);
      const b = Math.round((zVal * 0.5 + 0.5) * 255);
      return `rgb(${r},${g},${b})`;
    };

    const halfOff = width * 0.24;
    nCtx.lineCap = 'round';
    nCtx.lineWidth = width * 0.58;
    // Left curved cylinder flank
    nCtx.strokeStyle = encNormal(-px * tilt, -py * tilt, nz);
    nCtx.beginPath();
    nCtx.moveTo(x0 - px * halfOff, y0 - py * halfOff);
    nCtx.quadraticCurveTo(cx - px * halfOff, cy - py * halfOff, x1 - px * halfOff, y1 - py * halfOff);
    nCtx.stroke();

    // Right curved cylinder flank
    nCtx.strokeStyle = encNormal(px * tilt, py * tilt, nz);
    nCtx.beginPath();
    nCtx.moveTo(x0 + px * halfOff, y0 + py * halfOff);
    nCtx.quadraticCurveTo(cx + px * halfOff, cy + py * halfOff, x1 + px * halfOff, y1 + py * halfOff);
    nCtx.stroke();

    // Rounded needle spine ridge
    nCtx.strokeStyle = encNormal(dx * 0.12, dy * 0.12, 0.99);
    nCtx.lineWidth = width * 0.32;
    nCtx.beginPath();
    nCtx.moveTo(x0, y0);
    nCtx.quadraticCurveTo(cx, cy, x1, y1);
    nCtx.stroke();

    // --- D. Waxy Cuticle Roughness Map (silky spine ~0.46, velvety matte tip ~0.84) ---
    const rGrad = rCtx.createLinearGradient(x0, y0, x1, y1);
    rGrad.addColorStop(0, '#a6a6a6');
    rGrad.addColorStop(0.5, layer === 2 ? '#787878' : '#969696');
    rGrad.addColorStop(1, frostTip > 0.5 ? '#dedede' : '#b8b8b8');
    rCtx.strokeStyle = rGrad;
    rCtx.lineWidth = width * 1.05;
    rCtx.lineCap = 'round';
    rCtx.beginPath();
    rCtx.moveTo(x0, y0);
    rCtx.quadraticCurveTo(cx, cy, x1, y1);
    rCtx.stroke();
  };

  // Helper to populate a woody shoot segment with lush feathery radiating spruce needles
  const paintShoot = (
    sx0: number,
    sy0: number,
    sx1: number,
    sy1: number,
    needleCount: number,
    maxNeedleLen: number,
    stemWidth: number
  ) => {
    const shootAngle = Math.atan2(sy1 - sy0, sx1 - sx0);

    // 1. Back shadow needle layer
    for (let i = 0; i < needleCount; i++) {
      const u = i / Math.max(1, needleCount - 1);
      const bx = sx0 + (sx1 - sx0) * u;
      const by = sy0 + (sy1 - sy0) * u;
      const taper = (0.48 + 0.52 * Math.sin(Math.min(1, u * 0.92 + 0.08) * Math.PI * 0.85)) * (1 - u * 0.34);
      const len = maxNeedleLen * taper * (0.82 + rng() * 0.34);
      const width = 6.2 + (1 - u) * 2.4;
      for (const side of [-1, 1]) {
        const splay = side * (0.46 + (1 - u) * 0.38 + (rng() - 0.5) * 0.16);
        drawNeedle(bx, by, shootAngle + splay, len, width, 0, rng());
      }
    }

    // 2. Woody cinnamon-bark twig spine
    const drawStem = (ctx: CanvasRenderingContext2D, color: string, w: number) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = w;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sx0, sy0);
      ctx.lineTo(sx1, sy1);
      ctx.stroke();
    };
    drawStem(mCtx, '#ffffff', stemWidth);
    drawStem(aCtx, '#987c66', stemWidth * 1.15);
    drawStem(nCtx, '#8080ff', stemWidth);
    drawStem(rCtx, '#d6d6d6', stemWidth);

    // 3. Mid rich needle layer + lush front highlight needles
    for (let layer = 1; layer <= 2; layer++) {
      const count = layer === 1 ? needleCount : Math.floor(needleCount * 0.78);
      for (let i = 0; i < count; i++) {
        const u = (i + rng() * 0.5) / Math.max(1, count);
        const bx = sx0 + (sx1 - sx0) * u;
        const by = sy0 + (sy1 - sy0) * u;
        const taper = (0.42 + 0.58 * Math.sin(Math.min(1, u * 0.95 + 0.05) * Math.PI * 0.88)) * (1 - u * 0.38);
        const len = maxNeedleLen * taper * (layer === 2 ? 0.86 : 0.96) * (0.84 + rng() * 0.3);
        const width = (layer === 2 ? 5.2 : 6.0) + (1 - u) * 1.9;
        for (const side of [-1, 1]) {
          const splay = side * (0.34 + (1 - u) * 0.42 + (rng() - 0.5) * 0.22);
          drawNeedle(bx, by, shootAngle + splay, len, width, layer, u * 0.5 + rng() * 0.65);
        }
      }
    }

    // 4. Soft rosette of forward-pointing crown needles at shoot tip
    for (let k = -2; k <= 2; k++) {
      drawNeedle(
        sx1,
        sy1,
        shootAngle + k * 0.26,
        maxNeedleLen * (0.42 - Math.abs(k) * 0.04),
        5.8,
        2,
        0.85
      );
    }
  };

  // Paint a natural palmate Nordmann fir bough spray (5 paired lateral shoots + central leader)
  // Lateral shoots painted from bottom (wide) to top (tapered crown)
  paintShoot(256, 442, 102, 296, 18, 54, 7);
  paintShoot(256, 442, 410, 296, 18, 54, 7);

  paintShoot(256, 358, 76, 198, 20, 52, 6.5);
  paintShoot(256, 358, 436, 198, 20, 52, 6.5);

  paintShoot(256, 268, 108, 122, 16, 46, 5.5);
  paintShoot(256, 268, 404, 122, 16, 46, 5.5);

  paintShoot(256, 184, 152, 74, 13, 38, 4.8);
  paintShoot(256, 184, 360, 74, 13, 38, 4.8);

  // Central leader shoot right through the heart of the spray
  paintShoot(256, 496, 256, 44, 34, 58, 9.5);

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const alphaMap = new THREE.CanvasTexture(alphaCanvas);
  alphaMap.colorSpace = THREE.NoColorSpace;
  alphaMap.anisotropy = maxAnisotropy;

  const normalMap = new THREE.CanvasTexture(normalCanvas);
  normalMap.colorSpace = THREE.NoColorSpace;
  normalMap.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.anisotropy = maxAnisotropy;

  return { map, alphaMap, normalMap, roughnessMap };
}

/**
 * Built-in illustrated winter keepsake Polaroid artworks (zero external URLs / zero 404s).
 */
export const DEFAULT_MEMORIES = [
  { title: '初雪木屋', subtitle: 'Dec 24 · Alpine Cabin' },
  { title: '极光之夜', subtitle: 'Dec 25 · Tromsø Aurora' },
  { title: '壁炉热可可', subtitle: 'Winter Hearth · Warmth' },
  { title: '星海天文台', subtitle: 'Midnight · Starlight' },
  { title: '金色雪松林', subtitle: 'Golden Dawn · Forest' },
  { title: '冬日旋转木马', subtitle: 'Christmas Eve · Carousel' },
  { title: '冰湖灯影', subtitle: 'Frozen Lake · Lanterns' },
  { title: '圣诞铃音', subtitle: 'Noël · Keepsake' },
];

export function createPresetPhotoTexture(
  presetIndex: number,
  title: string,
  subtitle: string,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const { canvas, ctx } = createCanvas(w, h);
  const idx = ((presetIndex % 8) + 8) % 8;

  // Artistic painterly winter scenes tailored per preset
  if (idx === 0) {
    // Alpine Cabin under snowy twilight
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#0a1633');
    sky.addColorStop(0.55, '#1d3661');
    sky.addColorStop(1, '#58789e');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Snow peaks
    ctx.fillStyle = '#203556';
    ctx.beginPath();
    ctx.moveTo(0, 360);
    ctx.lineTo(135, 195);
    ctx.lineTo(270, 320);
    ctx.lineTo(410, 175);
    ctx.lineTo(w, 330);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.fill();

    // Snowy hill foreground
    const snow = ctx.createLinearGradient(0, 330, 0, h);
    snow.addColorStop(0, '#dbe9f7');
    snow.addColorStop(1, '#98b4d1');
    ctx.fillStyle = snow;
    ctx.beginPath();
    ctx.ellipse(256, 465, 340, 140, 0, 0, Math.PI * 2);
    ctx.fill();

    // Cozy timber cabin
    ctx.fillStyle = '#3d2417';
    ctx.fillRect(195, 290, 130, 92);
    ctx.fillStyle = '#e8f1fa';
    ctx.beginPath();
    ctx.moveTo(175, 296);
    ctx.lineTo(260, 224);
    ctx.lineTo(345, 296);
    ctx.closePath();
    ctx.fill();

    // Warm glowing windows
    const winGlow = ctx.createRadialGradient(260, 338, 6, 260, 338, 75);
    winGlow.addColorStop(0, 'rgba(255, 205, 105, 0.95)');
    winGlow.addColorStop(0.45, 'rgba(255, 170, 65, 0.45)');
    winGlow.addColorStop(1, 'rgba(255, 170, 65, 0)');
    ctx.fillStyle = winGlow;
    ctx.fillRect(175, 270, 170, 140);

    ctx.fillStyle = '#ffdb8a';
    ctx.fillRect(218, 318, 32, 34);
    ctx.fillRect(272, 318, 32, 34);
  } else if (idx === 1) {
    // Northern Lights Aurora
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#040b18');
    sky.addColorStop(0.65, '#0b2238');
    sky.addColorStop(1, '#122f3c');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Aurora ribbons
    const bands = [
      { y: 150, c1: 'rgba(65, 240, 190, 0.65)', c2: 'rgba(102, 165, 255, 0.0)' },
      { y: 210, c1: 'rgba(130, 255, 205, 0.55)', c2: 'rgba(180, 120, 255, 0.0)' },
      { y: 120, c1: 'rgba(92, 195, 255, 0.45)', c2: 'rgba(50, 240, 170, 0.0)' },
    ];
    bands.forEach((b, bi) => {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(-20, b.y + 80);
      for (let x = 0; x <= w + 20; x += 20) {
        const yy = b.y + Math.sin(x * 0.014 + bi * 1.6) * 42;
        ctx.lineTo(x, yy);
      }
      ctx.lineTo(w + 20, b.y - 110);
      ctx.lineTo(-20, b.y - 110);
      ctx.closePath();
      const g = ctx.createLinearGradient(0, b.y + 60, 0, b.y - 105);
      g.addColorStop(0, b.c1);
      g.addColorStop(1, b.c2);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.restore();
    });

    // Dark pine silhouettes
    ctx.fillStyle = '#050d16';
    for (let x = -10; x < w + 20; x += 28) {
      const th = 70 + ((x * 37) % 65);
      ctx.beginPath();
      ctx.moveTo(x, h);
      ctx.lineTo(x + 18, h - th);
      ctx.lineTo(x + 36, h);
      ctx.closePath();
      ctx.fill();
    }
  } else if (idx === 2) {
    // Warm Fireplace & Holiday Cocoa
    const bg = ctx.createRadialGradient(256, 220, 20, 256, 260, 320);
    bg.addColorStop(0, '#5a2614');
    bg.addColorStop(0.55, '#2b120c');
    bg.addColorStop(1, '#120807');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Golden bokeh orbs
    for (let i = 0; i < 24; i++) {
      const bx = (i * 73) % w;
      const by = (i * 41) % 300;
      const br = 10 + (i % 5) * 9;
      const g = ctx.createRadialGradient(bx, by, 1, bx, by, br);
      g.addColorStop(0, 'rgba(255, 224, 145, 0.72)');
      g.addColorStop(1, 'rgba(255, 180, 75, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
    }

    // Wooden table
    ctx.fillStyle = '#3d1f14';
    ctx.fillRect(0, 365, w, 150);

    // Ceramic festive mug
    ctx.fillStyle = '#a31b2c';
    ctx.beginPath();
    ctx.roundRect(182, 245, 146, 140, 22);
    ctx.fill();
    ctx.strokeStyle = '#e8c474';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(335, 315, 34, -Math.PI * 0.45, Math.PI * 0.45);
    ctx.stroke();

    // Whipped cream & cinnamon
    ctx.fillStyle = '#fff5e4';
    ctx.beginPath();
    ctx.ellipse(255, 248, 66, 22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(235, 232, 28, 0, Math.PI * 2);
    ctx.arc(272, 230, 30, 0, Math.PI * 2);
    ctx.arc(254, 214, 24, 0, Math.PI * 2);
    ctx.fill();
  } else if (idx === 3) {
    // Starlight Observatory
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#070b1e');
    bg.addColorStop(0.6, '#14204a');
    bg.addColorStop(1, '#2a3763');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Milky Way diagonal arc
    ctx.save();
    ctx.translate(256, 200);
    ctx.rotate(-0.45);
    const mw = ctx.createRadialGradient(0, 0, 10, 0, 0, 260);
    mw.addColorStop(0, 'rgba(245, 218, 155, 0.36)');
    mw.addColorStop(0.5, 'rgba(130, 175, 255, 0.22)');
    mw.addColorStop(1, 'rgba(20, 30, 70, 0)');
    ctx.fillStyle = mw;
    ctx.fillRect(-300, -90, 600, 180);
    ctx.restore();

    // Crescent moon
    ctx.fillStyle = '#fce8b2';
    ctx.beginPath();
    ctx.arc(375, 118, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0c1430';
    ctx.beginPath();
    ctx.arc(390, 110, 30, 0, Math.PI * 2);
    ctx.fill();

    // Observatory dome
    ctx.fillStyle = '#141a2e';
    ctx.beginPath();
    ctx.arc(256, 395, 110, Math.PI, 0);
    ctx.fill();
    ctx.fillRect(146, 395, 220, 120);
    ctx.strokeStyle = '#e8c474';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(256, 395, 110, Math.PI, 0);
    ctx.stroke();
  } else if (idx === 4) {
    // Golden Dawn Pine Forest
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#1c243b');
    sky.addColorStop(0.42, '#7d4d3e');
    sky.addColorStop(0.75, '#e8b36b');
    sky.addColorStop(1, '#fce5b3');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Rising winter sun
    const sun = ctx.createRadialGradient(256, 320, 12, 256, 320, 170);
    sun.addColorStop(0, '#fff7d9');
    sun.addColorStop(0.35, 'rgba(255, 212, 128, 0.65)');
    sun.addColorStop(1, 'rgba(255, 180, 90, 0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 140, w, 340);

    // Layered pine ridges
    const layers = [
      { y: 390, color: '#293e36', scale: 0.7 },
      { y: 450, color: '#132820', scale: 1.0 },
    ];
    layers.forEach((layer, li) => {
      ctx.fillStyle = layer.color;
      for (let x = -20; x < w + 30; x += 38 * layer.scale) {
        const th = (95 + ((x * 19 + li * 43) % 75)) * layer.scale;
        ctx.beginPath();
        ctx.moveTo(x, h);
        ctx.lineTo(x + 22 * layer.scale, layer.y - th);
        ctx.lineTo(x + 44 * layer.scale, h);
        ctx.closePath();
        ctx.fill();
      }
    });
  } else if (idx === 5) {
    // Winter Holiday Carousel
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#120d26');
    bg.addColorStop(0.65, '#2b1b3d');
    bg.addColorStop(1, '#1a1121');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Carousel canopy
    ctx.fillStyle = '#b52236';
    ctx.beginPath();
    ctx.moveTo(86, 225);
    ctx.lineTo(256, 108);
    ctx.lineTo(426, 225);
    ctx.closePath();
    ctx.fill();

    // Gold stripes & lights
    ctx.fillStyle = '#f2d07b';
    for (let i = 0; i < 9; i++) {
      const lx = 104 + i * 38;
      ctx.beginPath();
      ctx.arc(lx, 232, 7, 0, Math.PI * 2);
      ctx.fill();
    }

    // Pillars & warm glow
    const glow = ctx.createRadialGradient(256, 310, 20, 256, 310, 175);
    glow.addColorStop(0, 'rgba(255, 220, 130, 0.75)');
    glow.addColorStop(1, 'rgba(255, 180, 90, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(80, 225, 352, 185);

    ctx.strokeStyle = '#f5d482';
    ctx.lineWidth = 6;
    [140, 200, 256, 312, 372].forEach((px) => {
      ctx.beginPath();
      ctx.moveTo(px, 232);
      ctx.lineTo(px, 395);
      ctx.stroke();
    });

    ctx.fillStyle = '#3b1c26';
    ctx.fillRect(92, 392, 328, 36);
  } else if (idx === 6) {
    // Frozen Lake with Floating Lanterns
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#071024');
    bg.addColorStop(0.5, '#13264a');
    bg.addColorStop(0.51, '#0c1b36');
    bg.addColorStop(1, '#070f21');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Floating warm lanterns & reflections
    const lanterns = [
      { x: 135, y: 185, s: 1.0 },
      { x: 245, y: 125, s: 1.25 },
      { x: 355, y: 170, s: 0.9 },
      { x: 190, y: 230, s: 0.75 },
      { x: 310, y: 220, s: 0.85 },
    ];
    lanterns.forEach((l) => {
      const g = ctx.createRadialGradient(l.x, l.y, 4, l.x, l.y, 58 * l.s);
      g.addColorStop(0, 'rgba(255, 228, 145, 0.95)');
      g.addColorStop(0.45, 'rgba(255, 162, 68, 0.4)');
      g.addColorStop(1, 'rgba(255, 140, 40, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(l.x, l.y, 58 * l.s, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffdf8e';
      ctx.beginPath();
      ctx.roundRect(l.x - 12 * l.s, l.y - 16 * l.s, 24 * l.s, 30 * l.s, 6);
      ctx.fill();

      // Lake reflection
      const refY = 512 - l.y + 40;
      const rg = ctx.createRadialGradient(l.x, refY, 2, l.x, refY, 44 * l.s);
      rg.addColorStop(0, 'rgba(255, 195, 95, 0.35)');
      rg.addColorStop(1, 'rgba(255, 195, 95, 0)');
      ctx.fillStyle = rg;
      ctx.fillRect(l.x - 50, refY - 22, 100, 44);
    });
  } else {
    // Festive Champagne & Bells Keepsake
    const bg = ctx.createRadialGradient(256, 220, 30, 256, 256, 340);
    bg.addColorStop(0, '#3a2c16');
    bg.addColorStop(0.55, '#191410');
    bg.addColorStop(1, '#09090d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Ornate golden wreath ring
    ctx.strokeStyle = '#d9b15f';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(256, 245, 130, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 232, 168, 0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(256, 245, 148, 0, Math.PI * 2);
    ctx.stroke();

    // Star emblem inside wreath
    ctx.fillStyle = '#f5d47a';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 - Math.PI / 2;
      const r = i % 2 === 0 ? 74 : 24;
      const px = 256 + Math.cos(a) * r;
      const py = 245 + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  }

  // Subtle snowfall & stars overlay across all keepsakes
  for (let i = 0; i < 65; i++) {
    const sx = ((i * 97 + idx * 53) % w);
    const sy = ((i * 61 + idx * 29) % (h - 70));
    const sr = 1 + (i % 3) * 0.9;
    ctx.fillStyle = `rgba(255, 252, 242, ${0.35 + (i % 5) * 0.12})`;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Soft cinematic bottom scrim & typography caption
  const scrim = ctx.createLinearGradient(0, h - 120, 0, h);
  scrim.addColorStop(0, 'rgba(6, 10, 20, 0)');
  scrim.addColorStop(1, 'rgba(6, 10, 20, 0.72)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, h - 120, w, 120);

  ctx.fillStyle = '#f8f0df';
  ctx.font = '600 28px "Cormorant Garamond", Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, w / 2, h - 46);

  ctx.fillStyle = 'rgba(232, 199, 123, 0.88)';
  ctx.font = '500 15px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(subtitle, w / 2, h - 22);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Loads an uploaded image URL into a square center-cropped high-DPI CanvasTexture.
 */
export function createUploadedPhotoTexture(
  imageUrl: string,
  maxAnisotropy: number
): Promise<THREE.CanvasTexture> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const size = 640;
      const { canvas, ctx } = createCanvas(size, size);

      // Center-crop cover fit
      const scale = Math.max(size / img.width, size / img.height);
      const sw = img.width * scale;
      const sh = img.height * scale;
      const sx = (size - sw) * 0.5;
      const sy = (size - sh) * 0.5;

      ctx.fillStyle = '#141824';
      ctx.fillRect(0, 0, size, size);
      ctx.drawImage(img, sx, sy, sw, sh);

      // Gentle archival warm vignette
      const vig = ctx.createRadialGradient(
        size / 2,
        size / 2,
        size * 0.35,
        size / 2,
        size / 2,
        size * 0.72
      );
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(1, 'rgba(10, 8, 6, 0.22)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, size, size);

      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = maxAnisotropy;
      resolve(tex);
    };
    img.onerror = (err) => reject(err);
    img.src = imageUrl;
  });
}
