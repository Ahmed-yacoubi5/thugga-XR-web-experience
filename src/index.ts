import * as THREE from 'three';
import * as xb from 'xrblocks';
import { ArchaeologyAudio } from './audio/ArchaeologyAudio';
import {
  HISTORICAL_PERIODS,
  VISTAS,
  type ArtefactId,
  type LandmarkId,
  type PeriodId,
} from './data/thuggaData';
import {
  ExplorationStore,
  UI_SIZE_PRESETS,
  type ExplorationSnapshot,
  type UiSizePreset,
} from './state/explorationState';
import { createStoneMaterialSuite } from './textures/stoneTextures';
import { DesktopHud } from './ui/DesktopHud';
import { SpatialFieldInstrument } from './ui/SpatialFieldInstrument';
import type { SpatialInstrumentCallbacks } from './ui/instrumentTypes';
import { groundHeightAt } from './utils/terrainMath';
import { ArtefactManager } from './world/ArtefactManager';
import { DouggaEnvironment } from './world/DouggaEnvironment';
import { InteractiveLandmark } from './world/landmarks/LandmarkStructures';

interface WebGLProbeResult {
  isSoftwareGl: boolean;
  maxAnisotropy: number;
}

function probeWebGLCapabilities(): WebGLProbeResult {
  const canvas = document.createElement('canvas');
  try {
    const gl =
      (canvas.getContext('webgl2') as WebGL2RenderingContext | null) ||
      (canvas.getContext('webgl') as WebGLRenderingContext | null);
    if (!gl) {
      return { isSoftwareGl: true, maxAnisotropy: 1 };
    }

    let rendererName = '';
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    if (debugInfo) {
      rendererName = String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) ?? '');
    } else {
      rendererName = String(gl.getParameter(gl.RENDERER) ?? '');
    }

    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(
      rendererName
    );
    const anisoExt = gl.getExtension('EXT_texture_filter_anisotropic');
    const maxAnisotropy = anisoExt
      ? Math.min(8, Number(gl.getParameter(anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT)) || 4)
      : 1;

    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return { isSoftwareGl, maxAnisotropy };
  } catch {
    return { isSoftwareGl: false, maxAnisotropy: 4 };
  }
}

class ThuggaExperience extends xb.Script {
  private readonly store = new ExplorationStore();
  private readonly audio = new ArchaeologyAudio();
  private readonly materials: ReturnType<typeof createStoneMaterialSuite>;
  private readonly isSoftwareGl: boolean;
  private readonly maxAnisotropy: number;

  private readonly environment: DouggaEnvironment;
  private readonly landmarks = new Map<LandmarkId, InteractiveLandmark>();
  private readonly artefacts: ArtefactManager;
  private readonly instrument: SpatialFieldInstrument;
  private readonly desktopHud: DesktopHud;

  private unsubscribeStore: (() => void) | null = null;
  private activeCamTarget: THREE.Vector3 | null = null;
  private activeLookTarget: THREE.Vector3 | null = null;
  private readonly lookMatrix = new THREE.Matrix4();
  private readonly targetQuat = new THREE.Quaternion();
  private readonly upVec = new THREE.Vector3(0, 1, 0);

  private lastOpenPalmTime = 0;
  private lastFistTime = 0;
  private gestureHoveredTarget:
    | { kind: 'landmark'; id: LandmarkId }
    | { kind: 'artefact'; id: ArtefactId }
    | null = null;
  private sessionActive = false;
  private xrUiPreview = false;

