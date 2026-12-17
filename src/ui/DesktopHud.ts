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

const ARTEFACT_SHORT_NAMES: Record<ArtefactId, string> = {
  'numidian-coin': 'Numidian Coin',
  'punic-amphora': 'Punic Amphora',
  'corinthian-capital': 'Corinthian Cap.',
  'bilingual-stele': 'Bilingual Stele',
  'victory-relief': 'Victory Relief',
};

type IconName =
  | 'history'
  | 'map'
  | 'museum'
  | 'guide'
  | 'settings'
  | 'capitolium'
  | 'theatre'
  | 'mausoleum'
  | 'layers'
  | 'detail'
  | 'send'
  | 'home'
  | 'xr';

const ICON_PATHS: Record<IconName, string> = {
  history:
    'M12 8v5l3.5 2.1M3.05 11a9 9 0 1 1 .5 4m-.5 5v-5h5',
  map: 'M3 6.5l6-2.5 6 2.5 6-2.5v13.5l-6 2.5-6-2.5-6 2.5V6.5zM9 4v13.5M15 6.5V20',
  museum: 'M3 20h18M5 20V10m4 10V10m6 10V10m4 10V10M2 10l10-6 10 6H2z',
  guide: 'M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21V5.5zM8 8h8M8 12h6',
  settings:
    'M4 7h10m4 0h2M4 12h4m4 0h8M4 17h12m4 0h0M16 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM10 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM18 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0z',
  capitolium: 'M3 20h18M5 20v-9m4 9v-9m6 9v-9m4 9v-9M3 11l9-6 9 6H3z',
  theatre: 'M4 16a8 8 0 0 1 16 0M7 16a5 5 0 0 1 10 0M3 20h18',
  mausoleum: 'M7 20v-7h10v7M8 13l4-8 4 8M6 20h12',
  layers: 'M12 3l9 4.5-9 4.5-9-4.5L12 3zM3 12l9 4.5 9-4.5M3 16.5L12 21l9-4.5',
  detail: 'M12 4v16M4 12h16M7 7l10 10M17 7L7 17',
  send: 'M4 12h15m0 0l-5-5m5 5l-5 5',
  home: 'M4 11l8-6 8 6v9H4v-9z',
  xr: 'M3 9a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-4l-2-2.5a1.2 1.2 0 0 0-2 0L9 17H5a2 2 0 0 1-2-2V9z',
};

function createSvgIcon(name: IconName): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.85');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');

  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', ICON_PATHS[name]);
  svg.appendChild(path);
  return svg;
}

function stopCanvasBleed(el: HTMLElement): void {
  const stop = (ev: Event) => {
    ev.stopPropagation();
  };
  el.addEventListener('pointerdown', stop);
  el.addEventListener('mousedown', stop);
  el.addEventListener('touchstart', stop, { passive: true });
  el.addEventListener('wheel', stop, { passive: true });
}

export class DesktopHud {
  private readonly callbacks: SpatialInstrumentCallbacks;
  private readonly root: HTMLDivElement;
  private readonly previewBanner: HTMLDivElement;

  // Header & status
  private readonly periodSubtitle: HTMLParagraphElement;
  private readonly completionBadge: HTMLSpanElement;
  private readonly progressStats: HTMLSpanElement;
  private readonly progressStageText: HTMLSpanElement;
  private readonly progressFill: HTMLDivElement;
  private readonly hintLine: HTMLParagraphElement;
  private readonly toastEl: HTMLDivElement;
  private toastTimer = 0;

  // Landmark Dossier (left rail)
  private readonly landmarkPanel: HTMLElement;
  private readonly landmarkTitle: HTMLHeadingElement;
  private readonly landmarkEra: HTMLParagraphElement;
  private readonly landmarkSummary: HTMLParagraphElement;
  private readonly landmarkEvidence: HTMLDivElement;
  private readonly landmarkDetail: HTMLDivElement;
  private readonly landmarkReconBtn: HTMLButtonElement;

  // Bottom Navigation Dock
  private readonly dockButtons = new Map<
    'timeline' | 'map' | 'collection' | 'guide' | 'settings',
    HTMLButtonElement
  >();
  private readonly dockLandmarkButtons = new Map<LandmarkId, HTMLButtonElement>();

  // Timeline Drawer
  private readonly timelinePanel: HTMLElement;
  private readonly periodButtons = new Map<PeriodId, HTMLButtonElement>();
  private readonly periodDesc: HTMLParagraphElement;
  private readonly periodNotice: HTMLDivElement;

  // Right Rail Drawers
  private readonly collectionPanel: HTMLElement;
  private readonly collectionStatus: HTMLParagraphElement;
  private readonly artefactButtons = new Map<ArtefactId, HTMLButtonElement>();
  private readonly inspectCard: HTMLDivElement;
  private readonly inspectTitle: HTMLHeadingElement;
  private readonly inspectMeta: HTMLParagraphElement;
  private readonly inspectBody: HTMLParagraphElement;

