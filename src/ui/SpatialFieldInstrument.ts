import * as THREE from 'three';
import * as xb from 'xrblocks';
import {
  ARTEFACTS,
  HISTORICAL_PERIODS,
  LANDMARKS,
  VISTAS,
  type ArtefactId,
  type LandmarkId,
  type PeriodId,
} from '../data/thuggaData';
import {
  UI_SIZE_PRESETS,
  type ExplorationSnapshot,
  type UiSizePreset,
} from '../state/explorationState';
import {
  ARTEFACT_PLAN_POSITIONS,
  LANDMARK_PLAN_POSITIONS,
  PATH_SEGMENTS,
  worldToMiniMapCoords,
} from '../utils/terrainMath';
import type { SpatialInstrumentCallbacks } from './instrumentTypes';

const MINI_MAP_W = 460;
const MINI_MAP_H = 228;

const ARTEFACT_SHORT_NAMES: Record<ArtefactId, string> = {
  'numidian-coin': 'Numidian Coin',
  'punic-amphora': 'Punic Amphora',
  'corinthian-capital': 'Corinthian Cap.',
  'bilingual-stele': 'Bilingual Stele',
  'victory-relief': 'Victory Relief',
};

const ACTIVE_BTN_BG = '#8a5d19';
const ACTIVE_BTN_BORDER = '#f3cf83';
const ACTIVE_BTN_TEXT = '#fff9ee';

type ScaledNumericKey = 'height' | 'padding' | 'gap' | 'fontSize' | 'borderRadius' | 'width';

interface ScaledStyleEntry {
  element: xb.UIElement;
  base: Partial<Record<ScaledNumericKey, number>>;
}

interface CardSpec {
  card: xb.UICard;
  baseWidth: number;
  offset: THREE.Vector3;
}

/**
 * Native XR Blocks Spatial UI rendered in physical meters via `xb.UICard` +
 * `FollowHead` + `FaceCamera`. Active in WebXR headset sessions or when XR
 * Spatial HUD preview is toggled on from desktop Settings.
 */
export class SpatialFieldInstrument extends xb.Script {
  private readonly callbacks: SpatialInstrumentCallbacks;
  private readonly scaledEntries: ScaledStyleEntry[] = [];
  private readonly cardSpecs: CardSpec[] = [];
  private readonly cardSpecMap = new Map<xb.UICard, CardSpec>();

  private spatialActive = false;

  // XR Spatial Header Card
  private headerCard!: xb.UICard;
  private periodBadgeText!: xb.UIText;
  private progressText!: xb.UIText;
  private interactionStatusText!: xb.UIText;

  // XR Toast Notification Card
  private toastCard!: xb.UICard;
  private toastText!: xb.UIText;
  private toastTimer = 0;

  // XR Bottom Spatial Navigation Dock Card
  private dockCard!: xb.UICard;
  private timelineBtn!: xb.UIButton;
  private mapBtn!: xb.UIButton;
  private collectionBtn!: xb.UIButton;
  private guideBtn!: xb.UIButton;
  private settingsBtn!: xb.UIButton;
  private dockLandmarkButtons = new Map<LandmarkId, xb.UIButton>();

  // XR Timeline Card
  private timelineCard!: xb.UICard;
  private periodButtons = new Map<PeriodId, xb.UIButton>();
  private periodDescText!: xb.UIText;
  private periodDisclaimerText!: xb.UIText;

  // XR Settings Card
  private settingsCard!: xb.UICard;
  private uiSizeButtons = new Map<UiSizePreset, xb.UIButton>();
  private settingsSizeStatusText!: xb.UIText;
  private settingsReconBtn!: xb.UIButton;

  // XR Landmark Dossier Card
  private landmarkCard!: xb.UICard;
  private landmarkNameText!: xb.UIText;
  private landmarkEraText!: xb.UIText;
  private landmarkSummaryText!: xb.UIText;
  private landmarkEvidenceText!: xb.UIText;
  private landmarkDetailText!: xb.UIText;
  private reconButton!: xb.UIButton;
  private currentLandmarkId: LandmarkId | null = null;

  // XR Artefact Collection & Inspect Card
  private collectionCard!: xb.UICard;
  private collectionStatusText!: xb.UIText;
  private artefactRowButtons = new Map<ArtefactId, xb.UIButton>();
  private inspectBox!: xb.UIPanel;
  private inspectTitleText!: xb.UIText;
  private inspectMetaText!: xb.UIText;
  private inspectBodyText!: xb.UIText;
  private currentArtefactId: ArtefactId | null = null;

  // XR Dougga Ridge Map Card
  private mapCard!: xb.UICard;
  private mapCanvas!: HTMLCanvasElement;
  private mapCtx!: CanvasRenderingContext2D;
  private mapTexture!: THREE.CanvasTexture;
  private lastMapDrawTime = 0;

  // XR AI Archaeologist Card
  private guideCard!: xb.UICard;
  private guideContextText!: xb.UIText;
  private guideInput!: xb.UITextInput;
  private guideAskBtn!: xb.UIButton;
  private guideResponseText!: xb.UIText;
  private isAskingGuide = false;

  private lastSnap: ExplorationSnapshot | null = null;
  private currentUiSize: UiSizePreset = 'large';
  private readonly tempDir = new THREE.Vector3();

  constructor(callbacks: SpatialInstrumentCallbacks) {
    super();
    this.callbacks = callbacks;
    this.configureTheme();

    this.buildHeaderCard();
    this.buildToastCard();
    this.buildDockCard();
    this.buildTimelineCard();
    this.buildSettingsCard();
    this.buildLandmarkCard();
    this.buildCollectionCard();
    this.buildMiniMapCard();
    this.buildGuideCard();

    this.applyUiSize('large');
    this.setSpatialUiActive(false);
  }

  private configureTheme(): void {
    xb.ui.setTheme({
      borderRadius: 22,
      colors: {
        surface: 'rgba(20, 16, 12, 0.94)',
        raisedSurface: 'rgba(42, 35, 27, 0.96)',
        primary: '#c9a059',
        primaryText: '#fff9ee',
        text: '#f5efe3',
        secondaryText: '#d6c8b0',
        outline: 'rgba(223, 192, 133, 0.45)',
        disabledSurface: 'rgba(64, 58, 49, 0.55)',
        disabledText: 'rgba(203, 189, 165, 0.55)',
      },
    });
  }

