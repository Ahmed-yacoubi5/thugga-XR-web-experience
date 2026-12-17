import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as xb from 'xrblocks';
import {
  HISTORICAL_PERIODS,
  VISTAS,
  type PeriodId,
} from '../data/thuggaData';
import type { StoneMaterialSuite } from '../textures/stoneTextures';
import {
  WORLD_RADIUS,
  distanceToNearestPath,
  groundHeightAt,
  PATH_SEGMENTS,
} from '../utils/terrainMath';

function seededRand(seed: number): number {
  const x = Math.sin(seed * 91.3458) * 47453.5453;
  return x - Math.floor(x);
}

class VistaPad extends xb.Script {
  private readonly ringMesh: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private readonly onVisit: () => void;

  constructor(
    x: number,
    z: number,
    label: string,
    stoneMat: THREE.Material,
    onVisit: () => void
  ) {
    super();
    this.name = `Vista pad: ${label}`;
    this.onVisit = onVisit;
    const y = groundHeightAt(x, z);
    this.position.set(x, y + 0.03, z);

    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.68, 0.74, 0.06, 20),
      stoneMat
    );
    disc.receiveShadow = true;
    this.add(disc);

    this.ringMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.56, 0.66, 24),
      new THREE.MeshBasicMaterial({
        color: 0xd9b36c,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.68,
      })
    );
    this.ringMesh.rotation.x = -Math.PI / 2;
    this.ringMesh.position.y = 0.036;
    this.add(this.ringMesh);
  }

  onHoverEnter(event: xb.HoverEvent): void {
    this.ringMesh.material.opacity = 1;
    this.ringMesh.material.color.setHex(0xf4d28c);
    event.stopPropagation();
  }

  onHoverExit(event: xb.HoverEvent): void {
    this.ringMesh.material.opacity = 0.68;
    this.ringMesh.material.color.setHex(0xd9b36c);
    event.stopPropagation();
  }

  onObjectSelectEnd(event: xb.SelectEndEvent): void {
    if (event.completed) {
      this.onVisit();
    }
    event.stopPropagation();
  }

  dispose(): void {
    this.ringMesh.geometry.dispose();
    this.ringMesh.material.dispose();
  }
}

export class DouggaEnvironment extends xb.Script {
  private readonly materials: StoneMaterialSuite;
  private readonly isSoftwareGl: boolean;
  private readonly onTeleportVista: (vistaId: (typeof VISTAS)[number]['id']) => void;

  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private sky!: Sky;
  private fog!: THREE.FogExp2;
  private pmremTarget: THREE.WebGLRenderTarget | null = null;
  private currentSunElev = 34;
  private targetSunElev = 34;
  private currentFogColor = new THREE.Color('#dce5ec');
  private targetFogColor = new THREE.Color('#dce5ec');

  private terrainGeo?: THREE.BufferGeometry;
  private terrainMat?: THREE.MeshStandardMaterial;
  private pathMeshes: THREE.Mesh[] = [];
  private instancedDisposables: Array<{ geometry: THREE.BufferGeometry; material: THREE.Material }> = [];
  private byzantineCitadelWalls!: THREE.Group;
  private numidianWalls!: THREE.Group;
  private targetPeriod: PeriodId = 'present';
  private reconstructionOn = true;
  private byzantineBuildProgress = 0;
  private numidianBuildProgress = 0;

  constructor(
    materials: StoneMaterialSuite,
    isSoftwareGl: boolean,
    onTeleportVista: (vistaId: (typeof VISTAS)[number]['id']) => void
  ) {
    super();
    this.materials = materials;
    this.isSoftwareGl = isSoftwareGl;
    this.onTeleportVista = onTeleportVista;
  }

  init(): void {
    this.setupAtmosphereAndLighting();
    this.buildTerrain();
    this.buildStonePathways();
    this.buildSettlementRuins();
    this.buildVegetationAndRocks();
    this.buildVistaPads();
  }