  private readonly mapPanel: HTMLElement;
  private readonly mapCanvas: HTMLCanvasElement;
  private readonly mapCtx: CanvasRenderingContext2D;
  private lastMapDrawTime = 0;

  private readonly guidePanel: HTMLElement;
  private readonly guideContext: HTMLParagraphElement;
  private readonly guideInput: HTMLInputElement;
  private readonly guideAskBtn: HTMLButtonElement;
  private readonly guideResponse: HTMLDivElement;
  private isAskingGuide = false;

  private readonly settingsPanel: HTMLElement;
  private readonly sizeButtons = new Map<UiSizePreset, HTMLButtonElement>();
  private readonly settingsSizeStatus: HTMLParagraphElement;
  private readonly settingsReconBtn: HTMLButtonElement;

  private currentArtefactId: ArtefactId | null = null;
  private lastSnap: ExplorationSnapshot | null = null;
  private visible = false;
  private xrPreviewActive = false;
  private readonly tempDir = new THREE.Vector3();

  constructor(callbacks: SpatialInstrumentCallbacks) {
    this.callbacks = callbacks;

    this.root = document.createElement('div');
    this.root.id = 'thugga-desktop-hud';
    this.root.className = 'is-hidden';
    this.root.dataset.uiSize = 'large';

    this.toastEl = document.createElement('div');
    this.toastEl.id = 'thugga-hud-toast';
    this.toastEl.hidden = true;
    this.toastEl.setAttribute('role', 'status');
    this.toastEl.setAttribute('aria-live', 'polite');

    const leftRail = document.createElement('div');
    leftRail.className = 'thugga-left-rail';

    // 1. Survey Header Panel
    const headerPanel = this.createPanel('thugga-hud-header');
    headerPanel.setAttribute('aria-label', 'Thugga archaeological survey status');

    const headerTop = document.createElement('div');
    headerTop.className = 'thugga-header-top';

    const titleWrap = document.createElement('div');
    const title = document.createElement('h2');
    title.className = 'thugga-title';
    title.textContent = 'THUGGA - ANCIENT DOUGGA';

    this.periodSubtitle = document.createElement('p');
    this.periodSubtitle.className = 'thugga-subtitle';
    this.periodSubtitle.textContent = 'Present-day Dougga | Archaeological Survey';
    titleWrap.append(title, this.periodSubtitle);

    this.completionBadge = document.createElement('span');
    this.completionBadge.className = 'thugga-badge';
    this.completionBadge.textContent = '0%';
    headerTop.append(titleWrap, this.completionBadge);

    const progressBlock = document.createElement('div');
    progressBlock.className = 'thugga-progress-block';

    const statsRow = document.createElement('div');
    statsRow.className = 'thugga-progress-stats';
    this.progressStats = document.createElement('span');
    this.progressStats.textContent = 'Landmarks 0/3 | Artefacts 0/5';
    this.progressStageText = document.createElement('span');
    this.progressStageText.textContent = 'Arrival';
    statsRow.append(this.progressStats, this.progressStageText);

    const track = document.createElement('div');
    track.className = 'thugga-progress-track';
    this.progressFill = document.createElement('div');
    this.progressFill.className = 'thugga-progress-fill';
    track.appendChild(this.progressFill);
    progressBlock.append(statsRow, track);

    this.hintLine = document.createElement('p');
    this.hintLine.className = 'thugga-hint-line';
    this.hintLine.textContent =
      'Click/Drag view | T Timeline | L Landmark | N Detail | F Artefact | V Settings';

    headerPanel.append(headerTop, progressBlock, this.hintLine);

    // 2. Landmark Dossier Panel
    this.landmarkPanel = this.createPanel('thugga-hud-landmark');
    this.landmarkPanel.hidden = true;
    this.landmarkPanel.setAttribute('aria-label', 'Selected landmark details');

    const lmHeader = document.createElement('div');
    lmHeader.className = 'thugga-panel-header';
    this.landmarkTitle = document.createElement('h3');
    this.landmarkTitle.className = 'thugga-panel-heading';
    const lmCloseBtn = this.makeButton('Close', undefined, { compact: true, close: true }, () =>
      this.callbacks.onSelectLandmark(null)
    );
    lmHeader.append(this.landmarkTitle, lmCloseBtn);

    this.landmarkEra = document.createElement('p');
    this.landmarkEra.className = 'thugga-era-line';

    this.landmarkSummary = document.createElement('p');
    this.landmarkSummary.className = 'thugga-body-copy';

    this.landmarkEvidence = document.createElement('div');
    this.landmarkEvidence.className = 'thugga-callout';

    this.landmarkDetail = document.createElement('div');
    this.landmarkDetail.className = 'thugga-callout thugga-callout--detail';

    const lmActions = document.createElement('div');
    lmActions.className = 'thugga-row';
    this.landmarkReconBtn = this.makeButton('Interpretation: On', 'layers', {}, () =>
      this.callbacks.onToggleReconstruction()
    );
    const lmNextBtn = this.makeButton('Next Detail', 'detail', {}, () =>
      this.callbacks.onCycleLandmarkDetail()
    );
    lmActions.append(this.landmarkReconBtn, lmNextBtn);

    this.landmarkPanel.append(
      lmHeader,
      this.landmarkEra,
      this.landmarkSummary,
      this.landmarkEvidence,
      this.landmarkDetail,
      lmActions
    );

    leftRail.append(headerPanel, this.landmarkPanel);

    // 3. Right Rail Drawers (Collection, Map, Guide, Settings)
    const rightRail = document.createElement('div');
    rightRail.className = 'thugga-right-rail';

    this.collectionPanel = this.createPanel('thugga-hud-collection', 'thugga-drawer-panel');
    this.collectionPanel.hidden = true;
    this.buildCollectionPanel();

    this.mapPanel = this.createPanel('thugga-hud-map', 'thugga-drawer-panel');
    this.mapPanel.hidden = true;
    this.mapCanvas = document.createElement('canvas');
    this.mapCanvas.id = 'thugga-map-canvas';
    this.mapCanvas.width = 400;
    this.mapCanvas.height = 210;
    this.mapCtx = this.mapCanvas.getContext('2d')!;
    this.buildMapPanel();

    this.guidePanel = this.createPanel('thugga-hud-guide', 'thugga-drawer-panel');
    this.guidePanel.hidden = true;
    this.guideContext = document.createElement('p');
    this.guideInput = document.createElement('input');
    this.guideAskBtn = this.makeButton('Ask', 'send', {}, () => void this.submitGuideQuestion());
    this.guideResponse = document.createElement('div');
    this.buildGuidePanel();

    this.settingsPanel = this.createPanel('thugga-hud-settings', 'thugga-drawer-panel');
    this.settingsPanel.hidden = true;
    this.settingsSizeStatus = document.createElement('p');
    this.settingsReconBtn = this.makeButton('Interpretation: On', 'layers', {}, () =>
      this.callbacks.onToggleReconstruction()
    );
    this.buildSettingsPanel();

    rightRail.append(this.collectionPanel, this.mapPanel, this.guidePanel, this.settingsPanel);

    // 4. Bottom Center (Timeline Drawer + Bottom Navigation Dock)
    const bottomCenter = document.createElement('div');
    bottomCenter.className = 'thugga-bottom-center';

    this.timelinePanel = this.createPanel('thugga-hud-timeline');
    this.timelinePanel.hidden = true;
    this.periodDesc = document.createElement('p');
    this.periodNotice = document.createElement('div');
    this.buildTimelinePanel();

    const dockPanel = this.createPanel('thugga-hud-dock');
    dockPanel.setAttribute('role', 'navigation');
    dockPanel.setAttribute('aria-label', 'Exploration controls');
    this.buildDockPanel(dockPanel);

    bottomCenter.append(this.timelinePanel, dockPanel);

    // 5. Inspect fields initialized inside buildCollectionPanel
    this.collectionStatus = this.collectionPanel.querySelector('[data-role="collection-status"]')!;
    this.inspectCard = this.collectionPanel.querySelector('[data-role="inspect-card"]')!;
    this.inspectTitle = this.collectionPanel.querySelector('[data-role="inspect-title"]')!;
    this.inspectMeta = this.collectionPanel.querySelector('[data-role="inspect-meta"]')!;
    this.inspectBody = this.collectionPanel.querySelector('[data-role="inspect-body"]')!;

    this.root.append(leftRail, rightRail, bottomCenter, this.toastEl);

    // 6. Floating pill shown ONLY while previewing XR Spatial UI cards on desktop
    this.previewBanner = document.createElement('div');
    this.previewBanner.id = 'thugga-xr-preview-banner';
    this.previewBanner.hidden = true;
    stopCanvasBleed(this.previewBanner);
    const previewLabel = document.createElement('span');
    previewLabel.textContent = 'XR Spatial Card Layout Preview';
    const exitPreviewBtn = this.makeButton('Return to Desktop HUD', 'xr', { compact: true }, () =>
      this.callbacks.onToggleXrPreview?.(false)
    );
    this.previewBanner.append(previewLabel, exitPreviewBtn);

    document.body.append(this.root, this.previewBanner);
    this.redrawMiniMap();
  }