  private trackScale<T extends xb.UIElement>(
    element: T,
    base: Partial<Record<ScaledNumericKey, number>>
  ): T {
    this.scaledEntries.push({ element, base });
    return element;
  }

  private registerSpatialCard(
    card: xb.UICard,
    baseWidth: number,
    offset: THREE.Vector3,
    faceMode: 'capsule' | 'spherical' = 'capsule'
  ): void {
    card.add(
      new xb.FollowHead({ offset: offset.clone(), smoothing: 0.24 }),
      new xb.FaceCamera({ mode: faceMode, smoothing: 0.3 })
    );
    const spec: CardSpec = { card, baseWidth, offset };
    this.cardSpecs.push(spec);
    this.cardSpecMap.set(card, spec);
    this.add(card);
  }

  private buildHeaderCard(): void {
    const titleText = this.trackScale(
      new xb.UIText({
        text: 'THUGGA - ANCIENT DOUGGA',
        pointerEvents: 'none',
        style: { fontSize: 30, fontWeight: 'bold', color: '#fcf7ee' },
      }),
      { fontSize: 30 }
    );
    this.periodBadgeText = this.trackScale(
      new xb.UIText({
        text: 'Present-day Dougga | Archaeological Survey',
        pointerEvents: 'none',
        style: { fontSize: 24, color: '#e5c68a' },
      }),
      { fontSize: 24 }
    );
    this.progressText = this.trackScale(
      new xb.UIText({
        text: 'Landmarks 0/3 | Artefacts 0/5 | 0%',
        pointerEvents: 'none',
        style: { fontSize: 22, color: '#e6dcc9' },
      }),
      { fontSize: 22 }
    );
    this.interactionStatusText = this.trackScale(
      new xb.UIText({
        text: 'Hands: Pinch select, Point highlight, Grab rotate, Open-palm timeline',
        pointerEvents: 'none',
        style: { fontSize: 21, color: '#c2d4bd' },
      }),
      { fontSize: 21 }
    );

    this.headerCard = this.trackScale(
      new xb.UICard({
        size: { width: 0.90, height: 'auto' },
        manipulation: true,
        edge: true,
        visible: false,
        style: {
          flexDirection: 'column',
          gap: 8,
          padding: 20,
          borderRadius: 22,
          borderWidth: 2,
          borderColor: 'rgba(223, 192, 133, 0.52)',
          backgroundColor: 'rgba(20, 16, 12, 0.94)',
        },
        children: [
          titleText,
          this.periodBadgeText,
          this.progressText,
          this.interactionStatusText,
        ],
      }),
      { gap: 8, padding: 20, borderRadius: 22 }
    );
    this.headerCard.name = 'XR Survey Header Card';
    this.registerSpatialCard(this.headerCard, 0.88, new THREE.Vector3(0, 0.54, -1.62));
  }

  private buildToastCard(): void {
    this.toastText = this.trackScale(
      new xb.UIText({
        text: 'Survey initialized',
        pointerEvents: 'none',
        style: {
          fontSize: 25,
          fontWeight: 'bold',
          color: '#faf4e8',
          textAlign: 'center',
        },
      }),
      { fontSize: 25 }
    );
    this.toastCard = this.trackScale(
      new xb.UICard({
        size: { width: 0.78, height: 'auto' },
        pointerEvents: 'none',
        visible: false,
        style: {
          padding: 16,
          borderRadius: 20,
          borderWidth: 2,
          borderColor: 'rgba(223, 192, 133, 0.62)',
          backgroundColor: 'rgba(28, 23, 17, 0.96)',
        },
        children: [this.toastText],
      }),
      { padding: 16, borderRadius: 20 }
    );
    this.toastCard.name = 'XR Notification Card';
    this.registerSpatialCard(this.toastCard, 0.78, new THREE.Vector3(0, 0.78, -1.60), 'spherical');
  }

  private buildDockCard(): void {
    this.timelineBtn = this.makeSpatialBtn('Timeline', 'history', 58, 25, () =>
      this.callbacks.onTogglePanel('timeline')
    );
    this.mapBtn = this.makeSpatialBtn('Map', 'map', 58, 25, () =>
      this.callbacks.onTogglePanel('map')
    );
    this.collectionBtn = this.makeSpatialBtn('Artefacts', 'museum', 58, 25, () =>
      this.callbacks.onTogglePanel('collection')
    );
    this.guideBtn = this.makeSpatialBtn('AI Guide', 'auto_stories', 58, 25, () =>
      this.callbacks.onTogglePanel('guide')
    );
    this.settingsBtn = this.makeSpatialBtn('Settings', 'tune', 58, 25, () =>
      this.callbacks.onTogglePanel('settings')
    );

    const primaryRow = this.trackScale(
      new xb.UIPanel({
        style: { width: '100%', flexDirection: 'row', gap: 12, alignItems: 'center' },
        children: [
          this.timelineBtn,
          this.mapBtn,
          this.collectionBtn,
          this.guideBtn,
          this.settingsBtn,
        ],
      }),
      { gap: 12 }
    );

    const landmarkDefs: Array<{ id: LandmarkId; label: string; icon: string }> = [
      { id: 'capitolium', label: 'Capitolium', icon: 'account_balance' },
      { id: 'theatre', label: 'Theatre', icon: 'stadium' },
      { id: 'mausoleum', label: 'Mausoleum', icon: 'temple_hindu' },
    ];
    const landmarkBtns = landmarkDefs.map((def) => {
      const btn = this.makeSpatialBtn(def.label, def.icon, 54, 24, () => {
        this.callbacks.onVisitVista(def.id);
        this.callbacks.onSelectLandmark(def.id);
      });
      this.dockLandmarkButtons.set(def.id, btn);
      return btn;
    });

    const landmarkRow = this.trackScale(
      new xb.UIPanel({
        style: { width: '100%', flexDirection: 'row', gap: 12, alignItems: 'center' },
        children: [
          ...landmarkBtns,
          this.trackScale(
            new xb.UIExitButton({
              label: 'Exit XR',
              style: {
                position: 'relative',
                top: 0,
                left: 0,
                width: 140,
                height: 54,
                paddingLeft: 0,
                paddingRight: 0,
                borderRadius: 16,
                fontSize: 22,
              },
            }),
            { width: 140, height: 54, fontSize: 22 }
          ),
        ],
      }),
      { gap: 12 }
    );

    this.dockCard = this.trackScale(
      new xb.UICard({
        size: { width: 1.12, height: 'auto' },
        manipulation: true,
        edge: true,
        visible: false,
        style: {
          flexDirection: 'column',
          gap: 12,
          padding: 18,
          borderRadius: 24,
          borderWidth: 2,
          borderColor: 'rgba(223, 192, 133, 0.52)',
          backgroundColor: 'rgba(20, 16, 12, 0.94)',
        },
        children: [primaryRow, landmarkRow],
      }),
      { gap: 12, padding: 18, borderRadius: 24 }
    );
    this.dockCard.name = 'XR Navigation Dock Card';
    this.registerSpatialCard(this.dockCard, 1.08, new THREE.Vector3(0, -0.46, -1.52));
  }

