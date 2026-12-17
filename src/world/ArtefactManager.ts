import * as THREE from 'three';
import * as xb from 'xrblocks';
import { ARTEFACTS, type ArtefactId } from '../data/thuggaData';
import {
  createSteleInscriptionTexture,
  type StoneMaterialSuite,
} from '../textures/stoneTextures';
import { getArtefactWorldPosition } from '../utils/terrainMath';

export interface ArtefactManagerCallbacks {
  onInspect: (id: ArtefactId) => void;
  onHover?: (id: ArtefactId | null) => void;
  onGrabChange?: (id: ArtefactId | null) => void;
  onTouchFeedback?: (id: ArtefactId) => void;
}

class ArtefactBeacon extends xb.Script {
  readonly artefactId: ArtefactId;
  private readonly plinthGroup: THREE.Group;
  private readonly modelGroup: THREE.Group;
  private readonly haloRing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private readonly restPosition: THREE.Vector3;
  private readonly callbacks: ArtefactManagerCallbacks;

  private isInspected = false;
  private isDiscovered = false;
  private isHovered = false;
  private isTouched = false;
  private isGrabbed = false;
  private isPressing = false;
  private manualPauseTimer = 0;
  private inspectYaw = 0;
  private inspectPitch = 0;
  private readonly scratchTarget = new THREE.Vector3();