  private readonly onKeyDownBound = (event: KeyboardEvent) => this.handleKeyDown(event);
  private readonly onPointerDownBound = () => {
    this.audio.startAmbience();
    this.cancelCameraGlide();
  };
  private readonly onGestureStartBound = (event: { detail: xb.GestureEventDetail }) => {
    const detail = event.detail;
    if (!detail) return;
    this.store.setActiveGesture(detail.name);

    if (detail.name === 'open-palm') {
      const now = performance.now();
      if (now - this.lastOpenPalmTime > 950) {
        this.lastOpenPalmTime = now;
        this.audio.startAmbience();
        this.audio.playSelectChime();
        this.store.setPanelOpen('timeline');
      }
    } else if (detail.name === 'point') {
      this.updatePointGestureHover();
    } else if (detail.name === 'fist') {
      const now = performance.now();
      const snap = this.store.getSnapshot();
      if (now - this.lastFistTime > 1100 && !snap.grabbedArtefactId) {
        this.lastFistTime = now;
        if (snap.inspectedArtefactId) {
          this.audio.playSelectChime();
          this.store.inspectArtefact(null);
        } else if (snap.timelineOpen) {
          this.store.setPanelOpen('timeline', false);
        }
      }
    }
  };
  private readonly onGestureUpdateBound = (event: { detail: xb.GestureEventDetail }) => {
    const detail = event.detail;
    if (!detail) return;
    if (detail.name === 'point') {
      this.updatePointGestureHover();
    }
  };
  private readonly onGestureEndBound = (event: { detail: xb.GestureEventDetail }) => {
    const detail = event.detail;
    if (!detail) return;
    if (detail.name === 'point') {
      this.clearPointGestureHover();
    }
    this.store.setActiveGesture(null);
  };

  constructor(isSoftwareGl: boolean, maxAnisotropy: number) {
    super();
    this.isSoftwareGl = isSoftwareGl;
    this.maxAnisotropy = maxAnisotropy;
    this.materials = createStoneMaterialSuite(maxAnisotropy);

    this.environment = new DouggaEnvironment(
      this.materials,
      this.isSoftwareGl,
      (vistaId) => {
        this.audio.startAmbience();
        this.audio.playSelectChime();
        this.visitVista(vistaId);
      }
    );

    const landmarkIds: LandmarkId[] = ['capitolium', 'theatre', 'mausoleum'];
    for (const id of landmarkIds) {
      const lm = new InteractiveLandmark(
        id,
        this.materials,
        (hoveredId) => this.store.setHoveredLandmark(hoveredId),
        (selectedId) => {
          this.audio.startAmbience();
          this.audio.playSelectChime();
          this.store.selectLandmark(selectedId);
        },
        () => {
          this.audio.startAmbience();
          this.audio.playSelectChime();
        }
      );
      this.landmarks.set(id, lm);
    }

    this.artefacts = new ArtefactManager(this.materials, this.maxAnisotropy, {
      onInspect: (id) => {
        this.audio.startAmbience();
        this.audio.playArtefactDiscovery();
        this.store.inspectArtefact(id);
      },
      onHover: (id) => this.store.setHoveredArtefact(id),
      onGrabChange: (id) => this.store.setGrabbedArtefact(id),
      onTouchFeedback: () => {
        this.audio.startAmbience();
        this.audio.playSelectChime();
      },
    });

    const instrumentCallbacks: SpatialInstrumentCallbacks = {
      onSelectPeriod: (period) => {
        this.audio.startAmbience();
        this.audio.playPeriodShift();
        this.store.setPeriod(period);
      },
      onToggleReconstruction: () => {
        this.audio.startAmbience();
        this.audio.playSelectChime();
        this.store.toggleReconstruction();
      },
      onSelectLandmark: (id) => {
        this.audio.startAmbience();
        this.audio.playSelectChime();
        this.store.selectLandmark(id);
      },
      onCycleLandmarkDetail: () => {
        this.audio.startAmbience();
        this.audio.playSelectChime();
        this.store.cycleLandmarkDetail();
      },
      onVisitVista: (vistaId) => {
        this.audio.startAmbience();
        this.audio.playSelectChime();
        this.visitVista(vistaId);
      },
      onInspectArtefact: (id) => {
        this.audio.startAmbience();
        if (id) {
          this.audio.playArtefactDiscovery();
        } else {
          this.audio.playSelectChime();
        }
        this.store.inspectArtefact(id);
      },
      onRotateArtefact: (id, deltaYaw, deltaPitch = 0) => {
        this.artefacts.rotateInspected(id, deltaYaw, deltaPitch);
      },
      onResetArtefactPose: (id) => {
        this.audio.playSelectChime();
        this.artefacts.resetInspectedOrientation(id);
      },
      onSetUiSize: (size) => {
        this.audio.startAmbience();
        this.audio.playSelectChime();
        this.store.setUiSize(size);
      },
      onTogglePanel: (panel) => {
        this.audio.startAmbience();
        this.audio.playSelectChime();
        this.store.setPanelOpen(panel);
      },
      onAskGuide: (question) => this.askArchaeologistGuide(question),
      onToggleXrPreview: (enabled) => this.setXrUiPreview(enabled ?? !this.xrUiPreview),
    };

    this.instrument = new SpatialFieldInstrument(instrumentCallbacks);
    this.desktopHud = new DesktopHud(instrumentCallbacks);
  }