  private buildTimelineCard(): void {
    const headerRow = this.createCardHeader('Historical Layers - Timeline', () =>
      this.callbacks.onTogglePanel('timeline')
    );

    const periodRow = this.trackScale(
      new xb.UIPanel({
        style: { width: '100%', flexDirection: 'row', gap: 12 },
        children: HISTORICAL_PERIODS.map((p) => {
          const btn = this.makeSpatialBtn(p.shortLabel, undefined, 56, 25, () =>
            this.callbacks.onSelectPeriod(p.id)
          );
          this.periodButtons.set(p.id, btn);
          return btn;
        }),
      }),
      { gap: 12 }
    );

    this.periodDescText = this.trackScale(
      new xb.UIText({
        text: HISTORICAL_PERIODS[0].summary,
        pointerEvents: 'none',
        style: { fontSize: 24, lineHeight: 1.35, color: '#f5efe3' },
      }),
      { fontSize: 24 }
    );
    this.periodDisclaimerText = this.trackScale(
      new xb.UIText({
        text: HISTORICAL_PERIODS[0].interpretationNotice,
        pointerEvents: 'none',
        style: { fontSize: 22, lineHeight: 1.32, color: '#e5c68a' },
      }),
      { fontSize: 22 }
    );

    this.timelineCard = this.trackScale(
      new xb.UICard({
        size: { width: 1.04, height: 'auto' },
        manipulation: true,
        edge: true,
        visible: false,
        style: {
          flexDirection: 'column',
          gap: 14,
          padding: 20,
          borderRadius: 24,
          borderWidth: 2,
          borderColor: 'rgba(223, 192, 133, 0.55)',
          backgroundColor: 'rgba(20, 16, 12, 0.96)',
        },
        children: [headerRow, periodRow, this.periodDescText, this.periodDisclaimerText],
      }),
      { gap: 14, padding: 20, borderRadius: 24 }
    );
    this.timelineCard.name = 'XR Historical Timeline Card';
    this.registerSpatialCard(this.timelineCard, 0.90, new THREE.Vector3(0, -0.18, -1.56));
  }

  private buildSettingsCard(): void {
    const headerRow = this.createCardHeader('Field Settings - UI Size & View', () =>
      this.callbacks.onTogglePanel('settings')
    );
    const sectionTitle = this.trackScale(
      new xb.UIText({
        text: 'Spatial Panel & Text Scale',
        pointerEvents: 'none',
        style: { fontSize: 25, fontWeight: 'bold', color: '#f5efe3' },
      }),
      { fontSize: 25 }
    );

    const sizeRow = this.trackScale(
      new xb.UIPanel({
        style: { width: '100%', flexDirection: 'row', gap: 12 },
        children: UI_SIZE_PRESETS.map((preset) => {
          const btn = this.makeSpatialBtn(preset.label, undefined, 58, 25, () =>
            this.callbacks.onSetUiSize(preset.id)
          );
          this.uiSizeButtons.set(preset.id, btn);
          return btn;
        }),
      }),
      { gap: 12 }
    );

    this.settingsSizeStatusText = this.trackScale(
      new xb.UIText({
        text: 'Active: Large',
        pointerEvents: 'none',
        style: { fontSize: 23, lineHeight: 1.35, color: '#e5c68a' },
      }),
      { fontSize: 23 }
    );

    this.settingsReconBtn = this.makeSpatialBtn('Interpretation: On', 'layers', 56, 24, () =>
      this.callbacks.onToggleReconstruction()
    );
    const arrivalBtn = this.makeSpatialBtn('Arrival Vista', 'home', 56, 24, () =>
      this.callbacks.onVisitVista('arrival')
    );

    const actionsRow = this.trackScale(
      new xb.UIPanel({
        style: { width: '100%', flexDirection: 'row', gap: 12 },
        children: [this.settingsReconBtn, arrivalBtn],
      }),
      { gap: 12 }
    );

    this.settingsCard = this.trackScale(
      new xb.UICard({
        size: { width: 0.92, height: 'auto' },
        manipulation: true,
        edge: true,
        visible: false,
        style: {
          flexDirection: 'column',
          gap: 14,
          padding: 20,
          borderRadius: 24,
          borderWidth: 2,
          borderColor: 'rgba(223, 192, 133, 0.55)',
          backgroundColor: 'rgba(20, 16, 12, 0.96)',
        },
        children: [
          headerRow,
          sectionTitle,
          sizeRow,
          this.settingsSizeStatusText,
          actionsRow,
        ],
      }),
      { gap: 14, padding: 20, borderRadius: 24 }
    );
    this.settingsCard.name = 'XR Field Settings Card';
    this.registerSpatialCard(this.settingsCard, 0.90, new THREE.Vector3(0, -0.06, -1.56));
  }