  constructor(
    artefactId: ArtefactId,
    materials: StoneMaterialSuite,
    maxAnisotropy: number,
    callbacks: ArtefactManagerCallbacks
  ) {
    super();
    this.artefactId = artefactId;
    this.callbacks = callbacks;

    const worldPos = getArtefactWorldPosition(artefactId);
    this.restPosition = new THREE.Vector3(worldPos.x, worldPos.y, worldPos.z);
    this.name = ARTEFACTS[artefactId].name;

    // Grounded field plinth + contact shadow
    this.plinthGroup = new THREE.Group();
    this.plinthGroup.position.copy(this.restPosition);

    const contactShadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.54, 20),
      new THREE.MeshBasicMaterial({
        color: 0x16120d,
        transparent: true,
        opacity: 0.36,
        depthWrite: false,
      })
    );
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = 0.015;
    contactShadow.xb = { pointerEvents: 'none' };
    this.plinthGroup.add(contactShadow);

    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.38, 0.68, 12),
      materials.weatheredLimestone
    );
    pedestal.position.y = 0.34;
    pedestal.castShadow = true;
    pedestal.receiveShadow = true;
    this.plinthGroup.add(pedestal);

    this.haloRing = new THREE.Mesh(
      new THREE.RingGeometry(0.38, 0.45, 24),
      new THREE.MeshBasicMaterial({
        color: 0xdfb970,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.55,
      })
    );
    this.haloRing.rotation.x = -Math.PI / 2;
    this.haloRing.position.y = 0.695;
    this.haloRing.xb = { pointerEvents: 'none' };
    this.plinthGroup.add(this.haloRing);
    this.add(this.plinthGroup);

    // Interactive composite 3D artefact with XR manipulation
    this.modelGroup = this.buildArtefactModel(artefactId, materials, maxAnisotropy);
    this.modelGroup.position.set(worldPos.x, worldPos.y + 0.92, worldPos.z);
    this.modelGroup.xb = {
      manipulation: {
        actions: {
          translate: false,
          rotate: { space: 'world' },
          scale: { minScale: 0.75, maxScale: 1.85 },
        },
        handle: { action: xb.ManipulationAction.Rotate },
      },
    };
    this.add(this.modelGroup);
  }

  private buildArtefactModel(
    id: ArtefactId,
    materials: StoneMaterialSuite,
    maxAnisotropy: number
  ): THREE.Group {
    const group = new THREE.Group();
    group.name = `${ARTEFACTS[id].name} mesh`;

    if (id === 'numidian-coin') {
      const disc = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16, 0.16, 0.032, 24),
        materials.patinaBronze
      );
      disc.rotation.x = Math.PI / 2;
      const rim = new THREE.Mesh(
        new THREE.TorusGeometry(0.155, 0.015, 8, 24),
        materials.patinaBronze
      );
      const bust = new THREE.Mesh(
        new THREE.CylinderGeometry(0.065, 0.075, 0.044, 14),
        materials.patinaBronze
      );
      bust.rotation.x = Math.PI / 2;
      group.add(disc, rim, bust);
    } else if (id === 'punic-amphora') {
      const points = [
        new THREE.Vector2(0.01, 0),
        new THREE.Vector2(0.06, 0.08),
        new THREE.Vector2(0.16, 0.28),
        new THREE.Vector2(0.14, 0.44),
        new THREE.Vector2(0.055, 0.56),
        new THREE.Vector2(0.06, 0.68),
        new THREE.Vector2(0.085, 0.72),
      ];
      const body = new THREE.Mesh(
        new THREE.LatheGeometry(points, 18),
        materials.terracotta
      );
      body.position.y = -0.34;
      const handleCurveL = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.06, 0.28, 0),
        new THREE.Vector3(-0.17, 0.25, 0),
        new THREE.Vector3(-0.14, 0.08, 0),
      ]);
      const handleL = new THREE.Mesh(
        new THREE.TubeGeometry(handleCurveL, 10, 0.017, 8, false),
        materials.terracotta
      );
      const handleR = handleL.clone();
      handleR.scale.x = -1;
      group.add(body, handleL, handleR);
    } else if (id === 'corinthian-capital') {
      const collar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.15, 0.14, 0.14, 16),
        materials.ochreLimestone
      );
      collar.position.y = -0.14;
      const bell = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.14, 0.28, 16),
        materials.ochreLimestone
      );
      bell.position.y = 0.05;
      const abacus = new THREE.Mesh(
        new THREE.BoxGeometry(0.46, 0.08, 0.46),
        materials.marbleAccent
      );
      abacus.position.y = 0.21;
      group.add(collar, bell, abacus);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const volute = new THREE.Mesh(
            new THREE.TorusGeometry(0.055, 0.02, 8, 12),
            materials.marbleAccent
          );
          volute.position.set(sx * 0.18, 0.15, sz * 0.18);
          volute.rotation.y = Math.atan2(sx, sz);
          group.add(volute);
        }
      }
    } else if (id === 'bilingual-stele') {
      const tex = createSteleInscriptionTexture(maxAnisotropy);
      const faceMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: tex,
        roughness: 0.82,
        metalness: 0.04,
      });
      const slab = new THREE.Mesh(
        new THREE.BoxGeometry(0.36, 0.46, 0.11),
        [
          materials.weatheredLimestone,
          materials.weatheredLimestone,
          materials.weatheredLimestone,
          materials.weatheredLimestone,
          faceMat,
          materials.weatheredLimestone,
        ]
      );
      const pedimentCap = new THREE.Mesh(
        new THREE.ConeGeometry(0.26, 0.14, 4),
        materials.ochreLimestone
      );
      pedimentCap.rotation.y = Math.PI / 4;
      pedimentCap.position.y = 0.29;
      group.add(slab, pedimentCap);
    } else {
      // Sculpted Winged Victory relief block
      const block = new THREE.Mesh(
        new THREE.BoxGeometry(0.44, 0.34, 0.12),
        materials.ochreLimestone
      );
      const figure = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.08, 0.24, 10),
        materials.marbleAccent
      );
      figure.position.set(0, -0.02, 0.06);
      const wingL = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.08, 0.04),
        materials.marbleAccent
      );
      wingL.position.set(-0.11, 0.06, 0.07);
      wingL.rotation.z = 0.42;
      const wingR = wingL.clone();
      wingR.position.x = 0.11;
      wingR.rotation.z = -0.42;
      group.add(block, figure, wingL, wingR);
    }

    group.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });

    return group;
  }

  getRestPosition(): THREE.Vector3 {
    return this.restPosition;
  }

  private refreshHalo(): void {
    const colorHex =
      this.isGrabbed || this.isTouched
        ? 0x7ae2c2
        : this.isInspected
          ? 0x97d09c
          : this.isPressing || this.isHovered
            ? 0xf7d887
            : this.isDiscovered
              ? 0xa3c48c
              : 0xdfb970;
    this.haloRing.material.color.setHex(colorHex);
    this.haloRing.material.opacity =
      this.isGrabbed || this.isTouched || this.isHovered || this.isInspected
        ? 0.98
        : this.isDiscovered
          ? 0.55
          : 0.72;
  }

  setState(inspected: boolean, discovered: boolean): void {
    const wasInspected = this.isInspected;
    this.isInspected = inspected;
    this.isDiscovered = discovered;
    if (!inspected && wasInspected) {
      this.isGrabbed = false;
      this.modelGroup.rotation.x = 0;
      this.modelGroup.rotation.z = 0;
      this.manualPauseTimer = 0;
    }
    this.refreshHalo();
  }

  setHovered(hovered: boolean): void {
    if (this.isHovered === hovered) return;
    this.isHovered = hovered;
    this.refreshHalo();
  }

  rotateInspection(deltaYaw: number, deltaPitch = 0): void {
    this.inspectYaw += deltaYaw;
    this.inspectPitch += deltaPitch;
    this.manualPauseTimer = 2.4;
  }

  resetOrientation(): void {
    this.inspectYaw = 0;
    this.inspectPitch = 0;
    this.modelGroup.rotation.set(0, 0, 0);
    this.modelGroup.scale.setScalar(1.05);
    this.manualPauseTimer = 1.6;
  }

  onHoverEnter(event: xb.HoverEvent): void {
    this.isHovered = true;
    this.refreshHalo();
    this.callbacks.onHover?.(this.artefactId);
    event.stopPropagation();
  }

  onHoverExit(event: xb.HoverEvent): void {
    if (this.isHovered) {
      this.isHovered = false;
      this.isPressing = false;
      this.refreshHalo();
      this.callbacks.onHover?.(null);
    }
    event.stopPropagation();
  }

  onObjectTouchStart(event: xb.ObjectTouchStartEvent): void {
    this.isTouched = true;
    this.refreshHalo();
    this.callbacks.onTouchFeedback?.(this.artefactId);
    event.stopPropagation();
  }

  onObjectTouchEnd(event: xb.ObjectTouchEvent): void {
    this.isTouched = false;
    this.refreshHalo();
    event.stopPropagation();
  }

  onObjectGrabStart(event: xb.ObjectGrabEvent): void {
    this.isGrabbed = true;
    this.manualPauseTimer = 2.4;
    this.refreshHalo();
    if (!this.isInspected) {
      this.callbacks.onInspect(this.artefactId);
    }
    this.callbacks.onGrabChange?.(this.artefactId);
    event.stopPropagation();
  }

  onObjectGrabEnd(event: xb.ObjectGrabEvent): void {
    this.isGrabbed = false;
    this.manualPauseTimer = 2.0;
    this.refreshHalo();
    this.callbacks.onGrabChange?.(null);
    event.stopPropagation();
  }

  onObjectManipulate(event: xb.ManipulationEvent): void {
    if (event.phase === 'start' || event.phase === 'update') {
      this.manualPauseTimer = 2.6;
    }
    event.stopPropagation();
  }

  onObjectSelectStart(event: xb.SelectEvent): void {
    this.isPressing = true;
    this.refreshHalo();
    event.stopPropagation();
  }

  onObjectSelectEnd(event: xb.SelectEndEvent): void {
    this.isPressing = false;
    this.refreshHalo();
    if (event.completed && !this.isInspected) {
      this.callbacks.onInspect(this.artefactId);
    }
    event.stopPropagation();
  }

  stepAnimation(inspectionAnchorWorld: THREE.Vector3): void {
    const dt = Math.min(xb.getDeltaTime() || 0.016, 0.1);
    if (this.manualPauseTimer > 0) {
      this.manualPauseTimer = Math.max(0, this.manualPauseTimer - dt);
    }

    if (this.isInspected) {
      this.modelGroup.position.lerp(inspectionAnchorWorld, 1 - Math.exp(-8 * dt));
      if (!xb.user.isManipulating(this.modelGroup) && !this.isGrabbed) {
        const autoSpin = this.manualPauseTimer > 0 ? 0 : dt * 0.35;
        if (autoSpin !== 0 || this.inspectYaw !== 0) {
          this.modelGroup.rotation.y += autoSpin + this.inspectYaw;
        }
        if (this.inspectPitch !== 0) {
          this.modelGroup.rotation.x = THREE.MathUtils.clamp(
            this.modelGroup.rotation.x + this.inspectPitch,
            -1.45,
            1.45
          );
        }
        this.inspectYaw = 0;
        this.inspectPitch = 0;
      }
      const targetScale = this.isGrabbed || this.isTouched ? 1.14 : 1.05;
      if (!xb.user.isManipulating(this.modelGroup)) {
        this.modelGroup.scale.setScalar(
          THREE.MathUtils.damp(this.modelGroup.scale.x, targetScale, 7, dt)
        );
      }
    } else {
      const bob = Math.sin(xb.getElapsedTime() * 1.6 + this.restPosition.x) * 0.04;
      this.scratchTarget.set(
        this.restPosition.x,
        this.restPosition.y + 0.94 + bob,
        this.restPosition.z
      );
      this.modelGroup.position.lerp(this.scratchTarget, 1 - Math.exp(-6 * dt));
      if (!xb.user.isManipulating(this.modelGroup)) {
        this.modelGroup.rotation.y += dt * (this.isHovered || this.isTouched ? 0.9 : 0.28);
        this.modelGroup.rotation.x = THREE.MathUtils.damp(
          this.modelGroup.rotation.x,
          0,
          6,
          dt
        );
      }
      const targetScale =
        this.isTouched || this.isPressing ? 1.24 : this.isHovered ? 1.15 : 1.0;
      this.modelGroup.scale.setScalar(
        THREE.MathUtils.damp(this.modelGroup.scale.x, targetScale, 7, dt)
      );
    }
  }

  dispose(): void {
    this.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry?.dispose();
      }
    });
  }
}