  private setupAtmosphereAndLighting(): void {
    const renderer = xb.core.renderer as unknown as THREE.WebGLRenderer;
    const scene = xb.core.scene;

    if (renderer && 'toneMapping' in renderer) {
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.04;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.setPixelRatio(
        this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
      );
      if (renderer.shadowMap) {
        renderer.shadowMap.enabled = !this.isSoftwareGl;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      }

      try {
        const pmrem = new THREE.PMREMGenerator(renderer);
        this.pmremTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
        scene.environment = this.pmremTarget.texture;
        pmrem.dispose();
      } catch {
        // Fallback if renderer is non-standard
      }
    }

    this.fog = new THREE.FogExp2(0xdce5ec, 0.0052);
    scene.fog = this.fog;
    scene.background = this.fog.color.clone();

    this.sky = new Sky();
    this.sky.scale.setScalar(650);
    this.sky.xb = { pointerEvents: 'none' };
    const skyUniforms = this.sky.material.uniforms;
    skyUniforms['turbidity'].value = 5.2;
    skyUniforms['rayleigh'].value = 1.65;
    skyUniforms['mieCoefficient'].value = 0.0045;
    skyUniforms['mieDirectionalG'].value = 0.78;
    this.add(this.sky);

    // Cool sky / warm Tunisian earth fill
    this.hemiLight = new THREE.HemisphereLight(0xd9e8f5, 0x8d7655, 0.95);
    this.add(this.hemiLight);

    // Warm Mediterranean sun key light
    this.sunLight = new THREE.DirectionalLight(0xfff0d4, 2.35);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 110;
    const d = 44;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.target.position.set(0, 0, -18);
    this.add(this.sunLight, this.sunLight.target);

    this.applySunPosition(34);
  }

  private applySunPosition(elevationDeg: number): void {
    const phi = THREE.MathUtils.degToRad(90 - elevationDeg);
    const theta = THREE.MathUtils.degToRad(148);
    const sunDir = new THREE.Vector3().setFromSphericalCoords(1, phi, theta);
    this.sky.material.uniforms['sunPosition'].value.copy(sunDir);
    this.sunLight.position.copy(sunDir).multiplyScalar(58).add(new THREE.Vector3(0, 0, -18));
  }