  private buildLandmarkCard(): void {
    this.landmarkNameText = this.trackScale(
      new xb.UIText({
        text: 'The Capitolium',
        pointerEvents: 'none',
        style: { fontSize: 32, fontWeight: 'bold', color: '#fcf7ee' },
      }),
      { fontSize: 32 }
    );
    this.landmarkEraText = this.trackScale(
      new xb.UIText({
        text: '166-167 CE',
        pointerEvents: 'none',
        style: { fontSize: 22, color: '#e5c68a' },
      }),
      { fontSize: 22 }
    );
    this.landmarkSummaryText = this.trackScale(
      new xb.UIText({
        text: '',
        pointerEvents: 'none',
        style: { fontSize: 23, lineHeight: 1.34, color: '#f5efe3' },
      }),
      { fontSize: 23 }
    );
    this.landmarkEvidenceText = this.trackScale(
      new xb.UIText({
        text: '',
        pointerEvents: 'none',
        style: {
          fontSize: 21,
          lineHeight: 1.32,
          color: '#d6c8b0',
          padding: 14,
          backgroundColor: 'rgba(255, 255, 255, 0.06)',
          borderRadius: 14,
        },
      }),
      { fontSize: 21, padding: 14, borderRadius: 14 }
    );
    this.landmarkDetailText = this.trackScale(
      new xb.UIText({
        text: '',
        pointerEvents: 'none',
        style: {
          fontSize: 21,
          lineHeight: 1.32,
          color: '#f0ddb6',
          padding: 14,
          backgroundColor: 'rgba(201, 160, 89, 0.14)',
          borderRadius: 14,
        },
      }),
      { fontSize: 21, padding: 14, borderRadius: 14 }
    );

    this.reconButton = this.makeSpatialBtn('Interpretation: On', 'layers', 54, 22, () =>
      this.callbacks.onToggleReconstruction()
    );
    const cycleDetailBtn = this.makeSpatialBtn('Next Detail', 'architecture', 54, 22, () =>
      this.callbacks.onCycleLandmarkDetail()
    );
    const closeBtn = this.makeSpatialBtn('Close Dossier', 'close', 52, 22, () =>
      this.callbacks.onSelectLandmark(null)
    );

    const cardBtnRow = this.trackScale(
      new xb.UIPanel({
        style: { width: '100%', flexDirection: 'row', gap: 12 },
        children: [this.reconButton, cycleDetailBtn],
      }),
      { gap: 12 }
    );

    this.landmarkCard = this.trackScale(
      new xb.UICard({
        size: { width: 0.90, height: 'auto' },
        manipulation: true,
        edge: true,
        visible: false,
        style: {
          flexDirection: 'column',
          gap: 12,
          padding: 20,
          borderRadius: 24,
          backgroundColor: 'rgba(20, 16, 12, 0.96)',
          borderColor: 'rgba(223, 192, 133, 0.55)',
          borderWidth: 2,
        },
        children: [
          this.landmarkNameText,
          this.landmarkEraText,
          this.landmarkSummaryText,
          this.landmarkEvidenceText,
          this.landmarkDetailText,
          cardBtnRow,
          closeBtn,
        ],
      }),
      { gap: 12, padding: 20, borderRadius: 24 }
    );
    this.landmarkCard.name = 'XR Landmark Dossier Card';
    this.registerSpatialCard(this.landmarkCard, 0.88, new THREE.Vector3(-0.98, 0.04, -1.58));
  }

  private buildCollectionCard(): void {
    const headerRow = this.createCardHeader('Field Collection', () =>
      this.callbacks.onTogglePanel('collection')
    );

    this.collectionStatusText = this.trackScale(
      new xb.UIText({
        text: 'Discovered 0 of 5 field artefacts',
        pointerEvents: 'none',
        style: { fontSize: 22, color: '#e5c68a' },
      }),
      { fontSize: 22 }
    );

    const artefactIds = Object.keys(ARTEFACTS) as ArtefactId[];
    const rows: THREE.Object3D[] = [];
    for (let i = 0; i < artefactIds.length; i += 2) {
      const pair = artefactIds.slice(i, i + 2);
      const rowBtns = pair.map((id) => {
        const btn = this.makeSpatialBtn(`[ ] ${ARTEFACT_SHORT_NAMES[id]}`, undefined, 52, 22, () =>
          this.callbacks.onInspectArtefact(id)
        );
        this.artefactRowButtons.set(id, btn);
        return btn;
      });
      rows.push(
        this.trackScale(
          new xb.UIPanel({
            style: { width: '100%', flexDirection: 'row', gap: 10 },
            children: rowBtns,
          }),
          { gap: 10 }
        )
      );
    }

    this.inspectTitleText = this.trackScale(
      new xb.UIText({
        text: '',
        pointerEvents: 'none',
        style: { fontSize: 26, fontWeight: 'bold', color: '#fcf7ee' },
      }),
      { fontSize: 26 }
    );
    this.inspectMetaText = this.trackScale(
      new xb.UIText({
        text: '',
        pointerEvents: 'none',
        style: { fontSize: 21, color: '#e5c68a' },
      }),
      { fontSize: 21 }
    );
    this.inspectBodyText = this.trackScale(
      new xb.UIText({
        text: '',
        pointerEvents: 'none',
        style: { fontSize: 21, lineHeight: 1.32, color: '#efe5d3' },
      }),
      { fontSize: 21 }
    );

    const rotateLeftBtn = this.makeSpatialBtn('Rot L', undefined, 50, 21, () => {
      if (this.currentArtefactId) this.callbacks.onRotateArtefact(this.currentArtefactId, -0.65, 0);
    });
    const rotateRightBtn = this.makeSpatialBtn('Rot R', undefined, 50, 21, () => {
      if (this.currentArtefactId) this.callbacks.onRotateArtefact(this.currentArtefactId, 0.65, 0);
    });
    const tiltUpBtn = this.makeSpatialBtn('Tilt U', undefined, 50, 21, () => {
      if (this.currentArtefactId) this.callbacks.onRotateArtefact(this.currentArtefactId, 0, -0.42);
    });
    const tiltDownBtn = this.makeSpatialBtn('Tilt D', undefined, 50, 21, () => {
      if (this.currentArtefactId) this.callbacks.onRotateArtefact(this.currentArtefactId, 0, 0.42);
    });
    const resetPoseBtn = this.makeSpatialBtn('Reset Pose', undefined, 52, 22, () => {
      if (this.currentArtefactId) this.callbacks.onResetArtefactPose(this.currentArtefactId);
    });
    const returnArtefactBtn = this.makeSpatialBtn('Return', undefined, 52, 22, () =>
      this.callbacks.onInspectArtefact(null)
    );

    // Crucial: both visible=false AND display='none' prevent UIKit text leakage when closed
    this.inspectBox = this.trackScale(
      new xb.UIPanel({
        visible: false,
        style: {
          display: 'none',
          width: '100%',
          padding: 14,
          gap: 10,
          flexDirection: 'column',
          borderRadius: 16,
          backgroundColor: 'rgba(255, 255, 255, 0.06)',
        },
        children: [
          this.inspectTitleText,
          this.inspectMetaText,
          this.inspectBodyText,
          this.trackScale(
            new xb.UIPanel({
              style: { width: '100%', flexDirection: 'row', gap: 8 },
              children: [rotateLeftBtn, rotateRightBtn, tiltUpBtn, tiltDownBtn],
            }),
            { gap: 8 }
          ),
          this.trackScale(
            new xb.UIPanel({
              style: { width: '100%', flexDirection: 'row', gap: 10 },
              children: [resetPoseBtn, returnArtefactBtn],
            }),
            { gap: 10 }
          ),
        ],
      }),
      { padding: 14, gap: 10, borderRadius: 16 }
    );

    this.collectionCard = this.trackScale(
      new xb.UICard({
        size: { width: 0.94, height: 'auto' },
        manipulation: true,
        edge: true,
        visible: false,
        style: {
          flexDirection: 'column',
          gap: 12,
          padding: 20,
          borderRadius: 24,
          borderWidth: 2,
          borderColor: 'rgba(223, 192, 133, 0.55)',
          backgroundColor: 'rgba(20, 16, 12, 0.96)',
        },
        children: [headerRow, this.collectionStatusText, ...rows, this.inspectBox],
      }),
      { gap: 12, padding: 20, borderRadius: 24 }
    );
    this.collectionCard.name = 'XR Artefact Collection Card';
    this.registerSpatialCard(this.collectionCard, 0.92, new THREE.Vector3(1.00, 0.04, -1.58));
  }