  init(): void {
    this.add(this.environment);
    for (const lm of this.landmarks.values()) {
      this.add(lm);
    }
    this.add(this.artefacts);
    this.add(this.instrument);

    const gestureSystemAvailable = Boolean(xb.core.gestureRecognition);
    this.store.setGestureSupportDetected(gestureSystemAvailable);

    this.unsubscribeStore = this.store.subscribe((snap) => this.syncAll(snap));
    document.body.dataset.state = 'landing';

    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('pointerdown', this.onPointerDownBound, { passive: true });
    xb.core.gestureRecognition?.addEventListener('gesturestart', this.onGestureStartBound);
    xb.core.gestureRecognition?.addEventListener('gestureupdate', this.onGestureUpdateBound);
    xb.core.gestureRecognition?.addEventListener('gestureend', this.onGestureEndBound);

    const w = window as unknown as Record<string, unknown>;
    w.__THUGGA_VALIDATE_UI__ = () => xb.ui.validate();
    w.__THUGGA_DEBUG__ = {
      getSnapshot: () => this.store.getSnapshot(),
      visitVista: (id: 'arrival' | LandmarkId) => this.visitVista(id),
      selectLandmark: (id: LandmarkId | null) => this.store.selectLandmark(id),
      cycleDetail: () => this.store.cycleLandmarkDetail(),
      inspectArtefact: (id: ArtefactId | null) => this.store.inspectArtefact(id),
      rotateInspected: (deltaYaw: number, deltaPitch = 0) => {
        const cur = this.store.getSnapshot().inspectedArtefactId;
        if (cur) this.artefacts.rotateInspected(cur, deltaYaw, deltaPitch);
      },
      setPeriod: (p: PeriodId) => this.store.setPeriod(p),
      setUiSize: (size: UiSizePreset) => this.store.setUiSize(size),
      togglePanel: (panel: 'timeline' | 'map' | 'collection' | 'guide' | 'settings') =>
        this.store.setPanelOpen(panel),
      setXrUiPreview: (enabled: boolean) => this.setXrUiPreview(enabled),
    };
  }

  private setXrUiPreview(enabled: boolean): void {
    this.xrUiPreview = enabled;
    this.syncPresentationMode();
  }

  private syncPresentationMode(): void {
    const isPresenting = Boolean(xb.core.renderer?.xr?.isPresenting);
    const useSpatial = this.sessionActive && (isPresenting || this.xrUiPreview);
    const useDesktop = this.sessionActive && !useSpatial;
    this.instrument.setSpatialUiActive(useSpatial);
    this.desktopHud.setMode(useDesktop, this.sessionActive && !isPresenting && this.xrUiPreview);
    document.body.dataset.hudMode = useSpatial ? 'xr-spatial' : useDesktop ? 'desktop' : 'landing';
  }

