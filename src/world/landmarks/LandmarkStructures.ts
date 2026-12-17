import * as THREE from 'three';
import * as xb from 'xrblocks';
import { LANDMARKS, type LandmarkId, type PeriodId } from '../../data/thuggaData';
import type { StoneMaterialSuite } from '../../textures/stoneTextures';
import {
  LANDMARK_PLAN_POSITIONS,
  getLandmarkWorldPosition,
} from '../../utils/terrainMath';

interface AnimatedLayerPart {
  object: THREE.Object3D;
  restY: number;
  hiddenY: number;
  baseScaleY: number;
  getTargetWeight: (period: PeriodId, reconstruction: boolean) => number;
  currentWeight: number;
}

export class InteractiveLandmark extends xb.Script {
  readonly landmarkId: LandmarkId;
  private readonly materials: StoneMaterialSuite;
  private readonly onHoverCallback: (id: LandmarkId | null) => void;
  private readonly onSelectCallback: (id: LandmarkId) => void;
  private readonly onPressStartCallback?: () => void;

  private animatedParts: AnimatedLayerPart[] = [];
  private highlightEdges: THREE.LineSegments[] = [];
  private detailFocusGroup!: THREE.Group;
  private detailFocusRing!: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private detailFocusBox!: THREE.LineSegments;
  private labelCard!: xb.UICard;
  private labelTitle!: xb.UIText;
  private labelSubtitle!: xb.UIText;
  private period: PeriodId = 'present';
  private reconstruction = true;
  private hovered = false;
  private pressing = false;
  private selected = false;
  private detailIndex = 0;

  constructor(
    landmarkId: LandmarkId,
    materials: StoneMaterialSuite,
    onHover: (id: LandmarkId | null) => void,
    onSelect: (id: LandmarkId) => void,
    onPressStart?: () => void
  ) {
    super();
    this.landmarkId = landmarkId;
    this.materials = materials;
    this.onHoverCallback = onHover;
    this.onSelectCallback = onSelect;
    this.onPressStartCallback = onPressStart;

    const pos = getLandmarkWorldPosition(landmarkId);
    const plan = LANDMARK_PLAN_POSITIONS[landmarkId];
    this.position.set(pos.x, pos.y, pos.z);
    this.rotation.y = plan.yaw;
    this.name = LANDMARKS[landmarkId].name;

    this.buildGeometry();
    this.buildBoundaryHighlight();
    this.buildDetailFocusMarker();
    this.buildFloatingLabel();
  }

  private registerAnimatedPart(
    object: THREE.Object3D,
    hiddenY: number,
    getTargetWeight: (period: PeriodId, reconstruction: boolean) => number
  ): void {
    this.animatedParts.push({
      object,
      restY: object.position.y,
      hiddenY,
      baseScaleY: object.scale.y,
      getTargetWeight,
      currentWeight: getTargetWeight(this.period, this.reconstruction),
    });
  }

  private buildGeometry(): void {
    if (this.landmarkId === 'capitolium') {
      this.buildCapitolium();
    } else if (this.landmarkId === 'theatre') {
      this.buildTheatre();
    } else {
      this.buildMausoleum();
    }
  }