  private buildMiniMapCard(): void {
    this.mapCanvas = document.createElement('canvas');
    this.mapCanvas.width = MINI_MAP_W;
    this.mapCanvas.height = MINI_MAP_H;
    this.mapCtx = this.mapCanvas.getContext('2d')!;
    this.mapTexture = new THREE.CanvasTexture(this.mapCanvas);
    this.mapTexture.colorSpace = THREE.SRGBColorSpace;
    this.mapTexture.minFilter = THREE.LinearFilter;
    this.mapTexture.magFilter = THREE.LinearFilter;

    const headerRow = this.createCardHeader('Dougga Ridge Map', () =>
      this.callbacks.onTogglePanel('map')
    );

    const mapImage = new xb.UIImage({
      src: this.mapTexture,
      ariaLabel: 'Topographic field map of Dougga landmarks and artefacts',
      pointerEvents: 'none',
      style: {
        width: '100%',
        height: 280,
        borderRadius: 14,
        objectFit: 'contain',
      },
    });

    const vistaRow1 = this.trackScale(
      new xb.UIPanel({
        style: { width: '100%', flexDirection: 'row', gap: 10 },
        children: VISTAS.slice(0, 2).map((v) =>
          this.makeSpatialBtn(v.label, undefined, 54, 23, () => this.callbacks.onVisitVista(v.id))
        ),
      }),
      { gap: 10 }
    );

    const vistaRow2 = this.trackScale(
      new xb.UIPanel({
        style: { width: '100%', flexDirection: 'row', gap: 10 },
        children: VISTAS.slice(2).map((v) =>
          this.makeSpatialBtn(v.label, undefined, 54, 23, () => this.callbacks.onVisitVista(v.id))
        ),
      }),
      { gap: 10 }
    );

    this.mapCard = this.trackScale(
      new xb.UICard({
        size: { width: 0.90, height: 'auto' },
        manipulation: true,
        edge: true,
        visible: false,
        style: {
          flexDirection: 'column',
          gap: 12,
          padding: 20,
          borderRadius: 24,
          borderWidth: 2,
          borderColor: 'rgba(223, 192, 133, 0.55)',
          backgroundColor: 'rgba(20, 16, 12, 0.96)',
        },
        children: [headerRow, mapImage, vistaRow1, vistaRow2],
      }),
      { gap: 12, padding: 20, borderRadius: 24 }
    );
    this.mapCard.name = 'XR Dougga Ridge Map Card';
    this.registerSpatialCard(this.mapCard, 0.90, new THREE.Vector3(1.00, 0.04, -1.58));
    this.redrawMiniMap();
  }