export class ArtefactManager extends xb.Script {
  private readonly beacons = new Map<ArtefactId, ArtefactBeacon>();
  private readonly inspectionWorldPos = new THREE.Vector3();
  private readonly cameraOffset = new THREE.Vector3(-0.04, 0.02, -1.05);

  constructor(
    materials: StoneMaterialSuite,
    maxAnisotropy: number,
    callbacks: ArtefactManagerCallbacks
  ) {
    super();
    const ids = Object.keys(ARTEFACTS) as ArtefactId[];
    for (const id of ids) {
      const beacon = new ArtefactBeacon(id, materials, maxAnisotropy, callbacks);
      this.beacons.set(id, beacon);
      this.add(beacon);
    }
  }

  syncState(
    inspectedId: ArtefactId | null,
    discovered: readonly ArtefactId[],
    hoveredId: ArtefactId | null = null
  ): void {
    const discoveredSet = new Set(discovered);
    for (const [id, beacon] of this.beacons.entries()) {
      beacon.setState(id === inspectedId, discoveredSet.has(id));
      beacon.setHovered(id === hoveredId);
    }
  }

  rotateInspected(id: ArtefactId, deltaYaw: number, deltaPitch = 0): void {
    this.beacons.get(id)?.rotateInspection(deltaYaw, deltaPitch);
  }

  resetInspectedOrientation(id: ArtefactId): void {
    this.beacons.get(id)?.resetOrientation();
  }

  getNearestArtefactId(position: THREE.Vector3, excludeDiscovered = false, discovered: readonly ArtefactId[] = []): ArtefactId | null {
    const discoveredSet = new Set(discovered);
    let bestId: ArtefactId | null = null;
    let bestDist = Infinity;
    for (const [id, beacon] of this.beacons.entries()) {
      if (excludeDiscovered && discoveredSet.has(id)) continue;
      const d = position.distanceToSquared(beacon.getRestPosition());
      if (d < bestDist) {
        bestDist = d;
        bestId = id;
      }
    }
    if (bestId) return bestId;
    if (excludeDiscovered) {
      return this.getNearestArtefactId(position, false, discovered);
    }
    return null;
  }

  update(): void {
    const camera = xb.core.camera;
    if (camera) {
      this.inspectionWorldPos.copy(this.cameraOffset).applyMatrix4(camera.matrixWorld);
    }
    for (const beacon of this.beacons.values()) {
      beacon.stepAnimation(this.inspectionWorldPos);
    }
  }
}