  private buildCapitolium(): void {
    // 1. Stepped podium + stairs (always visible)
    const podium = new THREE.Mesh(
      new THREE.BoxGeometry(9.6, 1.35, 13.6),
      this.materials.ochreLimestone
    );
    podium.position.set(0, 0.675, 0);
    podium.castShadow = true;
    podium.receiveShadow = true;
    this.add(podium);

    for (let s = 0; s < 5; s++) {
      const step = new THREE.Mesh(
        new THREE.BoxGeometry(8.2, 0.25, 0.55),
        this.materials.pavingFlagstone
      );
      step.position.set(0, 0.125 + s * 0.25, 7.1 + (4 - s) * 0.5);
      step.receiveShadow = true;
      this.add(step);
    }

    // 2. Standing Roman Cella walls & 6 iconic hexastyle columns (lowered in Numidian)
    const romanStanding = new THREE.Group();
    const cella = new THREE.Mesh(
      new THREE.BoxGeometry(7.2, 5.8, 7.0),
      this.materials.ochreLimestone
    );
    cella.position.set(0, 4.25, -2.5);
    cella.castShadow = true;
    cella.receiveShadow = true;
    romanStanding.add(cella);

    const doorFrame = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 4.1, 0.35),
      this.materials.marbleAccent
    );
    doorFrame.position.set(0, 3.4, 1.05);
    romanStanding.add(doorFrame);

    const doorVoid = new THREE.Mesh(
      new THREE.BoxGeometry(1.9, 3.5, 0.4),
      new THREE.MeshStandardMaterial({ color: 0x261f18, roughness: 0.95 })
    );
    doorVoid.position.set(0, 3.1, 1.07);
    romanStanding.add(doorVoid);

    // 4 front hexastyle columns + 2 return columns
    const colSpots = [
      { x: -3.5, z: 5.5 },
      { x: -1.18, z: 5.5 },
      { x: 1.18, z: 5.5 },
      { x: 3.5, z: 5.5 },
      { x: -3.5, z: 3.2 },
      { x: 3.5, z: 3.2 },
    ];
    for (const c of colSpots) {
      const base = new THREE.Mesh(
        new THREE.BoxGeometry(0.96, 0.36, 0.96),
        this.materials.marbleAccent
      );
      base.position.set(c.x, 1.53, c.z);
      romanStanding.add(base);

      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 0.37, 5.2, 16),
        this.materials.ochreLimestone
      );
      shaft.position.set(c.x, 4.3, c.z);
      shaft.castShadow = true;
      shaft.receiveShadow = true;
      romanStanding.add(shaft);

      const capital = new THREE.Mesh(
        new THREE.CylinderGeometry(0.54, 0.34, 0.65, 12),
        this.materials.marbleAccent
      );
      capital.position.set(c.x, 7.22, c.z);
      capital.castShadow = true;
      romanStanding.add(capital);
    }

    // Architrave + triangular pediment front (surviving in present & roman)
    const architrave = new THREE.Mesh(
      new THREE.BoxGeometry(8.4, 0.72, 1.15),
      this.materials.ochreLimestone
    );
    architrave.position.set(0, 7.88, 5.5);
    architrave.castShadow = true;
    romanStanding.add(architrave);

    const pedimentShape = new THREE.Shape();
    pedimentShape.moveTo(-4.35, 0);
    pedimentShape.lineTo(4.35, 0);
    pedimentShape.lineTo(0, 1.95);
    pedimentShape.closePath();
    const pedimentGeo = new THREE.ExtrudeGeometry(pedimentShape, {
      depth: 0.78,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.06,
      bevelSegments: 2,
    });
    const pediment = new THREE.Mesh(pedimentGeo, this.materials.ochreLimestone);
    pediment.position.set(0, 8.24, 5.12);
    pediment.castShadow = true;
    romanStanding.add(pediment);

    // Recessed tympanum relief panel + bronze apotheosis eagle medallion
    const tympShape = new THREE.Shape();
    tympShape.moveTo(-3.45, 0.22);
    tympShape.lineTo(3.45, 0.22);
    tympShape.lineTo(0, 1.62);
    tympShape.closePath();
    const tympGeo = new THREE.ExtrudeGeometry(tympShape, {
      depth: 0.12,
      bevelEnabled: false,
    });
    const tympanum = new THREE.Mesh(tympGeo, this.materials.weatheredLimestone);
    tympanum.position.set(0, 8.24, 5.84);
    romanStanding.add(tympanum);

    const eagleMedallion = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.32, 0.14, 12),
      this.materials.patinaBronze
    );
    eagleMedallion.rotation.x = Math.PI / 2;
    eagleMedallion.position.set(0, 8.92, 5.95);
    romanStanding.add(eagleMedallion);

    this.add(romanStanding);
    this.registerAnimatedPart(romanStanding, -3.5, (period) =>
      period === 'numidian' ? 0.0 : 1.0
    );

    // 3. Reconstructed Roman full roof & side entablature (active in Roman reconstruction)
    const romanRoof = new THREE.Group();
    const sideBeamL = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.72, 11.8),
      this.materials.ochreLimestone
    );
    sideBeamL.position.set(-3.55, 7.88, -0.3);
    const sideBeamR = sideBeamL.clone();
    sideBeamR.position.x = 3.55;
    romanRoof.add(sideBeamL, sideBeamR);

    const roofPitchL = new THREE.Mesh(
      new THREE.BoxGeometry(5.1, 0.24, 12.2),
      this.materials.terracotta
    );
    roofPitchL.position.set(-2.22, 9.25, -0.3);
    roofPitchL.rotation.z = 0.41;
    roofPitchL.castShadow = true;
    const roofPitchR = roofPitchL.clone();
    roofPitchR.position.x = 2.22;
    roofPitchR.rotation.z = -0.41;
    romanRoof.add(roofPitchL, roofPitchR);

    const ridgeCap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.18, 12.3, 8),
      this.materials.terracotta
    );
    ridgeCap.rotation.x = Math.PI / 2;
    ridgeCap.position.set(0, 10.25, -0.3);
    romanRoof.add(ridgeCap);

    // Gilded bronze frieze accent in Roman peak
    const bronzeCrest = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.32, 0),
      this.materials.patinaBronze
    );
    bronzeCrest.position.set(0, 10.55, 5.55);
    romanRoof.add(bronzeCrest);

    this.add(romanRoof);
    this.registerAnimatedPart(romanRoof, 12.5, (period, recon) =>
      period === 'roman' && recon ? 1.0 : 0.0
    );

    // 4. Byzantine Spolia Defensive Bastion encircling the temple podium
    const byzBastion = new THREE.Group();
    const flankWallL = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 4.4, 15.2),
      this.materials.byzantineSpolia
    );
    flankWallL.position.set(-5.35, 2.2, -0.2);
    flankWallL.castShadow = true;
    const flankWallR = flankWallL.clone();
    flankWallR.position.x = 5.35;
    const rearWall = new THREE.Mesh(
      new THREE.BoxGeometry(11.6, 4.6, 1.05),
      this.materials.byzantineSpolia
    );
    rearWall.position.set(0, 2.3, -7.6);
    rearWall.castShadow = true;
    const watchTower = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 6.2, 2.6),
      this.materials.byzantineSpolia
    );
    watchTower.position.set(-5.6, 3.1, 6.2);
    watchTower.castShadow = true;
    byzBastion.add(flankWallL, flankWallR, rearWall, watchTower);
    this.add(byzBastion);
    this.registerAnimatedPart(byzBastion, -4.5, (period, recon) =>
      period === 'byzantine' && recon ? 1.0 : 0.0
    );
  }

  private buildTheatre(): void {
    // 1. Orchestral paved semicircle & lower cavea (always present except hidden in Numidian)
    const romanTheatreBase = new THREE.Group();
    const orchestra = new THREE.Mesh(
      new THREE.CylinderGeometry(5.6, 5.6, 0.2, 24, 1, false, 0, Math.PI),
      this.materials.pavingFlagstone
    );
    orchestra.rotation.y = -Math.PI / 2;
    orchestra.position.set(0, 0.1, 0);
    orchestra.receiveShadow = true;
    romanTheatreBase.add(orchestra);

    // 9 curved limestone seating tiers
    for (let tier = 0; tier < 9; tier++) {
      const innerR = 5.7 + tier * 0.72;
      const outerR = innerR + 0.68;
      const y = 0.25 + tier * 0.44;
      const shape = new THREE.Shape();
      shape.absarc(0, 0, outerR, 0, Math.PI, false);
      shape.absarc(0, 0, innerR, Math.PI, 0, true);
      shape.closePath();

      const tierGeo = new THREE.ExtrudeGeometry(shape, {
        depth: 0.42,
        bevelEnabled: false,
      });
      tierGeo.rotateX(Math.PI / 2);
      const tierMesh = new THREE.Mesh(tierGeo, this.materials.ochreLimestone);
      tierMesh.position.set(0, y + 0.42, 0);
      tierMesh.castShadow = true;
      tierMesh.receiveShadow = true;
      romanTheatreBase.add(tierMesh);
    }

    // Stage pulpitum wall
    const pulpitum = new THREE.Mesh(
      new THREE.BoxGeometry(14.5, 1.05, 3.1),
      this.materials.weatheredLimestone
    );
    pulpitum.position.set(0, 0.525, 1.85);
    pulpitum.receiveShadow = true;
    pulpitum.castShadow = true;
    romanTheatreBase.add(pulpitum);

    // Surviving re-erected stage columns (present + roman + byzantine)
    const survivingCols = [-5.0, -2.5, 2.5, 5.0];
    for (const cx of survivingCols) {
      const col = new THREE.Mesh(
        new THREE.CylinderGeometry(0.26, 0.3, 4.1, 14),
        this.materials.marbleAccent
      );
      col.position.set(cx, 3.1, 3.0);
      col.castShadow = true;
      romanTheatreBase.add(col);
    }

    this.add(romanTheatreBase);
    this.registerAnimatedPart(romanTheatreBase, -5.0, (period) =>
      period === 'numidian' ? 0.0 : 1.0
    );

    // 2. Full Roman Scaenae Frons two-tier facade + stage roof (active in Roman reconstruction)
    const scaenaeRecon = new THREE.Group();
    const backWall = new THREE.Mesh(
      new THREE.BoxGeometry(15.2, 6.8, 0.85),
      this.materials.ochreLimestone
    );
    backWall.position.set(0, 4.4, 3.6);
    backWall.castShadow = true;
    scaenaeRecon.add(backWall);

    const upperCornice = new THREE.Mesh(
      new THREE.BoxGeometry(15.8, 0.55, 1.45),
      this.materials.marbleAccent
    );
    upperCornice.position.set(0, 7.95, 3.35);
    upperCornice.castShadow = true;
    scaenaeRecon.add(upperCornice);

    const stageRoof = new THREE.Mesh(
      new THREE.BoxGeometry(15.6, 0.25, 3.8),
      this.materials.terracotta
    );
    stageRoof.position.set(0, 8.25, 2.1);
    stageRoof.rotation.x = 0.14;
    stageRoof.castShadow = true;
    scaenaeRecon.add(stageRoof);

    // Upper tier columns
    for (const cx of [-5.0, -2.5, 0, 2.5, 5.0]) {
      const upperCol = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.25, 2.6, 12),
        this.materials.marbleAccent
      );
      upperCol.position.set(cx, 6.45, 3.0);
      scaenaeRecon.add(upperCol);
    }

    this.add(scaenaeRecon);
    this.registerAnimatedPart(scaenaeRecon, 10.5, (period, recon) =>
      period === 'roman' && recon ? 1.0 : 0.0
    );

    // 3. Numidian hillside dry-stone terrace prior to theatre excavation
    const numidianSlope = new THREE.Group();
    const terraceWall = new THREE.Mesh(
      new THREE.BoxGeometry(10.5, 1.6, 1.1),
      this.materials.numidianSandstone
    );
    terraceWall.position.set(0, 0.8, -3.5);
    numidianSlope.add(terraceWall);
    this.add(numidianSlope);
    this.registerAnimatedPart(numidianSlope, -2.0, (period) =>
      period === 'numidian' ? 1.0 : 0.0
    );
  }

  private buildMausoleum(): void {
    // Libyco-Punic Mausoleum of Ateban — 3-stepped crepidoma, lower chamber, engaged pilasters, pyramidal spire
    const baseGroup = new THREE.Group();

    // 3-stepped crepidoma
    for (let s = 0; s < 3; s++) {
      const size = 5.4 - s * 0.55;
      const step = new THREE.Mesh(
        new THREE.BoxGeometry(size, 0.42, size),
        this.materials.numidianSandstone
      );
      step.position.set(0, 0.21 + s * 0.42, 0);
      step.castShadow = true;
      step.receiveShadow = true;
      baseGroup.add(step);
    }

    // Lower chamber podium with false window niche
    const lowerChamber = new THREE.Mesh(
      new THREE.BoxGeometry(3.6, 3.4, 3.6),
      this.materials.numidianSandstone
    );
    lowerChamber.position.set(0, 2.95, 0);
    lowerChamber.castShadow = true;
    lowerChamber.receiveShadow = true;
    baseGroup.add(lowerChamber);

    const falseWindow = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 1.45, 0.16),
      new THREE.MeshStandardMaterial({ color: 0x3b3126, roughness: 0.95 })
    );
    falseWindow.position.set(0, 3.05, 1.82);
    baseGroup.add(falseWindow);

    const midCornice = new THREE.Mesh(
      new THREE.BoxGeometry(4.1, 0.36, 4.1),
      this.materials.ochreLimestone
    );
    midCornice.position.set(0, 4.83, 0);
    midCornice.castShadow = true;
    baseGroup.add(midCornice);

    // Upper pavilion with engaged Aeolic/Ionic corner pilasters
    const upperCore = new THREE.Mesh(
      new THREE.BoxGeometry(2.7, 3.2, 2.7),
      this.materials.numidianSandstone
    );
    upperCore.position.set(0, 6.6, 0);
    upperCore.castShadow = true;
    baseGroup.add(upperCore);

    const cornerOffsets = [
      [-1.32, -1.32],
      [1.32, -1.32],
      [-1.32, 1.32],
      [1.32, 1.32],
    ];
    for (const [cx, cz] of cornerOffsets) {
      const pilaster = new THREE.Mesh(
        new THREE.CylinderGeometry(0.2, 0.24, 3.2, 12),
        this.materials.ochreLimestone
      );
      pilaster.position.set(cx, 6.6, cz);
      pilaster.castShadow = true;
      baseGroup.add(pilaster);
    }

    const upperCornice = new THREE.Mesh(
      new THREE.BoxGeometry(3.35, 0.34, 3.35),
      this.materials.ochreLimestone
    );
    upperCornice.position.set(0, 8.35, 0);
    upperCornice.castShadow = true;
    baseGroup.add(upperCornice);

    // Stepped pyramidal spire
    const spireBase = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 0.55, 2.6),
      this.materials.numidianSandstone
    );
    spireBase.position.set(0, 8.8, 0);
    baseGroup.add(spireBase);

    const pyramid = new THREE.Mesh(
      new THREE.ConeGeometry(1.78, 3.1, 4),
      this.materials.numidianSandstone
    );
    pyramid.rotation.y = Math.PI / 4;
    pyramid.position.set(0, 10.6, 0);
    pyramid.castShadow = true;
    baseGroup.add(pyramid);

    this.add(baseGroup);

    // Peak Numidian sculpted acroteria / finial detail
    const numidianFinial = new THREE.Group();
    const lionPedestal = new THREE.Mesh(
      new THREE.BoxGeometry(0.75, 0.55, 0.75),
      this.materials.ochreLimestone
    );
    lionPedestal.position.set(0, 12.25, 0);
    const bronzeApex = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.28, 0),
      this.materials.patinaBronze
    );
    bronzeApex.position.set(0, 12.75, 0);
    numidianFinial.add(lionPedestal, bronzeApex);
    this.add(numidianFinial);
    this.registerAnimatedPart(numidianFinial, 14.5, (period, recon) =>
      (period === 'numidian' || period === 'roman') && recon ? 1.0 : 0.0
    );
  }

  private buildBoundaryHighlight(): void {
    const dims =
      this.landmarkId === 'capitolium'
        ? { w: 11.4, h: 10.6, d: 15.8, z: 0 }
        : this.landmarkId === 'theatre'
          ? { w: 24.5, h: 8.6, d: 17.5, z: -2.2 }
          : { w: 6.4, h: 12.8, d: 6.4, z: 0 };

    const boxGeo = new THREE.BoxGeometry(dims.w, dims.h, dims.d);
    const edgesGeo = new THREE.EdgesGeometry(boxGeo);
    boxGeo.dispose();

    const lineMat = new THREE.LineBasicMaterial({
      color: 0xe6be74,
      transparent: true,
      opacity: 0.0,
    });
    const frame = new THREE.LineSegments(edgesGeo, lineMat);
    frame.position.set(0, dims.h * 0.5, dims.z);
    frame.xb = { pointerEvents: 'none' };
    this.add(frame);
    this.highlightEdges.push(frame);
  }

  private buildDetailFocusMarker(): void {
    this.detailFocusGroup = new THREE.Group();
    this.detailFocusGroup.visible = false;
    this.detailFocusGroup.xb = { pointerEvents: 'none' };

    this.detailFocusRing = new THREE.Mesh(
      new THREE.RingGeometry(0.68, 0.86, 28),
      new THREE.MeshBasicMaterial({
        color: 0xf6cf7c,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
      })
    );
    this.detailFocusRing.rotation.x = -Math.PI / 2;
    this.detailFocusRing.xb = { pointerEvents: 'none' };

    const markerGeo = new THREE.BoxGeometry(1.5, 1.5, 1.5);
    const markerEdges = new THREE.EdgesGeometry(markerGeo);
    markerGeo.dispose();
    this.detailFocusBox = new THREE.LineSegments(
      markerEdges,
      new THREE.LineBasicMaterial({
        color: 0xf6cf7c,
        transparent: true,
        opacity: 0.72,
      })
    );
    this.detailFocusBox.xb = { pointerEvents: 'none' };

    this.detailFocusGroup.add(this.detailFocusRing, this.detailFocusBox);
    this.add(this.detailFocusGroup);
  }

  private buildFloatingLabel(): void {
    const info = LANDMARKS[this.landmarkId];
    this.labelTitle = new xb.UIText({
      text: info.name,
      pointerEvents: 'none',
      style: {
        fontSize: 34,
        fontWeight: 'bold',
        color: '#f5efe3',
        textAlign: 'center',
      },
    });
    this.labelSubtitle = new xb.UIText({
      text: 'Point or Pinch to Inspect',
      pointerEvents: 'none',
      style: {
        fontSize: 22,
        color: '#dfc085',
        textAlign: 'center',
      },
    });
    this.labelCard = new xb.UICard({
      size: { width: 3.9, height: 'auto' },
      pixelSize: 0.006,
      style: {
        padding: 20,
        gap: 8,
        borderRadius: 18,
        backgroundColor: 'rgba(22, 18, 13, 0.92)',
        borderColor: 'rgba(223, 192, 133, 0.62)',
        borderWidth: 2,
      },
      children: [this.labelTitle, this.labelSubtitle],
    });

    const yHeight =
      this.landmarkId === 'capitolium'
        ? 11.2
        : this.landmarkId === 'theatre'
          ? 8.4
          : 13.8;
    this.labelCard.position.set(0, yHeight, 0);
    this.labelCard.add(new xb.FaceCamera({ mode: 'cylindrical', smoothing: 1 }));
    this.add(this.labelCard);
  }

  setUiScale(scale: number): void {
    this.labelCard.size.width = Number((3.4 * scale).toFixed(2));
    this.labelCard.style.padding = Math.round(20 * scale);
    this.labelCard.style.gap = Math.round(8 * scale);
    this.labelTitle.style.fontSize = Math.round(34 * scale);
    this.labelSubtitle.style.fontSize = Math.round(22 * scale);
  }

  setPeriodState(period: PeriodId, reconstruction: boolean): void {
    this.period = period;
    this.reconstruction = reconstruction;
  }

  setDetailIndex(index: number): void {
    this.detailIndex = index;
    const details = LANDMARKS[this.landmarkId].architecturalDetails;
    const activeDetail = details[index % details.length];
    if (activeDetail?.focusLocal) {
      this.detailFocusGroup.position.set(
        activeDetail.focusLocal.x,
        activeDetail.focusLocal.y,
        activeDetail.focusLocal.z
      );
    }
    this.detailFocusGroup.visible = this.selected && Boolean(activeDetail?.focusLocal);
  }

  setSelectionState(selected: boolean, hovered: boolean): void {
    this.selected = selected;
    this.hovered = hovered;
    this.refreshHighlightAppearance();
    this.setDetailIndex(this.detailIndex);
  }

  private refreshHighlightAppearance(): void {
    const opacity = this.pressing
      ? 0.95
      : this.selected
        ? 0.72
        : this.hovered
          ? 0.52
          : 0.0;
    const colorHex = this.pressing
      ? 0xffe092
      : this.selected
        ? 0xf2cb7d
        : 0xd4b26f;
    for (const edge of this.highlightEdges) {
      const mat = edge.material as THREE.LineBasicMaterial;
      mat.opacity = opacity;
      mat.color.setHex(colorHex);
    }
    if (this.labelSubtitle) {
      this.labelSubtitle.text = this.pressing
        ? 'Release to Open Dossier'
        : this.selected
          ? 'Selected - Active Dossier'
          : this.hovered
            ? 'Pinch or Click to Survey'
            : 'Point or Pinch to Inspect';
    }
  }

  onHoverEnter(event: xb.HoverEvent): void {
    this.hovered = true;
    this.refreshHighlightAppearance();
    this.onHoverCallback(this.landmarkId);
    event.stopPropagation();
  }

  onHoverExit(event: xb.HoverEvent): void {
    if (this.hovered || this.pressing) {
      this.hovered = false;
      this.pressing = false;
      this.refreshHighlightAppearance();
      this.onHoverCallback(null);
    }
    event.stopPropagation();
  }

  onObjectSelectStart(event: xb.SelectEvent): void {
    this.pressing = true;
    this.refreshHighlightAppearance();
    this.onPressStartCallback?.();
    event.stopPropagation();
  }

  onObjectSelectEnd(event: xb.SelectEndEvent): void {
    this.pressing = false;
    this.refreshHighlightAppearance();
    if (event.completed) {
      this.onSelectCallback(this.landmarkId);
    }
    event.stopPropagation();
  }

  update(): void {
    const dt = Math.min(xb.getDeltaTime() || 0.016, 0.1);
    for (const part of this.animatedParts) {
      const target = part.getTargetWeight(this.period, this.reconstruction);
      part.currentWeight = THREE.MathUtils.damp(part.currentWeight, target, 4.2, dt);
      part.object.visible = part.currentWeight > 0.015;
      part.object.position.y = THREE.MathUtils.lerp(
        part.hiddenY,
        part.restY,
        part.currentWeight
      );
      part.object.scale.y = Math.max(0.01, part.baseScaleY * part.currentWeight);
    }

    if (this.detailFocusGroup.visible) {
      const pulse = 1 + Math.sin(xb.getElapsedTime() * 2.8) * 0.08;
      this.detailFocusGroup.scale.setScalar(pulse);
      this.detailFocusBox.rotation.y += dt * 0.55;
    }
  }

  dispose(): void {
    this.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
        obj.geometry?.dispose();
      }
    });
  }
}