  private buildGuideCard(): void {
    const headerRow = this.createCardHeader('AI Archaeologist', () =>
      this.callbacks.onTogglePanel('guide')
    );

    this.guideContextText = this.trackScale(
      new xb.UIText({
        text: 'Focus: Full Dougga Ridge | Present | 0/5 finds',
        pointerEvents: 'none',
        style: { fontSize: 22, color: '#e5c68a' },
      }),
      { fontSize: 22 }
    );

    this.guideInput = this.trackScale(
      new xb.UITextInput({
        ariaLabel: 'Ask the AI Archaeologist a historical question',
        placeholder: 'Ask about Dougga or architecture...',
        style: { width: '100%', height: 54, fontSize: 23 },
        onSubmit: () => void this.submitGuideQuestion(),
      }),
      { height: 54, fontSize: 23 }
    );

    this.guideAskBtn = this.makeSpatialBtn('Ask Guide', 'send', 54, 24, () =>
      void this.submitGuideQuestion()
    );

    this.guideResponseText = this.trackScale(
      new xb.UIText({
        text: 'Select a question below or enter your own inquiry about Dougga architecture and history.',
        pointerEvents: 'none',
        style: {
          width: '100%',
          height: 156,
          padding: 14,
          borderRadius: 14,
          backgroundColor: 'rgba(255, 255, 255, 0.06)',
          fontSize: 22,
          lineHeight: 1.35,
          whiteSpace: 'pre-line',
          overflow: 'hidden',
          color: '#f5efe3',
        },
      }),
      { height: 156, padding: 14, borderRadius: 14, fontSize: 22 }
    );

    const quickRow = this.trackScale(
      new xb.UIPanel({
        style: { width: '100%', flexDirection: 'column', gap: 10, flexShrink: 0 },
        children: [
          this.makeSpatialBtn('Why the Capitolium matters', undefined, 50, 22, () =>
            void this.submitGuideQuestion('Why is the Capitolium important in Dougga?')
          ),
          this.makeSpatialBtn('Pre-Roman Numidian Dougga', undefined, 50, 22, () =>
            void this.submitGuideQuestion('What was Dougga like before the Romans?')
          ),
          this.makeSpatialBtn('The Punic Mausoleum', undefined, 50, 22, () =>
            void this.submitGuideQuestion('What makes the Libyco-Punic Mausoleum special?')
          ),
        ],
      }),
      { gap: 10 }
    );

    this.guideCard = this.trackScale(
      new xb.UICard({
        size: { width: 0.94, height: 'auto' },
        manipulation: true,
        edge: true,
        visible: false,
        style: {
          flexDirection: 'column',
          gap: 12,
          padding: 20,
          borderRadius: 24,
          borderWidth: 2,
          borderColor: 'rgba(223, 192, 133, 0.55)',
          backgroundColor: 'rgba(20, 16, 12, 0.96)',
        },
        children: [
          headerRow,
          this.guideContextText,
          quickRow,
          this.guideInput,
          this.guideAskBtn,
          this.guideResponseText,
        ],
      }),
      { gap: 12, padding: 20, borderRadius: 24 }
    );
    this.guideCard.name = 'XR AI Archaeologist Card';
    this.registerSpatialCard(this.guideCard, 0.92, new THREE.Vector3(1.00, 0.04, -1.58));
  }

  private createCardHeader(title: string, onClose: () => void): xb.UIPanel {
    return new xb.UIPanel({
      style: {
        width: '100%',
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexShrink: 0,
      },
      children: [
        this.trackScale(
          new xb.UIText({
            text: title,
            pointerEvents: 'none',
            style: { fontSize: 30, fontWeight: 'bold', color: '#fcf7ee' },
          }),
          { fontSize: 30 }
        ),
        this.trackScale(
          new xb.UIButton({
            label: 'Close',
            style: { width: 136, height: 52, fontSize: 23, flexShrink: 0 },
            onClick: onClose,
          }),
          { width: 136, height: 52, fontSize: 23 }
        ),
      ],
    });
  }

  private makeSpatialBtn(
    label: string,
    icon: string | undefined,
    height: number,
    fontSize: number,
    onClick: () => void
  ): xb.UIButton {
    return this.trackScale(
      new xb.UIButton({
        label,
        ...(icon ? { icon } : {}),
        style: {
          flexGrow: 1,
          flexBasis: 0,
          height,
          fontSize,
          paddingLeft: 14,
          paddingRight: 14,
          gap: 8,
        },
        onClick,
      }),
      { height, fontSize }
    );
  }

  setSpatialUiActive(active: boolean): void {
    const becameActive = active && !this.spatialActive;
    this.spatialActive = active;
    this.visible = active;

    if (!active) {
      for (const spec of this.cardSpecs) {
        spec.card.visible = false;
      }
      return;
    }

    if (this.lastSnap) {
      this.syncState(this.lastSnap);
    }

    if (becameActive) {
      for (const spec of this.cardSpecs) {
        if (spec.card.visible) {
          this.snapCardToOffset(spec.card, spec.offset);
        }
      }
    }
  }

  private applyUiSize(size: UiSizePreset): void {
    this.currentUiSize = size;
    const preset = UI_SIZE_PRESETS.find((item) => item.id === size) ?? UI_SIZE_PRESETS[1];
    // Spatial headset readability stays generous even on 'standard' (0.90..1.14)
    const spatialScale = preset.id === 'standard' ? 0.9 : preset.id === 'xlarge' ? 1.14 : 1.0;

    for (const entry of this.scaledEntries) {
      const style = entry.element.style;
      for (const [key, baseVal] of Object.entries(entry.base) as Array<
        [ScaledNumericKey, number]
      >) {
        style[key] = Math.round(baseVal * spatialScale);
      }
    }

    for (const spec of this.cardSpecs) {
      spec.card.size.width = Number((spec.baseWidth * spatialScale).toFixed(2));
    }
  }

  async submitGuideQuestion(preset?: string): Promise<void> {
    if (this.isAskingGuide) return;
    const question = (preset ?? this.guideInput.value).trim();
    if (!question) {
      this.guideResponseText.text = 'Enter a historical question first.';
      return;
    }

    this.isAskingGuide = true;
    this.guideAskBtn.disabled = true;
    this.guideResponseText.text = 'Consulting curated archaeological archive...';

    try {
      const answer = await this.callbacks.onAskGuide(question);
      this.guideResponseText.text = answer;
      if (!preset) this.guideInput.value = '';
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.guideResponseText.text = msg;
    } finally {
      this.isAskingGuide = false;
      this.guideAskBtn.disabled = false;
    }
  }