  private buildTerrain(): void {
    const size = WORLD_RADIUS * 2.1;
    const segs = 92;
    const geo = new THREE.PlaneGeometry(size, size, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);

    const earthDry = new THREE.Color('#9c7d54');
    const oliveMeadow = new THREE.Color('#6b764b');
    const limestoneOutcrop = new THREE.Color('#bba785');
    const distantHill = new THREE.Color('#68724e');
    const temp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = groundHeightAt(x, z);
      pos.setY(i, y);

      const { distance, width } = distanceToNearestPath(x, z);
      const pathFactor = Math.max(0, 1 - Math.max(0, distance - width * 0.5) / 2.2);
      const radial = Math.hypot(x, z + 15);
      const hillFactor = Math.min(1, Math.max(0, (radial - 32) / 65));
      const patch = seededRand(Math.round(x * 3) * 17 + Math.round(z * 3) * 31);

      temp.copy(oliveMeadow).lerp(earthDry, 0.3 + patch * 0.42);
      temp.lerp(limestoneOutcrop, pathFactor * 0.72 + (y > 2.2 ? 0.16 : 0));
      temp.lerp(distantHill, hillFactor * 0.58);

      colors[i * 3] = temp.r;
      colors[i * 3 + 1] = temp.g;
      colors[i * 3 + 2] = temp.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.02,
    });

    const terrain = new THREE.Mesh(geo, mat);
    terrain.name = 'Dougga Mediterranean hillside';
    terrain.receiveShadow = true;
    terrain.xb = { pointerEvents: 'none' };
    this.add(terrain);

    this.terrainGeo = geo;
    this.terrainMat = mat;
  }

  private buildStonePathways(): void {
    // Ancient Roman paved forum apron + connecting stone flagstones
    const forumApron = new THREE.Mesh(
      new THREE.CylinderGeometry(8.2, 8.6, 0.09, 28),
      this.materials.pavingFlagstone
    );
    forumApron.position.set(0, groundHeightAt(0, -14.2) + 0.03, -14.2);
    forumApron.receiveShadow = true;
    forumApron.xb = { pointerEvents: 'none' };
    this.add(forumApron);
    this.pathMeshes.push(forumApron);

    const slabGeo = new THREE.BoxGeometry(1, 0.07, 1);
    const slabMat = this.materials.pavingFlagstone;

    let totalSlabs = 0;
    const matrices: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();

    for (const seg of PATH_SEGMENTS) {
      const dx = seg.to.x - seg.from.x;
      const dz = seg.to.z - seg.from.z;
      const len = Math.hypot(dx, dz);
      const yaw = Math.atan2(dx, dz);
      const steps = Math.max(4, Math.floor(len / 0.95));

      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const cx = seg.from.x + dx * t;
        const cz = seg.from.z + dz * t;
        const cy = groundHeightAt(cx, cz);

        dummy.position.set(cx, cy + 0.032, cz);
        dummy.rotation.set(0, yaw + (seededRand(i * 19 + totalSlabs) - 0.5) * 0.05, 0);
        dummy.scale.set(
          seg.width * (0.94 + seededRand(i * 7) * 0.1),
          1,
          0.9
        );
        dummy.updateMatrix();
        matrices.push(dummy.matrix.clone());
        totalSlabs++;
      }
    }

    const pathwayInstanced = new THREE.InstancedMesh(slabGeo, slabMat, totalSlabs);
    pathwayInstanced.receiveShadow = true;
    pathwayInstanced.xb = { pointerEvents: 'none' };
    matrices.forEach((m, idx) => pathwayInstanced.setMatrixAt(idx, m));
    pathwayInstanced.instanceMatrix.needsUpdate = true;
    pathwayInstanced.computeBoundingSphere();
    this.add(pathwayInstanced);
    this.instancedDisposables.push({ geometry: slabGeo, material: slabMat });
  }

  private buildSettlementRuins(): void {
    // Surrounding urban structures (porticoes, cisterns, residential blocks) for Dougga urban density
    const ruinsGroup = new THREE.Group();
    ruinsGroup.name = 'Surrounding Thugga settlement remains';
    ruinsGroup.xb = { pointerEvents: 'none' };

    const wallFootprints: Array<{ x: number; z: number; w: number; h: number; d: number; yaw: number }> = [
      // Western forum portico & residential insulae
      { x: -9.5, z: -12, w: 4.5, h: 1.5, d: 0.65, yaw: 0.12 },
      { x: -11.5, z: -15.5, w: 0.65, h: 1.9, d: 5.2, yaw: 0.12 },
      { x: -9.2, z: -5.5, w: 5.0, h: 1.25, d: 0.7, yaw: -0.2 },
      // Eastern civic houses & baths terrace
      { x: 9.8, z: -10.5, w: 4.8, h: 1.4, d: 0.65, yaw: -0.15 },
      { x: 12.2, z: -6.2, w: 0.65, h: 1.65, d: 4.6, yaw: -0.15 },
      { x: 8.6, z: -24.5, w: 5.4, h: 1.7, d: 0.7, yaw: 0.3 },
      // Lower southern settlement walls near Mausoleum
      { x: -24.5, z: -19, w: 4.6, h: 1.35, d: 0.65, yaw: 0.45 },
      { x: -12.5, z: -34.5, w: 5.2, h: 1.2, d: 0.65, yaw: -0.22 },
      // Northern ridge cistern remains behind Capitolium
      { x: -10.5, z: -31, w: 4.2, h: 2.1, d: 0.75, yaw: 0.08 },
      { x: 10.5, z: -32, w: 5.2, h: 1.95, d: 0.75, yaw: -0.18 },
    ];

    const wallGeo = new THREE.BoxGeometry(1, 1, 1);
    const instWalls = new THREE.InstancedMesh(
      wallGeo,
      this.materials.weatheredLimestone,
      wallFootprints.length
    );
    instWalls.castShadow = true;
    instWalls.receiveShadow = true;
    const dummy = new THREE.Object3D();

    wallFootprints.forEach((w, idx) => {
      const y = groundHeightAt(w.x, w.z);
      dummy.position.set(w.x, y + w.h * 0.5 - 0.05, w.z);
      dummy.rotation.set(0, w.yaw, 0);
      dummy.scale.set(w.w, w.h, w.d);
      dummy.updateMatrix();
      instWalls.setMatrixAt(idx, dummy.matrix);
    });
    instWalls.instanceMatrix.needsUpdate = true;
    instWalls.computeBoundingSphere();
    ruinsGroup.add(instWalls);
    this.instancedDisposables.push({ geometry: wallGeo, material: this.materials.weatheredLimestone });

    // Scattered standing colonnade stumps framing the Forum street
    const colGeo = new THREE.CylinderGeometry(0.24, 0.27, 1, 12);
    const colPositions = [
      { x: -5.4, z: -9.5, h: 2.6 },
      { x: -5.4, z: -13.2, h: 1.9 },
      { x: -5.4, z: -16.8, h: 3.1 },
      { x: 5.4, z: -9.5, h: 2.2 },
      { x: 5.4, z: -13.2, h: 2.8 },
      { x: 5.4, z: -16.8, h: 1.6 },
    ];
    const instCols = new THREE.InstancedMesh(colGeo, this.materials.ochreLimestone, colPositions.length);
    instCols.castShadow = true;
    instCols.receiveShadow = true;
    colPositions.forEach((c, idx) => {
      const y = groundHeightAt(c.x, c.z);
      dummy.position.set(c.x, y + c.h * 0.5, c.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, c.h, 1);
      dummy.updateMatrix();
      instCols.setMatrixAt(idx, dummy.matrix);
    });
    instCols.instanceMatrix.needsUpdate = true;
    instCols.computeBoundingSphere();
    ruinsGroup.add(instCols);
    this.instancedDisposables.push({ geometry: colGeo, material: this.materials.ochreLimestone });

    // Byzantine forum perimeter fortification traces (animated in Byzantine period)
    this.byzantineCitadelWalls = new THREE.Group();
    const byzSegments = [
      { x: -7.5, z: -19, w: 0.9, h: 3.4, d: 9.5 },
      { x: 7.5, z: -19, w: 0.9, h: 3.4, d: 9.5 },
      { x: -5.0, z: -14.3, w: 5.2, h: 3.2, d: 0.9 },
      { x: 5.0, z: -14.3, w: 5.2, h: 3.2, d: 0.9 },
    ];
    for (const seg of byzSegments) {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(seg.w, seg.h, seg.d),
        this.materials.byzantineSpolia
      );
      m.position.set(seg.x, groundHeightAt(seg.x, seg.z) + seg.h * 0.5, seg.z);
      m.castShadow = true;
      m.receiveShadow = true;
      this.byzantineCitadelWalls.add(m);
    }
    this.byzantineCitadelWalls.scale.y = 0.001;
    this.byzantineCitadelWalls.visible = false;
    ruinsGroup.add(this.byzantineCitadelWalls);

    // Numidian dry-stone sacred enclosure terrace (animated in Numidian period)
    this.numidianWalls = new THREE.Group();
    const numSegments = [
      { x: -3.8, z: -19.5, w: 0.65, h: 1.5, d: 5.5 },
      { x: 3.8, z: -19.5, w: 0.65, h: 1.5, d: 5.5 },
      { x: 0, z: -22.2, w: 8.2, h: 1.8, d: 0.65 },
    ];
    for (const seg of numSegments) {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(seg.w, seg.h, seg.d),
        this.materials.numidianSandstone
      );
      m.position.set(seg.x, groundHeightAt(seg.x, seg.z) + seg.h * 0.5, seg.z);
      m.castShadow = true;
      m.receiveShadow = true;
      this.numidianWalls.add(m);
    }
    this.numidianWalls.scale.y = 0.001;
    this.numidianWalls.visible = false;
    ruinsGroup.add(this.numidianWalls);

    this.add(ruinsGroup);
  }

  private buildVegetationAndRocks(): void {
    // Composite multi-part instanced Olive Trees (gnarled trunk + main crown + upper silvery-leaf crown)
    const oliveSpots: Array<{ x: number; z: number; s: number }> = [];
    for (let i = 0; i < 42; i++) {
      const angle = (i / 42) * Math.PI * 2 + seededRand(i * 5) * 0.25;
      const radius = 16 + seededRand(i * 11) * 62;
      const x = Math.cos(angle) * radius;
      const z = -16 + Math.sin(angle) * radius;

      // Keep clear of main paved paths, arrival view corridor, and monument footprints
      const { distance, width } = distanceToNearestPath(x, z);
      if (distance < width + 2.6) continue;
      if (Math.hypot(x, z + 23) < 10.5) continue;
      if (Math.hypot(x - 24, z + 19) < 12) continue;
      if (Math.hypot(x + 19, z + 30) < 7.5) continue;
      if (Math.abs(x) < 4.5 && z > -24 && z < 4) continue;

      oliveSpots.push({ x, z, s: 0.85 + seededRand(i * 17) * 0.45 });
    }

    if (oliveSpots.length > 0) {
      const trunkGeo = new THREE.CylinderGeometry(0.16, 0.28, 1.9, 7);
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4b37, roughness: 0.94 });
      const canopyGeo = new THREE.IcosahedronGeometry(1.35, 1);
      const canopyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 });
      const crownGeo = new THREE.IcosahedronGeometry(0.95, 1);
      const crownMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78 });

      const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, oliveSpots.length);
      const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, oliveSpots.length);
      const crowns = new THREE.InstancedMesh(crownGeo, crownMat, oliveSpots.length);

      trunks.castShadow = true;
      canopies.castShadow = true;
      canopies.receiveShadow = true;
      trunks.xb = { pointerEvents: 'none' };
      canopies.xb = { pointerEvents: 'none' };
      crowns.xb = { pointerEvents: 'none' };

      const dummy = new THREE.Object3D();
      const tint = new THREE.Color();

      oliveSpots.forEach((spot, i) => {
        const y = groundHeightAt(spot.x, spot.z);
        const rotY = seededRand(i * 23) * Math.PI * 2;

        dummy.position.set(spot.x, y + 0.9 * spot.s, spot.z);
        dummy.rotation.set((seededRand(i) - 0.5) * 0.14, rotY, (seededRand(i + 3) - 0.5) * 0.14);
        dummy.scale.set(spot.s, spot.s, spot.s);
        dummy.updateMatrix();
        trunks.setMatrixAt(i, dummy.matrix);

        dummy.position.set(spot.x + 0.25 * spot.s, y + 2.25 * spot.s, spot.z);
        dummy.rotation.set(0.08, rotY, 0.06);
        dummy.scale.set(spot.s * 1.15, spot.s * 0.72, spot.s * 1.05);
        dummy.updateMatrix();
        canopies.setMatrixAt(i, dummy.matrix);

        dummy.position.set(spot.x - 0.45 * spot.s, y + 2.6 * spot.s, spot.z + 0.22 * spot.s);
        dummy.scale.set(spot.s * 0.9, spot.s * 0.68, spot.s * 0.88);
        dummy.updateMatrix();
        crowns.setMatrixAt(i, dummy.matrix);

        tint.set('#69784e').offsetHSL((seededRand(i * 31) - 0.5) * 0.04, 0, (seededRand(i * 37) - 0.5) * 0.08);
        canopies.setColorAt(i, tint);
        tint.offsetHSL(0.01, -0.04, 0.07);
        crowns.setColorAt(i, tint);
      });

      trunks.instanceMatrix.needsUpdate = true;
      canopies.instanceMatrix.needsUpdate = true;
      crowns.instanceMatrix.needsUpdate = true;
      if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;
      if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
      trunks.computeBoundingSphere();
      canopies.computeBoundingSphere();
      crowns.computeBoundingSphere();

      this.add(trunks, canopies, crowns);
      this.instancedDisposables.push(
        { geometry: trunkGeo, material: trunkMat },
        { geometry: canopyGeo, material: canopyMat },
        { geometry: crownGeo, material: crownMat }
      );
    }

    // Mediterranean Cypress spires along distant terraces
    const cypressCount = 16;
    const cypTrunkGeo = new THREE.CylinderGeometry(0.12, 0.18, 1.4, 6);
    const cypTrunkMat = new THREE.MeshStandardMaterial({ color: 0x4c3d2d, roughness: 0.94 });
    const cypBodyGeo = new THREE.ConeGeometry(0.85, 6.2, 8);
    const cypBodyMat = new THREE.MeshStandardMaterial({ color: 0x3b4d33, roughness: 0.88 });
    const cypTrunks = new THREE.InstancedMesh(cypTrunkGeo, cypTrunkMat, cypressCount);
    const cypBodies = new THREE.InstancedMesh(cypBodyGeo, cypBodyMat, cypressCount);
    cypTrunks.xb = { pointerEvents: 'none' };
    cypBodies.xb = { pointerEvents: 'none' };

    const dummy = new THREE.Object3D();
    for (let i = 0; i < cypressCount; i++) {
      const angle = (i / cypressCount) * Math.PI * 2 + 0.3;
      const r = 42 + seededRand(i * 41) * 28;
      const x = Math.cos(angle) * r;
      const z = -18 + Math.sin(angle) * r;
      const y = groundHeightAt(x, z);
      const s = 0.88 + seededRand(i * 43) * 0.45;

      dummy.position.set(x, y + 0.7 * s, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      cypTrunks.setMatrixAt(i, dummy.matrix);

      dummy.position.set(x, y + 3.9 * s, z);
      dummy.updateMatrix();
      cypBodies.setMatrixAt(i, dummy.matrix);
    }
    cypTrunks.instanceMatrix.needsUpdate = true;
    cypBodies.instanceMatrix.needsUpdate = true;
    cypTrunks.computeBoundingSphere();
    cypBodies.computeBoundingSphere();
    this.add(cypTrunks, cypBodies);
    this.instancedDisposables.push(
      { geometry: cypTrunkGeo, material: cypTrunkMat },
      { geometry: cypBodyGeo, material: cypBodyMat }
    );

    // Limestone boulders & fallen architectural blocks
    const rockCount = 48;
    const rockGeo = new THREE.DodecahedronGeometry(0.55, 0);
    const rockInst = new THREE.InstancedMesh(rockGeo, this.materials.weatheredLimestone, rockCount);
    rockInst.receiveShadow = true;
    rockInst.xb = { pointerEvents: 'none' };
    for (let i = 0; i < rockCount; i++) {
      const angle = seededRand(i * 53) * Math.PI * 2;
      const r = 8 + seededRand(i * 59) * 52;
      const x = Math.cos(angle) * r;
      const z = -15 + Math.sin(angle) * r;
      const { distance, width } = distanceToNearestPath(x, z);
      const safeX = distance < width + 1.2 ? x + 4.0 : x;
      const y = groundHeightAt(safeX, z);
      dummy.position.set(safeX, y + 0.16, z);
      dummy.rotation.set(seededRand(i) * 1.4, seededRand(i + 2) * 3.1, 0);
      dummy.scale.set(
        0.6 + seededRand(i + 4) * 1.1,
        0.45 + seededRand(i + 5) * 0.5,
        0.6 + seededRand(i + 6) * 0.9
      );
      dummy.updateMatrix();
      rockInst.setMatrixAt(i, dummy.matrix);
    }
    rockInst.instanceMatrix.needsUpdate = true;
    rockInst.computeBoundingSphere();
    this.add(rockInst);
    this.instancedDisposables.push({ geometry: rockGeo, material: this.materials.weatheredLimestone });
  }

  private buildVistaPads(): void {
    for (const vista of VISTAS) {
      const pad = new VistaPad(
        vista.position.x,
        vista.position.z,
        vista.label,
        this.materials.pavingFlagstone,
        () => this.onTeleportVista(vista.id)
      );
      this.add(pad);
    }
  }

  setHistoricalPeriod(period: PeriodId, reconstructionEnabled: boolean): void {
    this.targetPeriod = period;
    this.reconstructionOn = reconstructionEnabled;
    const meta = HISTORICAL_PERIODS.find((p) => p.id === period) ?? HISTORICAL_PERIODS[0];
    this.targetSunElev = meta.sunElevationDeg;
    this.targetFogColor.set(meta.atmosphereTint);
  }

  update(): void {
    const dt = Math.min(xb.getDeltaTime() || 0.016, 0.1);
    const prevElev = this.currentSunElev;
    this.currentSunElev = THREE.MathUtils.damp(this.currentSunElev, this.targetSunElev, 3.2, dt);
    if (Math.abs(prevElev - this.currentSunElev) > 0.01) {
      this.applySunPosition(this.currentSunElev);
    }

    this.currentFogColor.lerp(this.targetFogColor, 1 - Math.exp(-3.0 * dt));
    this.fog.color.copy(this.currentFogColor);
    if (xb.core.scene.background instanceof THREE.Color) {
      xb.core.scene.background.copy(this.currentFogColor);
    }

    const byzTarget = this.targetPeriod === 'byzantine' && this.reconstructionOn ? 1 : 0;
    this.byzantineBuildProgress = THREE.MathUtils.damp(
      this.byzantineBuildProgress,
      byzTarget,
      4.0,
      dt
    );
    this.byzantineCitadelWalls.visible = this.byzantineBuildProgress > 0.02;
    this.byzantineCitadelWalls.scale.y = Math.max(0.001, this.byzantineBuildProgress);

    const numTarget = this.targetPeriod === 'numidian' && this.reconstructionOn ? 1 : 0;
    this.numidianBuildProgress = THREE.MathUtils.damp(
      this.numidianBuildProgress,
      numTarget,
      4.0,
      dt
    );
    this.numidianWalls.visible = this.numidianBuildProgress > 0.02;
    this.numidianWalls.scale.y = Math.max(0.001, this.numidianBuildProgress);
  }

  dispose(): void {
    this.terrainGeo?.dispose();
    this.terrainMat?.dispose();
    this.pmremTarget?.dispose();
    for (const mesh of this.pathMeshes) {
      mesh.geometry.dispose();
    }
    for (const item of this.instancedDisposables) {
      item.geometry.dispose();
    }
  }
}