  onSimulatorStarted(): void {
    this.sessionActive = true;
    document.body.dataset.state = 'exploring';
    this.syncPresentationMode();
    void this.attachSimulatorSettingsUiSize();

    const sim = xb.core.simulator;
    if (sim?.simulatorScene) {
      sim.simulatorScene.visible = false;
    }

    const cam = xb.core.camera;
    if (cam) {
      const arrival = VISTAS[0];
      const y = groundHeightAt(arrival.position.x, arrival.position.z) + 1.55;
      cam.position.set(arrival.position.x, y, arrival.position.z);
      cam.lookAt(
        arrival.lookAt.x,
        groundHeightAt(arrival.lookAt.x, arrival.lookAt.z) + 4.2,
        arrival.lookAt.z
      );
    }
  }

  onXRSessionStarted(): void {
    this.sessionActive = true;
    this.xrUiPreview = false;
    document.body.dataset.state = 'exploring';
    this.syncPresentationMode();
    this.audio.startAmbience();
  }

  private syncAll(snap: ExplorationSnapshot): void {
    const sizePreset =
      UI_SIZE_PRESETS.find((item) => item.id === snap.uiSize) ?? UI_SIZE_PRESETS[1];
    this.environment.setHistoricalPeriod(snap.activePeriod, snap.reconstructionEnabled);
    for (const [id, lm] of this.landmarks.entries()) {
      lm.setPeriodState(snap.activePeriod, snap.reconstructionEnabled);
      lm.setSelectionState(snap.selectedLandmarkId === id, snap.hoveredLandmarkId === id);
      lm.setUiScale(sizePreset.cardScale);
      if (snap.selectedLandmarkId === id) {
        lm.setDetailIndex(snap.selectedDetailIndex);
      }
    }
    this.artefacts.syncState(
      snap.inspectedArtefactId,
      snap.discoveredArtefacts,
      snap.hoveredArtefactId
    );
    this.desktopHud.syncState(snap);
    this.instrument.syncState(snap);
    this.syncSimulatorSettingsUiSize(snap.uiSize);

    const ds = document.body.dataset;
    ds.period = snap.activePeriod;
    ds.uiSize = snap.uiSize;
    ds.landmarks = String(snap.visitedLandmarks.length);
    ds.artefacts = String(snap.discoveredArtefacts.length);
    ds.progression = snap.progressionStage;
    ds.completion = String(snap.completionPercent);
    ds.selectedLandmark = snap.selectedLandmarkId ?? '';
    ds.detailIndex = String(snap.selectedDetailIndex);
    ds.inspectedArtefact = snap.inspectedArtefactId ?? '';
    ds.activeGesture = snap.activeGesture ?? '';
  }

  private async attachSimulatorSettingsUiSize(): Promise<void> {
    if (typeof document === 'undefined' || !('customElements' in window)) return;
    try {
      await customElements.whenDefined('xrblocks-simulator-settings');
    } catch {
      return;
    }

    const el = document.querySelector('xrblocks-simulator-settings') as
      | (HTMLElement & { updateComplete?: Promise<unknown> })
      | null;
    if (!el) return;
    if (el.updateComplete) {
      await el.updateComplete;
    }

    const shadow = el.shadowRoot;
    const panel = shadow?.querySelector('.panel');
    if (!shadow || !panel || panel.querySelector('#thugga-ui-size-group')) {
      return;
    }

    if (!shadow.querySelector('#thugga-sim-ui-size-style')) {
      const style = document.createElement('style');
      style.id = 'thugga-sim-ui-size-style';
      style.textContent = `
        .thugga-size-row {
          display: flex;
          gap: 0.4rem;
          width: 100%;
        }
        .thugga-size-btn {
          flex: 1 1 0;
          border: 1px solid rgba(255, 255, 255, 0.22);
          background: rgba(255, 255, 255, 0.08);
          color: #fff;
          border-radius: 999px;
          padding: 0.45rem 0.6rem;
          font-size: 0.85rem;
          font-weight: 500;
          cursor: pointer;
          text-transform: none;
          transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
        }
        .thugga-size-btn:hover {
          background: rgba(255, 255, 255, 0.18);
        }
        .thugga-size-btn.active {
          background: #c9a059;
          border-color: #e6c483;
          color: #1a150e;
          font-weight: 700;
        }
      `;
      shadow.appendChild(style);
    }

    const group = document.createElement('div');
    group.className = 'form-group';
    group.id = 'thugga-ui-size-group';

    const label = document.createElement('label');
    label.textContent = 'UI Text & Panel Size';
    group.appendChild(label);

    const row = document.createElement('div');
    row.className = 'thugga-size-row';

    for (const preset of UI_SIZE_PRESETS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'thugga-size-btn';
      btn.dataset.uiSize = preset.id;
      btn.textContent = preset.label;
      btn.addEventListener('click', () => {
        this.audio.startAmbience();
        this.audio.playSelectChime();
        this.store.setUiSize(preset.id);
      });
      row.appendChild(btn);
    }

    group.appendChild(row);
    panel.appendChild(group);

    this.syncSimulatorSettingsUiSize(this.store.getSnapshot().uiSize);
  }