  syncState(snap: ExplorationSnapshot): void {
    const sizeChanged = this.lastSnap?.uiSize !== snap.uiSize;
    this.lastSnap = snap;
    if (sizeChanged) {
      this.applyUiSize(snap.uiSize);
    }

    if (!this.spatialActive) {
      return;
    }

    const periodInfo =
      HISTORICAL_PERIODS.find((p) => p.id === snap.activePeriod) ?? HISTORICAL_PERIODS[0];

    this.periodBadgeText.text = `${periodInfo.label} | ${
      snap.activePeriod === 'present' ? 'Archaeological Survey' : 'Historical Interpretation'
    }`;
    this.progressText.text = `Landmarks ${snap.visitedLandmarks.length}/3 | Artefacts ${snap.discoveredArtefacts.length}/5 | ${snap.completionPercent}%`;
    this.interactionStatusText.text = this.formatInteractionHint(snap);

    this.headerCard.visible = true;
    this.dockCard.visible = true;

    const showTimeline = snap.timelineOpen;
    const showMap = snap.mapOpen;
    const showGuide = snap.guideOpen;
    const showSettings = snap.settingsOpen;
    const anotherRightPanelOpen = showMap || showGuide || showSettings;
    const showCollection =
      snap.collectionOpen || (snap.inspectedArtefactId !== null && !anotherRightPanelOpen);

    this.toggleCardVisibility(this.timelineCard, showTimeline);
    this.toggleCardVisibility(this.mapCard, showMap);
    this.toggleCardVisibility(this.collectionCard, showCollection);
    this.toggleCardVisibility(this.guideCard, showGuide);
    this.toggleCardVisibility(this.settingsCard, showSettings);

    this.syncHighlightedButton(this.timelineBtn, showTimeline);
    this.syncHighlightedButton(this.mapBtn, showMap);
    this.syncHighlightedButton(this.collectionBtn, showCollection);
    this.syncHighlightedButton(this.guideBtn, showGuide);
    this.syncHighlightedButton(this.settingsBtn, showSettings);

    for (const [id, btn] of this.dockLandmarkButtons.entries()) {
      this.syncHighlightedButton(btn, snap.selectedLandmarkId === id);
    }

    for (const p of HISTORICAL_PERIODS) {
      const btn = this.periodButtons.get(p.id);
      if (btn) this.syncHighlightedButton(btn, p.id === snap.activePeriod);
    }
    this.periodDescText.text = `${periodInfo.dateRange}: ${periodInfo.summary}`;
    this.periodDisclaimerText.text = periodInfo.interpretationNotice;

    for (const preset of UI_SIZE_PRESETS) {
      const btn = this.uiSizeButtons.get(preset.id);
      if (btn) this.syncHighlightedButton(btn, preset.id === snap.uiSize);
    }
    const activeSizePreset =
      UI_SIZE_PRESETS.find((item) => item.id === snap.uiSize) ?? UI_SIZE_PRESETS[1];
    this.settingsSizeStatusText.text = `Active: ${activeSizePreset.label} - Applies across spatial cards and monument plaques.`;
    this.settingsReconBtn.label = snap.reconstructionEnabled
      ? 'Interpretation: On'
      : 'Interpretation: Off';

    const landmarkChanged = this.currentLandmarkId !== snap.selectedLandmarkId;
    this.currentLandmarkId = snap.selectedLandmarkId;
    const showLandmark = snap.selectedLandmarkId !== null;
    this.toggleCardVisibility(this.landmarkCard, showLandmark, landmarkChanged);
    if (snap.selectedLandmarkId) {
      this.refreshLandmarkCard(snap);
    }

    this.collectionStatusText.text = `Discovered ${snap.discoveredArtefacts.length} of 5 field artefacts`;
    const discoveredSet = new Set(snap.discoveredArtefacts);
    for (const id of Object.keys(ARTEFACTS) as ArtefactId[]) {
      const btn = this.artefactRowButtons.get(id);
      if (btn) {
        const found = discoveredSet.has(id);
        btn.label = `${found ? '[+]' : '[ ]'} ${ARTEFACT_SHORT_NAMES[id]}`;
        this.syncHighlightedButton(btn, id === snap.inspectedArtefactId);
      }
    }

    this.currentArtefactId = snap.inspectedArtefactId;
    const inspecting = snap.inspectedArtefactId !== null;
    this.inspectBox.visible = inspecting;
    this.inspectBox.style.display = inspecting ? 'flex' : 'none';
    if (snap.inspectedArtefactId) {
      const a = ARTEFACTS[snap.inspectedArtefactId];
      this.inspectTitleText.text = a.name;
      this.inspectMetaText.text = `${a.category} | ${a.material} | ${a.dimensions}`;
      this.inspectBodyText.text = `${a.evidenceSummary}\n${a.historicalContext}`;
    }

    const focusLabel = snap.selectedLandmarkId
      ? LANDMARKS[snap.selectedLandmarkId].name
      : 'Full Dougga Ridge';
    this.guideContextText.text = `Focus: ${focusLabel} | ${periodInfo.shortLabel} | ${snap.discoveredArtefacts.length}/5 finds`;

    if (snap.lastNotification) {
      this.toastText.text = snap.lastNotification;
      this.toastCard.visible = true;
      const toastSpec = this.cardSpecMap.get(this.toastCard);
      if (toastSpec) this.snapCardToOffset(this.toastCard, toastSpec.offset);
      this.toastTimer = 3.6;
    }

    this.redrawMiniMap();
  }

  private toggleCardVisibility(
    card: xb.UICard,
    visible: boolean,
    forceSnap = false
  ): void {
    const wasVisible = card.visible;
    card.visible = visible;
    const spec = this.cardSpecMap.get(card);
    if (visible && spec && (!wasVisible || forceSnap)) {
      this.snapCardToOffset(card, spec.offset);
    }
  }

  private snapCardToOffset(card: xb.UICard, offset: THREE.Vector3): void {
    const cam = xb.core.camera;
    if (!cam) return;
    const camPos = new THREE.Vector3();
    const camQuat = new THREE.Quaternion();
    cam.getWorldPosition(camPos);
    cam.getWorldQuaternion(camQuat);
    const target = offset.clone().applyQuaternion(camQuat).add(camPos);
    card.parent?.worldToLocal(target);
    card.position.copy(target);
    card.lookAt(camPos);
  }