  private createPanel(id: string, extraClass = ''): HTMLElement {
    const panel = document.createElement('section');
    panel.id = id;
    panel.className = extraClass ? `thugga-panel ${extraClass}` : 'thugga-panel';
    stopCanvasBleed(panel);
    return panel;
  }

  private makeButton(
    label: string,
    icon: IconName | undefined,
    opts: { compact?: boolean; close?: boolean },
    onClick: () => void
  ): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'thugga-btn';
    if (opts.compact) btn.classList.add('thugga-btn--compact');
    if (opts.close) btn.classList.add('thugga-btn--close');

    if (icon) {
      btn.appendChild(createSvgIcon(icon));
    }
    const span = document.createElement('span');
    span.textContent = label;
    btn.appendChild(span);
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      onClick();
    });
    return btn;
  }

  private setButtonLabel(btn: HTMLButtonElement, text: string): void {
    const span = btn.querySelector('span');
    if (span) span.textContent = text;
    else btn.textContent = text;
  }

  private buildDockPanel(dockPanel: HTMLElement): void {
    const primaryRow = document.createElement('div');
    primaryRow.className = 'thugga-dock-row thugga-dock-row--primary';

    const toolDefs: Array<{
      key: 'timeline' | 'map' | 'collection' | 'guide' | 'settings';
      label: string;
      icon: IconName;
    }> = [
      { key: 'timeline', label: 'Timeline', icon: 'history' },
      { key: 'map', label: 'Map', icon: 'map' },
      { key: 'collection', label: 'Artefacts', icon: 'museum' },
      { key: 'guide', label: 'AI Guide', icon: 'guide' },
      { key: 'settings', label: 'Settings', icon: 'settings' },
    ];

    for (const def of toolDefs) {
      const btn = this.makeButton(def.label, def.icon, {}, () =>
        this.callbacks.onTogglePanel(def.key)
      );
      this.dockButtons.set(def.key, btn);
      primaryRow.appendChild(btn);
    }

    const landmarkRow = document.createElement('div');
    landmarkRow.className = 'thugga-dock-row thugga-dock-row--landmarks';

    const landmarkDefs: Array<{ id: LandmarkId; label: string; icon: IconName }> = [
      { id: 'capitolium', label: 'Capitolium', icon: 'capitolium' },
      { id: 'theatre', label: 'Theatre', icon: 'theatre' },
      { id: 'mausoleum', label: 'Mausoleum', icon: 'mausoleum' },
    ];

    for (const def of landmarkDefs) {
      const btn = this.makeButton(def.label, def.icon, { compact: true }, () => {
        this.callbacks.onVisitVista(def.id);
        this.callbacks.onSelectLandmark(def.id);
      });
      this.dockLandmarkButtons.set(def.id, btn);
      landmarkRow.appendChild(btn);
    }

    dockPanel.append(primaryRow, landmarkRow);
  }

  private buildTimelinePanel(): void {
    const header = document.createElement('div');
    header.className = 'thugga-panel-header';
    const heading = document.createElement('h3');
    heading.className = 'thugga-panel-heading';
    heading.textContent = 'Historical Layers - Chronological Strata';
    const closeBtn = this.makeButton('Close', undefined, { compact: true, close: true }, () =>
      this.callbacks.onTogglePanel('timeline')
    );
    header.append(heading, closeBtn);

    const periodRow = document.createElement('div');
    periodRow.className = 'thugga-row';
    for (const p of HISTORICAL_PERIODS) {
      const btn = this.makeButton(p.shortLabel, undefined, {}, () =>
        this.callbacks.onSelectPeriod(p.id)
      );
      this.periodButtons.set(p.id, btn);
      periodRow.appendChild(btn);
    }

    this.periodDesc.className = 'thugga-body-copy';
    this.periodNotice.className = 'thugga-callout thugga-callout--detail';

    this.timelinePanel.append(header, periodRow, this.periodDesc, this.periodNotice);
  }

  private buildCollectionPanel(): void {
    const header = document.createElement('div');
    header.className = 'thugga-panel-header';
    const heading = document.createElement('h3');
    heading.className = 'thugga-panel-heading';
    heading.textContent = 'Field Collection';
    const closeBtn = this.makeButton('Close', undefined, { compact: true, close: true }, () =>
      this.callbacks.onTogglePanel('collection')
    );
    header.append(heading, closeBtn);

    const status = document.createElement('p');
    status.className = 'thugga-section-label';
    status.dataset.role = 'collection-status';
    status.textContent = 'Discovered 0 of 5 field artefacts';

    const grid = document.createElement('div');
    grid.className = 'thugga-artefact-grid';
    for (const id of Object.keys(ARTEFACTS) as ArtefactId[]) {
      const btn = this.makeButton(`[ ] ${ARTEFACT_SHORT_NAMES[id]}`, undefined, { compact: true }, () =>
        this.callbacks.onInspectArtefact(id)
      );
      this.artefactButtons.set(id, btn);
      grid.appendChild(btn);
    }

    const inspectCard = document.createElement('div');
    inspectCard.className = 'thugga-inspect-card';
    inspectCard.dataset.role = 'inspect-card';
    inspectCard.hidden = true;

    const inspectTitle = document.createElement('h4');
    inspectTitle.className = 'thugga-inspect-title';
    inspectTitle.dataset.role = 'inspect-title';

    const inspectMeta = document.createElement('p');
    inspectMeta.className = 'thugga-inspect-meta';
    inspectMeta.dataset.role = 'inspect-meta';

    const inspectBody = document.createElement('p');
    inspectBody.className = 'thugga-body-copy';
    inspectBody.dataset.role = 'inspect-body';

    const rotRow = document.createElement('div');
    rotRow.className = 'thugga-grid-4';
    rotRow.append(
      this.makeButton('Rot L', undefined, { compact: true }, () => {
        if (this.currentArtefactId) this.callbacks.onRotateArtefact(this.currentArtefactId, -0.65, 0);
      }),
      this.makeButton('Rot R', undefined, { compact: true }, () => {
        if (this.currentArtefactId) this.callbacks.onRotateArtefact(this.currentArtefactId, 0.65, 0);
      }),
      this.makeButton('Tilt U', undefined, { compact: true }, () => {
        if (this.currentArtefactId) this.callbacks.onRotateArtefact(this.currentArtefactId, 0, -0.42);
      }),
      this.makeButton('Tilt D', undefined, { compact: true }, () => {
        if (this.currentArtefactId) this.callbacks.onRotateArtefact(this.currentArtefactId, 0, 0.42);
      })
    );

    const actionRow = document.createElement('div');
    actionRow.className = 'thugga-row';
    actionRow.append(
      this.makeButton('Reset Pose', undefined, { compact: true }, () => {
        if (this.currentArtefactId) this.callbacks.onResetArtefactPose(this.currentArtefactId);
      }),
      this.makeButton('Return', undefined, { compact: true }, () =>
        this.callbacks.onInspectArtefact(null)
      )
    );

    inspectCard.append(inspectTitle, inspectMeta, inspectBody, rotRow, actionRow);
    this.collectionPanel.append(header, status, grid, inspectCard);
  }

  private buildMapPanel(): void {
    const header = document.createElement('div');
    header.className = 'thugga-panel-header';
    const heading = document.createElement('h3');
    heading.className = 'thugga-panel-heading';
    heading.textContent = 'Dougga Ridge Map';
    const closeBtn = this.makeButton('Close', undefined, { compact: true, close: true }, () =>
      this.callbacks.onTogglePanel('map')
    );
    header.append(heading, closeBtn);

    const frame = document.createElement('div');
    frame.className = 'thugga-map-frame';
    frame.appendChild(this.mapCanvas);

    const vistaLabel = document.createElement('p');
    vistaLabel.className = 'thugga-section-label';
    vistaLabel.textContent = 'Survey Vistas & Monuments';

    const vistaGrid = document.createElement('div');
    vistaGrid.className = 'thugga-grid-2';
    for (const v of VISTAS) {
      const btn = this.makeButton(v.label, undefined, { compact: true }, () =>
        this.callbacks.onVisitVista(v.id)
      );
      vistaGrid.appendChild(btn);
    }

    this.mapPanel.append(header, frame, vistaLabel, vistaGrid);
  }

  private buildGuidePanel(): void {
    const header = document.createElement('div');
    header.className = 'thugga-panel-header';
    const heading = document.createElement('h3');
    heading.className = 'thugga-panel-heading';
    heading.textContent = 'AI Archaeologist';
    const closeBtn = this.makeButton('Close', undefined, { compact: true, close: true }, () =>
      this.callbacks.onTogglePanel('guide')
    );
    header.append(heading, closeBtn);

    this.guideContext.className = 'thugga-section-label';
    this.guideContext.textContent = 'Focus: Full Dougga Ridge | Present | 0/5 finds';

    const quickCol = document.createElement('div');
    quickCol.className = 'thugga-col';
    const presets: Array<{ label: string; q: string }> = [
      { label: 'Why the Capitolium matters', q: 'Why is the Capitolium important in Dougga?' },
      { label: 'Pre-Roman Numidian Dougga', q: 'What was Dougga like before the Romans?' },
      { label: 'The Libyco-Punic Mausoleum', q: 'What makes the Libyco-Punic Mausoleum special?' },
    ];
    for (const item of presets) {
      quickCol.appendChild(
        this.makeButton(item.label, undefined, { compact: true }, () =>
          void this.submitGuideQuestion(item.q)
        )
      );
    }

    const inputRow = document.createElement('div');
    inputRow.className = 'thugga-input-row';
    this.guideInput.type = 'text';
    this.guideInput.className = 'thugga-text-input';
    this.guideInput.placeholder = 'Ask about Dougga or architecture...';
    this.guideInput.setAttribute('aria-label', 'Ask the AI Archaeologist a historical question');
    this.guideInput.addEventListener('keydown', (ev) => {
      ev.stopPropagation();
      if (ev.key === 'Enter') {
        ev.preventDefault();
        void this.submitGuideQuestion();
      }
    });
    inputRow.append(this.guideInput, this.guideAskBtn);

    this.guideResponse.className = 'thugga-guide-response';
    this.guideResponse.textContent =
      'Select a topic above or enter your own question about Dougga architecture and stratigraphy.';

    this.guidePanel.append(header, this.guideContext, quickCol, inputRow, this.guideResponse);
  }

  private buildSettingsPanel(): void {
    const header = document.createElement('div');
    header.className = 'thugga-panel-header';
    const heading = document.createElement('h3');
    heading.className = 'thugga-panel-heading';
    heading.textContent = 'Field Settings - Size & View';
    const closeBtn = this.makeButton('Close', undefined, { compact: true, close: true }, () =>
      this.callbacks.onTogglePanel('settings')
    );
    header.append(heading, closeBtn);

    const sectionTitle = document.createElement('p');
    sectionTitle.className = 'thugga-section-label';
    sectionTitle.textContent = 'Interface Text & Panel Size';

    const sizeRow = document.createElement('div');
    sizeRow.className = 'thugga-row';
    for (const preset of UI_SIZE_PRESETS) {
      const btn = this.makeButton(preset.label, undefined, {}, () =>
        this.callbacks.onSetUiSize(preset.id)
      );
      btn.dataset.uiSize = preset.id;
      this.sizeButtons.set(preset.id, btn);
      sizeRow.appendChild(btn);
    }

    this.settingsSizeStatus.className = 'thugga-body-copy';
    this.settingsSizeStatus.textContent =
      'Active: Large - Applies across desktop panels, landmark dossiers, and XR spatial cards.';

    const actionsRow = document.createElement('div');
    actionsRow.className = 'thugga-row';
    const arrivalBtn = this.makeButton('Arrival Vista', 'home', {}, () =>
      this.callbacks.onVisitVista('arrival')
    );
    actionsRow.append(this.settingsReconBtn, arrivalBtn);

    const xrPreviewRow = this.makeButton('Preview XR Spatial Layout', 'xr', { compact: true }, () =>
      this.callbacks.onToggleXrPreview?.(true)
    );

    this.settingsPanel.append(
      header,
      sectionTitle,
      sizeRow,
      this.settingsSizeStatus,
      actionsRow,
      xrPreviewRow
    );
  }

  async submitGuideQuestion(preset?: string): Promise<void> {
    if (this.isAskingGuide) return;
    const question = (preset ?? this.guideInput.value).trim();
    if (!question) {
      this.guideResponse.textContent = 'Enter a historical question first.';
      return;
    }

    this.isAskingGuide = true;
    this.guideAskBtn.disabled = true;
    this.guideResponse.textContent = 'Consulting curated archaeological archive...';

    try {
      const answer = await this.callbacks.onAskGuide(question);
      this.guideResponse.textContent = answer;
      if (!preset) this.guideInput.value = '';
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.guideResponse.textContent = msg;
    } finally {
      this.isAskingGuide = false;
      this.guideAskBtn.disabled = false;
    }
  }

  setMode(visible: boolean, xrPreviewActive = false): void {
    this.visible = visible;
    this.xrPreviewActive = xrPreviewActive;
    this.root.classList.toggle('is-hidden', !visible);
    this.previewBanner.hidden = !xrPreviewActive;
  }

  syncState(snap: ExplorationSnapshot): void {
    this.lastSnap = snap;
    this.root.dataset.uiSize = snap.uiSize;

    const periodInfo =
      HISTORICAL_PERIODS.find((p) => p.id === snap.activePeriod) ?? HISTORICAL_PERIODS[0];

    this.periodSubtitle.textContent = `${periodInfo.label} | ${
      snap.activePeriod === 'present' ? 'Archaeological Survey' : 'Historical Interpretation'
    }`;
    this.completionBadge.textContent = `${snap.completionPercent}%`;
    this.progressStats.textContent = `Landmarks ${snap.visitedLandmarks.length}/3 | Artefacts ${snap.discoveredArtefacts.length}/5`;
    this.progressStageText.textContent =
      snap.progressionStage.charAt(0).toUpperCase() + snap.progressionStage.slice(1);
    this.progressFill.style.width = `${snap.completionPercent}%`;
    this.hintLine.textContent = this.formatHint(snap);

    // Dock active buttons
    const anotherRightPanelOpen = snap.mapOpen || snap.guideOpen || snap.settingsOpen;
    const collectionActive =
      snap.collectionOpen || (snap.inspectedArtefactId !== null && !anotherRightPanelOpen);
    this.setButtonActive(this.dockButtons.get('timeline'), snap.timelineOpen);
    this.setButtonActive(this.dockButtons.get('map'), snap.mapOpen);
    this.setButtonActive(this.dockButtons.get('collection'), collectionActive);
    this.setButtonActive(this.dockButtons.get('guide'), snap.guideOpen);
    this.setButtonActive(this.dockButtons.get('settings'), snap.settingsOpen);

    for (const [id, btn] of this.dockLandmarkButtons.entries()) {
      this.setButtonActive(btn, snap.selectedLandmarkId === id);
    }

    // Drawer visibility
    this.timelinePanel.hidden = !snap.timelineOpen;
    this.mapPanel.hidden = !snap.mapOpen;
    this.collectionPanel.hidden = !collectionActive;
    this.guidePanel.hidden = !snap.guideOpen;
    this.settingsPanel.hidden = !snap.settingsOpen;

    // Timeline content
    for (const p of HISTORICAL_PERIODS) {
      this.setButtonActive(this.periodButtons.get(p.id), p.id === snap.activePeriod);
    }
    this.periodDesc.textContent = `${periodInfo.dateRange}: ${periodInfo.summary}`;
    this.periodNotice.textContent = periodInfo.interpretationNotice;

    // Settings content
    for (const preset of UI_SIZE_PRESETS) {
      this.setButtonActive(this.sizeButtons.get(preset.id), preset.id === snap.uiSize);
    }
    const activeSize =
      UI_SIZE_PRESETS.find((item) => item.id === snap.uiSize) ?? UI_SIZE_PRESETS[1];
    this.settingsSizeStatus.textContent = `Active: ${activeSize.label} - Applies across desktop panels, landmark dossiers, and XR spatial cards.`;
    this.setButtonLabel(
      this.settingsReconBtn,
      snap.reconstructionEnabled ? 'Interpretation: On' : 'Interpretation: Off'
    );
    this.setButtonActive(this.settingsReconBtn, snap.reconstructionEnabled);

    // Landmark Dossier content
    this.landmarkPanel.hidden = snap.selectedLandmarkId === null;
    if (snap.selectedLandmarkId) {
      const rec = LANDMARKS[snap.selectedLandmarkId];
      const detailIdx = snap.selectedDetailIndex % rec.architecturalDetails.length;
      const detail = rec.architecturalDetails[detailIdx];

      this.landmarkTitle.textContent = `${rec.name} (${rec.latinName})`;
      this.landmarkEra.textContent = rec.era;
      this.landmarkSummary.textContent = rec.periodNotes[snap.activePeriod];

      this.landmarkEvidence.replaceChildren();
      const evLabel = document.createElement('strong');
      evLabel.textContent = 'Archaeological Evidence: ';
      this.landmarkEvidence.append(evLabel, document.createTextNode(rec.evidenceNote));

      this.landmarkDetail.replaceChildren();
      const detLabel = document.createElement('strong');
      detLabel.textContent = `Detail ${detailIdx + 1}/${rec.architecturalDetails.length} - ${detail.label}: `;
      this.landmarkDetail.append(detLabel, document.createTextNode(detail.fact));

      this.setButtonLabel(
        this.landmarkReconBtn,
        snap.reconstructionEnabled ? 'Interpretation: On' : 'Interpretation: Off'
      );
      this.setButtonActive(this.landmarkReconBtn, snap.reconstructionEnabled);
    }

    // Collection & Inspect content
    this.collectionStatus.textContent = `Discovered ${snap.discoveredArtefacts.length} of 5 field artefacts`;
    const discoveredSet = new Set(snap.discoveredArtefacts);
    for (const id of Object.keys(ARTEFACTS) as ArtefactId[]) {
      const btn = this.artefactButtons.get(id);
      if (!btn) continue;
      const found = discoveredSet.has(id);
      this.setButtonLabel(btn, `${found ? '[+]' : '[ ]'} ${ARTEFACT_SHORT_NAMES[id]}`);
      this.setButtonActive(btn, id === snap.inspectedArtefactId);
      btn.classList.toggle('is-discovered', found);
    }

    this.currentArtefactId = snap.inspectedArtefactId;
    this.inspectCard.hidden = snap.inspectedArtefactId === null;
    if (snap.inspectedArtefactId) {
      const a = ARTEFACTS[snap.inspectedArtefactId];
      this.inspectTitle.textContent = a.name;
      this.inspectMeta.textContent = `${a.category} | ${a.material} | ${a.dimensions}`;
      this.inspectBody.textContent = `${a.evidenceSummary} ${a.historicalContext}`;
    }

    // Guide context
    const focusLabel = snap.selectedLandmarkId
      ? LANDMARKS[snap.selectedLandmarkId].name
      : 'Full Dougga Ridge';
    this.guideContext.textContent = `Focus: ${focusLabel} | ${periodInfo.shortLabel} | ${snap.discoveredArtefacts.length}/5 finds`;

    if (snap.lastNotification) {
      this.toastEl.textContent = snap.lastNotification;
      this.toastEl.hidden = false;
      this.toastTimer = 3.6;
    }

    this.redrawMiniMap();
  }

  private setButtonActive(btn: HTMLButtonElement | undefined, active: boolean): void {
    if (!btn) return;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  }

  private formatHint(snap: ExplorationSnapshot): string {
    if (snap.grabbedArtefactId) {
      return `Grabbed: ${ARTEFACTS[snap.grabbedArtefactId].name} - Rotate to examine`;
    }
    if (snap.inspectedArtefactId) {
      return `Inspecting ${ARTEFACTS[snap.inspectedArtefactId].name}: Drag or U/O/I/K | Esc return`;
    }
    if (snap.hoveredArtefactId) {
      return `Pointed: ${ARTEFACTS[snap.hoveredArtefactId].name} (Click/Pinch to inspect)`;
    }
    if (snap.hoveredLandmarkId) {
      return `Pointed: ${LANDMARKS[snap.hoveredLandmarkId].name} (Click/Pinch to survey)`;
    }
    if (snap.activeGesture) {
      return `Gesture active: ${snap.activeGesture}`;
    }
    return 'Click/Drag view | T Timeline | L Landmark | N Detail | F Artefact | V Settings';
  }

  private redrawMiniMap(): void {
    const ctx = this.mapCtx;
    if (!ctx) return;

    const w = this.mapCanvas.width;
    const h = this.mapCanvas.height;

    ctx.fillStyle = '#221d16';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(218, 193, 146, 0.18)';
    ctx.lineWidth = 1.25;
    for (let r = 34; r <= 172; r += 32) {
      ctx.beginPath();
      ctx.ellipse(w * 0.5, h * 0.52, r * 1.24, r * 0.72, 0.2, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(212, 190, 148, 0.52)';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    for (const seg of PATH_SEGMENTS) {
      const a = worldToMiniMapCoords(seg.from.x, seg.from.z, w, h);
      const b = worldToMiniMapCoords(seg.to.x, seg.to.z, w, h);
      ctx.beginPath();
      ctx.moveTo(a.u, a.v);
      ctx.lineTo(b.u, b.v);
      ctx.stroke();
    }

    const discovered = new Set(this.lastSnap?.discoveredArtefacts ?? []);
    for (const id of Object.keys(ARTEFACT_PLAN_POSITIONS) as ArtefactId[]) {
      const p = ARTEFACT_PLAN_POSITIONS[id];
      const pt = worldToMiniMapCoords(p.x, p.z, w, h);
      ctx.fillStyle = discovered.has(id) ? '#9bc58d' : '#dfb970';
      ctx.beginPath();
      ctx.arc(pt.u, pt.v, 5.5, 0, Math.PI * 2);
      ctx.fill();
    }

    const visited = new Set(this.lastSnap?.visitedLandmarks ?? []);
    const selected = this.lastSnap?.selectedLandmarkId;
    for (const id of Object.keys(LANDMARK_PLAN_POSITIONS) as LandmarkId[]) {
      const p = LANDMARK_PLAN_POSITIONS[id];
      const pt = worldToMiniMapCoords(p.x, p.z, w, h);
      ctx.fillStyle =
        id === selected ? '#f7d894' : visited.has(id) ? '#a6cb96' : '#d7cbb5';
      ctx.fillRect(pt.u - 6.5, pt.v - 6.5, 13, 13);

      ctx.fillStyle = '#f5efe3';
      ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(
        id === 'capitolium' ? 'Capitolium' : id === 'theatre' ? 'Theatre' : 'Mausoleum',
        pt.u + 11,
        pt.v + 4
      );
    }

    const cam = xb.core.camera;
    if (cam) {
      const player = worldToMiniMapCoords(cam.position.x, cam.position.z, w, h);
      cam.getWorldDirection(this.tempDir);
      const angle = Math.atan2(this.tempDir.x, this.tempDir.z);

      ctx.save();
      ctx.translate(player.u, player.v);
      ctx.rotate(-angle + Math.PI);
      ctx.fillStyle = '#6ec3ff';
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(7.5, 8);
      ctx.lineTo(-7.5, 8);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  update(dt: number): void {
    if (!this.visible && !this.xrPreviewActive) return;

    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) {
        this.toastEl.hidden = true;
      }
    }

    if (this.visible && !this.mapPanel.hidden) {
      const now = performance.now();
      if (now - this.lastMapDrawTime > 250) {
        this.lastMapDrawTime = now;
        this.redrawMiniMap();
      }
    }
  }

  dispose(): void {
    this.root.remove();
    this.previewBanner.remove();
  }
}
