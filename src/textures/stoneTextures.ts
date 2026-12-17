import * as THREE from 'three';

export interface StoneMaterialSuite {
  ochreLimestone: THREE.MeshStandardMaterial;
  weatheredLimestone: THREE.MeshStandardMaterial;
  numidianSandstone: THREE.MeshStandardMaterial;
  pavingFlagstone: THREE.MeshStandardMaterial;
  byzantineSpolia: THREE.MeshStandardMaterial;
  terracotta: THREE.MeshStandardMaterial;
  patinaBronze: THREE.MeshStandardMaterial;
  marbleAccent: THREE.MeshStandardMaterial;
  timberRoof: THREE.MeshStandardMaterial;
  dispose: () => void;
}

function seededNoise(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function createAshlarTextures(
  baseHex: string,
  mortarHex: string,
  courses: number,
  seed: number,
  maxAnisotropy: number
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const baseColor = new THREE.Color(baseHex);

  cCtx.fillStyle = mortarHex;
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#404040';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#e0e0e0';
  rCtx.fillRect(0, 0, size, size);

  const rowH = size / courses;
  const cols = Math.max(2, Math.round(courses * 0.75));
  const colW = size / cols;

  for (let row = 0; row < courses; row++) {
    const offset = (row % 2) * (colW * 0.5);
    for (let col = -1; col <= cols; col++) {
      const bx = col * colW + offset;
      const by = row * rowH;
      const tint = (seededNoise(col + 7, row + 13, seed) - 0.5) * 0.14;
      const colColor = baseColor.clone().offsetHSL(tint * 0.08, tint * 0.1, tint * 0.45);
      cCtx.fillStyle = `#${colColor.getHexString()}`;
      cCtx.fillRect(bx + 2, by + 2, colW - 4, rowH - 4);

      const bumpShade = Math.round(165 + (seededNoise(col, row, seed + 5) - 0.5) * 45);
      bCtx.fillStyle = `rgb(${bumpShade},${bumpShade},${bumpShade})`;
      bCtx.fillRect(bx + 2, by + 2, colW - 4, rowH - 4);

      const roughShade = Math.round(188 + (seededNoise(row, col, seed + 11) - 0.5) * 42);
      rCtx.fillStyle = `rgb(${roughShade},${roughShade},${roughShade})`;
      rCtx.fillRect(bx + 2, by + 2, colW - 4, rowH - 4);
    }
  }

  // Subtle limestone pitting and mineral speckles
  for (let i = 0; i < 900; i++) {
    const px = seededNoise(i, 1, seed) * size;
    const py = seededNoise(i, 2, seed) * size;
    const rad = 0.8 + seededNoise(i, 3, seed) * 2.2;
    const dark = seededNoise(i, 4, seed) > 0.5;
    cCtx.fillStyle = dark ? 'rgba(65,52,36,0.12)' : 'rgba(255,246,226,0.1)';
    cCtx.fillRect(px, py, rad, rad);
    bCtx.fillStyle = dark ? 'rgba(80,80,80,0.22)' : 'rgba(220,220,220,0.16)';
    bCtx.fillRect(px, py, rad, rad);
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = maxAnisotropy;

  return { map, bumpMap, roughnessMap };
}

export function createSteleInscriptionTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 320;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#c8baa0';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Weathered border molding
  ctx.strokeStyle = '#7e6e54';
  ctx.lineWidth = 10;
  ctx.strokeRect(14, 14, canvas.width - 28, canvas.height - 28);

  // Top register: stylized Libyco-Punic geometric script strokes (abstract epigraphic motif)
  ctx.strokeStyle = '#4c3f2e';
  ctx.lineWidth = 3;
  for (let row = 0; row < 3; row++) {
    const y = 52 + row * 28;
    for (let col = 0; col < 8; col++) {
      const x = 38 + col * 23;
      const g = (row * 8 + col) % 5;
      ctx.beginPath();
      if (g === 0) {
        ctx.arc(x + 6, y, 5, 0, Math.PI * 2);
      } else if (g === 1) {
        ctx.moveTo(x, y - 7);
        ctx.lineTo(x, y + 7);
        ctx.moveTo(x + 7, y - 7);
        ctx.lineTo(x + 7, y + 7);
      } else if (g === 2) {
        ctx.moveTo(x, y - 7);
        ctx.lineTo(x + 10, y);
        ctx.lineTo(x, y + 7);
      } else if (g === 3) {
        ctx.moveTo(x, y);
        ctx.lineTo(x + 11, y);
        ctx.moveTo(x + 5, y - 6);
        ctx.lineTo(x + 5, y + 6);
      } else {
        ctx.moveTo(x, y - 6);
        ctx.lineTo(x + 10, y - 6);
        ctx.lineTo(x + 5, y + 7);
        ctx.closePath();
      }
      ctx.stroke();
    }
  }

  // Divider chisel line
  ctx.beginPath();
  ctx.moveTo(34, 148);
  ctx.lineTo(canvas.width - 34, 148);
  ctx.stroke();

  // Lower register: carved Latin civic inscription lines
  ctx.fillStyle = '#483b2b';
  ctx.font = '600 18px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('RES PVBLICA', canvas.width / 2, 186);
  ctx.fillText('THVGGENSIVM', canvas.width / 2, 218);
  ctx.font = '500 14px Georgia, serif';
  ctx.fillText('OB MERITA CIVITATI', canvas.width / 2, 254);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createStoneMaterialSuite(maxAnisotropy: number): StoneMaterialSuite {
  const texturesToDispose: THREE.Texture[] = [];

  const ochre = createAshlarTextures('#d6bd8f', '#8e7855', 6, 11, maxAnisotropy);
  ochre.map.repeat.set(2, 2);
  ochre.bumpMap.repeat.set(2, 2);
  ochre.roughnessMap.repeat.set(2, 2);

  const weathered = createAshlarTextures('#b5a384', '#6d5e47', 5, 29, maxAnisotropy);
  weathered.map.repeat.set(2, 2);
  weathered.bumpMap.repeat.set(2, 2);
  weathered.roughnessMap.repeat.set(2, 2);

  const numidian = createAshlarTextures('#c2a173', '#7a6242', 7, 43, maxAnisotropy);
  numidian.map.repeat.set(2, 3);
  numidian.bumpMap.repeat.set(2, 3);
  numidian.roughnessMap.repeat.set(2, 3);

  const paving = createAshlarTextures('#ab9c84', '#675c4a', 4, 61, maxAnisotropy);
  paving.map.repeat.set(4, 12);
  paving.bumpMap.repeat.set(4, 12);
  paving.roughnessMap.repeat.set(4, 12);

  const spolia = createAshlarTextures('#9e927f', '#584e40', 6, 83, maxAnisotropy);
  spolia.map.repeat.set(3, 2);
  spolia.bumpMap.repeat.set(3, 2);
  spolia.roughnessMap.repeat.set(3, 2);

  for (const t of [ochre, weathered, numidian, paving, spolia]) {
    texturesToDispose.push(t.map, t.bumpMap, t.roughnessMap);
  }

  const ochreLimestone = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: ochre.map,
    bumpMap: ochre.bumpMap,
    bumpScale: 0.03,
    roughnessMap: ochre.roughnessMap,
    roughness: 0.85,
    metalness: 0.04,
  });

  const weatheredLimestone = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: weathered.map,
    bumpMap: weathered.bumpMap,
    bumpScale: 0.04,
    roughnessMap: weathered.roughnessMap,
    roughness: 0.9,
    metalness: 0.03,
  });

  const numidianSandstone = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: numidian.map,
    bumpMap: numidian.bumpMap,
    bumpScale: 0.035,
    roughnessMap: numidian.roughnessMap,
    roughness: 0.84,
    metalness: 0.04,
  });

  const pavingFlagstone = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: paving.map,
    bumpMap: paving.bumpMap,
    bumpScale: 0.035,
    roughnessMap: paving.roughnessMap,
    roughness: 0.86,
    metalness: 0.04,
  });

  const byzantineSpolia = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: spolia.map,
    bumpMap: spolia.bumpMap,
    bumpScale: 0.045,
    roughnessMap: spolia.roughnessMap,
    roughness: 0.92,
    metalness: 0.04,
  });

  const terracotta = new THREE.MeshStandardMaterial({
    color: 0xb76443,
    roughness: 0.72,
    metalness: 0.05,
  });

  const patinaBronze = new THREE.MeshStandardMaterial({
    color: 0x7e6a42,
    roughness: 0.36,
    metalness: 0.78,
  });

  const marbleAccent = new THREE.MeshStandardMaterial({
    color: 0xe6ddd0,
    roughness: 0.42,
    metalness: 0.08,
  });

  const timberRoof = new THREE.MeshStandardMaterial({
    color: 0x6f4a2e,
    roughness: 0.88,
    metalness: 0.02,
  });

  const allMaterials = [
    ochreLimestone,
    weatheredLimestone,
    numidianSandstone,
    pavingFlagstone,
    byzantineSpolia,
    terracotta,
    patinaBronze,
    marbleAccent,
    timberRoof,
  ];

  return {
    ochreLimestone,
    weatheredLimestone,
    numidianSandstone,
    pavingFlagstone,
    byzantineSpolia,
    terracotta,
    patinaBronze,
    marbleAccent,
    timberRoof,
    dispose: () => {
      texturesToDispose.forEach((tex) => tex.dispose());
      allMaterials.forEach((mat) => mat.dispose());
    },
  };
}