  private syncHighlightedButton(btn: xb.UIButton, active: boolean): void {
    btn.style.backgroundColor = active ? ACTIVE_BTN_BG : undefined;
    btn.style.borderColor = active ? ACTIVE_BTN_BORDER : undefined;
    btn.style.borderWidth = active ? 2 : 1.5;
    btn.style.color = active ? ACTIVE_BTN_TEXT : '#f5efe3';
  }

  private formatInteractionHint(snap: ExplorationSnapshot): string {
    if (snap.grabbedArtefactId) {
      return `Grabbed: ${ARTEFACTS[snap.grabbedArtefactId].name} - Rotate to examine`;
    }
    if (snap.inspectedArtefactId) {
      return `Inspecting ${ARTEFACTS[snap.inspectedArtefactId].name}: Grab & turn or Return`;
    }
    if (snap.hoveredArtefactId) {
      return `Pointed: ${ARTEFACTS[snap.hoveredArtefactId].name} (Pinch/Click to inspect)`;
    }
    if (snap.hoveredLandmarkId) {
      return `Pointed: ${LANDMARKS[snap.hoveredLandmarkId].name} (Pinch/Click to survey)`;
    }
    if (snap.activeGesture) {
      return `Gesture active: ${snap.activeGesture}`;
    }
    return 'Hands: Point, Pinch select, Grab artefact, Open-palm timeline';
  }

  private refreshLandmarkCard(snap = this.lastSnap): void {
    if (!this.currentLandmarkId) return;
    const rec = LANDMARKS[this.currentLandmarkId];
    const activePeriod = snap?.activePeriod ?? 'present';
    const recon = snap?.reconstructionEnabled ?? true;
    const detailIdx = (snap?.selectedDetailIndex ?? 0) % rec.architecturalDetails.length;

    this.landmarkNameText.text = `${rec.name} (${rec.latinName})`;
    this.landmarkEraText.text = rec.era;
    this.landmarkSummaryText.text = rec.periodNotes[activePeriod];
    this.landmarkEvidenceText.text = `Evidence: ${rec.evidenceNote}`;

    const detail = rec.architecturalDetails[detailIdx];
    this.landmarkDetailText.text = `Detail ${detailIdx + 1}/${rec.architecturalDetails.length} - ${detail.label}: ${detail.fact}`;
    this.reconButton.label = recon ? 'Interpretation: On' : 'Interpretation: Off';
  }

  private redrawMiniMap(): void {
    const ctx = this.mapCtx;
    if (!ctx) return;

    ctx.fillStyle = '#221d16';
    ctx.fillRect(0, 0, MINI_MAP_W, MINI_MAP_H);

    ctx.strokeStyle = 'rgba(218, 193, 146, 0.18)';
    ctx.lineWidth = 1.4;
    for (let r = 38; r <= 190; r += 36) {
      ctx.beginPath();
      ctx.ellipse(MINI_MAP_W * 0.5, MINI_MAP_H * 0.52, r * 1.24, r * 0.72, 0.2, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(212, 190, 148, 0.52)';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    for (const seg of PATH_SEGMENTS) {
      const a = worldToMiniMapCoords(seg.from.x, seg.from.z, MINI_MAP_W, MINI_MAP_H);
      const b = worldToMiniMapCoords(seg.to.x, seg.to.z, MINI_MAP_W, MINI_MAP_H);
      ctx.beginPath();
      ctx.moveTo(a.u, a.v);
      ctx.lineTo(b.u, b.v);
      ctx.stroke();
    }

    const discovered = new Set(this.lastSnap?.discoveredArtefacts ?? []);
    for (const id of Object.keys(ARTEFACT_PLAN_POSITIONS) as ArtefactId[]) {
      const p = ARTEFACT_PLAN_POSITIONS[id];
      const pt = worldToMiniMapCoords(p.x, p.z, MINI_MAP_W, MINI_MAP_H);
      ctx.fillStyle = discovered.has(id) ? '#9bc58d' : '#dfb970';
      ctx.beginPath();
      ctx.arc(pt.u, pt.v, 6, 0, Math.PI * 2);
      ctx.fill();
    }

    const visited = new Set(this.lastSnap?.visitedLandmarks ?? []);
    const selected = this.lastSnap?.selectedLandmarkId;
    for (const id of Object.keys(LANDMARK_PLAN_POSITIONS) as LandmarkId[]) {
      const p = LANDMARK_PLAN_POSITIONS[id];
      const pt = worldToMiniMapCoords(p.x, p.z, MINI_MAP_W, MINI_MAP_H);
      ctx.fillStyle =
        id === selected ? '#f7d894' : visited.has(id) ? '#a6cb96' : '#d7cbb5';
      ctx.fillRect(pt.u - 7, pt.v - 7, 14, 14);

      ctx.fillStyle = '#efe5d3';
      ctx.font = '600 16px sans-serif';
      ctx.fillText(
        id === 'capitolium' ? 'Capitolium' : id === 'theatre' ? 'Theatre' : 'Mausoleum',
        pt.u + 12,
        pt.v + 5
      );
    }

    const cam = xb.core.camera;
    if (cam) {
      const player = worldToMiniMapCoords(cam.position.x, cam.position.z, MINI_MAP_W, MINI_MAP_H);
      cam.getWorldDirection(this.tempDir);
      const angle = Math.atan2(this.tempDir.x, this.tempDir.z);

      ctx.save();
      ctx.translate(player.u, player.v);
      ctx.rotate(-angle + Math.PI);
      ctx.fillStyle = '#6ec3ff';
      ctx.beginPath();
      ctx.moveTo(0, -11);
      ctx.lineTo(8, 9);
      ctx.lineTo(-8, 9);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    this.mapTexture.needsUpdate = true;
  }

  update(): void {
    if (!this.spatialActive) return;

    const dt = Math.min(xb.getDeltaTime() || 0.016, 0.1);
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) {
        this.toastCard.visible = false;
      }
    }

    if (this.mapCard.visible) {
      const now = performance.now();
      if (now - this.lastMapDrawTime > 250) {
        this.lastMapDrawTime = now;
        this.redrawMiniMap();
      }
    }
  }

  dispose(): void {
    this.mapTexture?.dispose();
  }
}