  private syncSimulatorSettingsUiSize(size: UiSizePreset): void {
    const el = document.querySelector('xrblocks-simulator-settings');
    const buttons = el?.shadowRoot?.querySelectorAll<HTMLButtonElement>('.thugga-size-btn');
    if (!buttons) return;
    buttons.forEach((btn) => {
      const active = btn.dataset.uiSize === size;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  private visitVista(vistaId: 'arrival' | LandmarkId): void {
    const vista = VISTAS.find((v) => v.id === vistaId);
    if (!vista) return;

    this.store.markLandscapeExplored();
    const camY = groundHeightAt(vista.position.x, vista.position.z) + 1.55;
    const lookY = groundHeightAt(vista.lookAt.x, vista.lookAt.z) + 3.4;

    if (xb.core.renderer?.xr?.isPresenting) {
      // Avoid overriding headset tracking in active WebXR presentation
      return;
    }

    this.activeCamTarget = new THREE.Vector3(vista.position.x, camY, vista.position.z);
    this.activeLookTarget = new THREE.Vector3(vista.lookAt.x, lookY, vista.lookAt.z);
  }

  private cancelCameraGlide(): void {
    this.activeCamTarget = null;
    this.activeLookTarget = null;
  }

  private raycastPointedTarget():
    | { kind: 'landmark'; id: LandmarkId }
    | { kind: 'artefact'; id: ArtefactId }
    | null {
    for (const controllerId of [0, 1]) {
      const hit = xb.user.getRayIntersection(controllerId);
      let cursor: THREE.Object3D | null = hit?.object ?? null;
      while (cursor) {
        if (cursor instanceof InteractiveLandmark) {
          return { kind: 'landmark', id: cursor.landmarkId };
        }
        if ('artefactId' in cursor && typeof (cursor as { artefactId?: unknown }).artefactId === 'string') {
          return {
            kind: 'artefact',
            id: (cursor as { artefactId: ArtefactId }).artefactId,
          };
        }
        cursor = cursor.parent;
      }
    }
    return null;
  }

  private updatePointGestureHover(): void {
    const hit = this.raycastPointedTarget();
    if (hit?.kind === 'landmark') {
      if (this.gestureHoveredTarget?.kind === 'artefact') {
        this.store.setHoveredArtefact(null);
      }
      this.gestureHoveredTarget = hit;
      this.store.setHoveredLandmark(hit.id);
    } else if (hit?.kind === 'artefact') {
      if (this.gestureHoveredTarget?.kind === 'landmark') {
        this.store.setHoveredLandmark(null);
      }
      this.gestureHoveredTarget = hit;
      this.store.setHoveredArtefact(hit.id);
    } else {
      this.clearPointGestureHover();
    }
  }

  private clearPointGestureHover(): void {
    if (!this.gestureHoveredTarget) return;
    if (this.gestureHoveredTarget.kind === 'landmark') {
      this.store.setHoveredLandmark(null);
    } else {
      this.store.setHoveredArtefact(null);
    }
    this.gestureHoveredTarget = null;
  }

  private async askArchaeologistGuide(question: string): Promise<string> {
    const payload = this.store.buildAiGuideContext(question);
    const response = await fetch('/api/guide/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const data = (await response.json().catch(() => ({}))) as {
      answer?: string;
      error?: string;
    };

    if (!response.ok) {
      throw new Error(
        data.error || `Archaeological guide request failed (HTTP ${response.status}).`
      );
    }
    if (!data.answer) {
      throw new Error('Archaeological guide returned no text.');
    }
    return data.answer;
  }

  private handleKeyDown(event: KeyboardEvent): void {
    const activeEl = document.activeElement;
    if (
      activeEl instanceof HTMLInputElement ||
      activeEl instanceof HTMLTextAreaElement ||
      (activeEl instanceof HTMLElement && activeEl.isContentEditable)
    ) {
      return;
    }

    if (
      event.code === 'KeyW' ||
      event.code === 'KeyA' ||
      event.code === 'KeyS' ||
      event.code === 'KeyD' ||
      event.code === 'ArrowUp' ||
      event.code === 'ArrowDown' ||
      event.code === 'ArrowLeft' ||
      event.code === 'ArrowRight'
    ) {
      this.cancelCameraGlide();
      return;
    }

    if (event.code === 'Digit1') {
      this.audio.playPeriodShift();
      this.store.setPeriod(HISTORICAL_PERIODS[0].id);
    } else if (event.code === 'Digit2') {
      this.audio.playPeriodShift();
      this.store.setPeriod(HISTORICAL_PERIODS[1].id);
    } else if (event.code === 'Digit3') {
      this.audio.playPeriodShift();
      this.store.setPeriod(HISTORICAL_PERIODS[2].id);
    } else if (event.code === 'Digit4') {
      this.audio.playPeriodShift();
      this.store.setPeriod(HISTORICAL_PERIODS[3].id);
    } else if (event.code === 'KeyT') {
      this.audio.playSelectChime();
      this.store.setPanelOpen('timeline');
    } else if (event.code === 'KeyM') {
      this.audio.playSelectChime();
      this.store.setPanelOpen('map');
    } else if (event.code === 'KeyC') {
      this.audio.playSelectChime();
      this.store.setPanelOpen('collection');
    } else if (event.code === 'KeyG') {
      this.audio.playSelectChime();
      this.store.setPanelOpen('guide');
    } else if (event.code === 'KeyV') {
      this.audio.playSelectChime();
      this.store.setPanelOpen('settings');
    } else if (event.code === 'KeyR') {
      this.audio.playSelectChime();
      this.store.toggleReconstruction();
    } else if (event.code === 'KeyL') {
      const order: LandmarkId[] = ['capitolium', 'theatre', 'mausoleum'];
      const cur = this.store.getSnapshot().selectedLandmarkId;
      const next = cur ? order[(order.indexOf(cur) + 1) % order.length] : order[0];
      this.audio.playSelectChime();
      this.visitVista(next);
      this.store.selectLandmark(next);
    } else if (event.code === 'KeyN') {
      const snap = this.store.getSnapshot();
      this.audio.playSelectChime();
      if (!snap.selectedLandmarkId) {
        this.visitVista('capitolium');
        this.store.selectLandmark('capitolium');
      } else {
        this.store.cycleLandmarkDetail();
      }
    } else if (event.code === 'KeyF') {
      const snap = this.store.getSnapshot();
      if (snap.inspectedArtefactId && !event.shiftKey) {
        this.audio.playSelectChime();
        this.store.inspectArtefact(null);
      } else {
        const camPos = xb.core.camera?.position ?? new THREE.Vector3(0, 1.5, 0);
        const excludeDiscovered = !snap.inspectedArtefactId;
        const targetId = this.artefacts.getNearestArtefactId(
          camPos,
          excludeDiscovered,
          snap.discoveredArtefacts
        );
        if (targetId) {
          this.audio.playArtefactDiscovery();
          this.store.inspectArtefact(targetId);
        }
      }
    } else if (event.code === 'KeyU' || event.code === 'KeyO' || event.code === 'KeyI' || event.code === 'KeyK' || event.code === 'KeyP') {
      const inspectedId = this.store.getSnapshot().inspectedArtefactId;
      if (!inspectedId) return;
      if (event.code === 'KeyU') {
        this.artefacts.rotateInspected(inspectedId, -0.5, 0);
      } else if (event.code === 'KeyO') {
        this.artefacts.rotateInspected(inspectedId, 0.5, 0);
      } else if (event.code === 'KeyI') {
        this.artefacts.rotateInspected(inspectedId, 0, -0.35);
      } else if (event.code === 'KeyK') {
        this.artefacts.rotateInspected(inspectedId, 0, 0.35);
      } else if (event.code === 'KeyP') {
        this.audio.playSelectChime();
        this.artefacts.resetInspectedOrientation(inspectedId);
      }
    } else if (event.code === 'Escape') {
      const snap = this.store.getSnapshot();
      if (this.xrUiPreview) {
        this.setXrUiPreview(false);
      } else if (snap.inspectedArtefactId) {
        this.store.inspectArtefact(null);
      } else if (snap.selectedLandmarkId) {
        this.store.selectLandmark(null);
      }
    }
  }

  update(): void {
    if (!this.sessionActive) return;

    const dt = Math.min(xb.getDeltaTime() || 0.016, 0.1);
    const cam = xb.core.camera;
    const isPresenting = Boolean(xb.core.renderer?.xr?.isPresenting);

    this.desktopHud.update(dt);

    if (cam && !isPresenting) {
      if (this.activeCamTarget && this.activeLookTarget) {
        const t = 1 - Math.exp(-4.5 * dt);
        cam.position.lerp(this.activeCamTarget, t);
        this.lookMatrix.lookAt(cam.position, this.activeLookTarget, this.upVec);
        this.targetQuat.setFromRotationMatrix(this.lookMatrix);
        cam.quaternion.slerp(this.targetQuat, t);

        if (cam.position.distanceTo(this.activeCamTarget) < 0.08) {
          this.cancelCameraGlide();
        }
      } else {
        // Gentle terrain grounding in desktop simulator mode
        const floorY = groundHeightAt(cam.position.x, cam.position.z) + 1.45;
        if (cam.position.y < floorY) {
          cam.position.y = THREE.MathUtils.damp(cam.position.y, floorY, 8, dt);
        }
        if (Math.hypot(cam.position.x, cam.position.z) > 1.8) {
          this.store.markLandscapeExplored();
        }
      }
    }
  }

  dispose(): void {
    this.unsubscribeStore?.();
    this.desktopHud.dispose();
    this.audio.dispose();
    this.materials.dispose();
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('pointerdown', this.onPointerDownBound);
    xb.core.gestureRecognition?.removeEventListener('gesturestart', this.onGestureStartBound);
    xb.core.gestureRecognition?.removeEventListener('gestureupdate', this.onGestureUpdateBound);
    xb.core.gestureRecognition?.removeEventListener('gestureend', this.onGestureEndBound);
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const { isSoftwareGl, maxAnisotropy } = probeWebGLCapabilities();

  const options = new xb.Options();
  options.antialias = !isSoftwareGl;
  options.enableVR();
  options.enableHands();
  options.enableGestures();
  options.gestures.setGestureEnabled('pinch', true);
  options.gestures.setGestureEnabled('open-palm', true);
  options.gestures.setGestureEnabled('fist', true);
  options.gestures.setGestureEnabled('point', true);
  options.enableReticles();
  options.setAppTitle('THUGGA — Echoes of an Ancient City');
  options.setAppDescription(
    'Immersive archaeological exploration of ancient Dougga, Tunisia — Numidian, Roman, and Byzantine strata.'
  );
  options.xrButton.showEnterSimulatorButton = true;

  const params = new URLSearchParams(window.location.search);
  if (params.get('autostart') === '1') {
    options.xrButton.alwaysAutostartSimulator = true;
  }

  xb.add(new ThuggaExperience(isSoftwareGl, maxAnisotropy));
  void xb.init(options);
});
