import {
  ARTEFACTS,
  HISTORICAL_PERIODS,
  LANDMARKS,
  type ArtefactId,
  type LandmarkId,
  type PeriodId,
} from '../data/thuggaData';

export type ProgressionStage =
  | 'arrival'
  | 'landscape'
  | 'landmarks'
  | 'artefacts'
  | 'reconstructions'
  | 'complete';

export type UiSizePreset = 'standard' | 'large' | 'xlarge';

export const UI_SIZE_PRESETS: ReadonlyArray<{
  id: UiSizePreset;
  label: string;
  shortLabel: string;
  overlayScale: number;
  cardScale: number;
}> = [
  {
    id: 'standard',
    label: 'Standard',
    shortLabel: 'Standard',
    overlayScale: 0.80,
    cardScale: 0.82,
  },
  {
    id: 'large',
    label: 'Large',
    shortLabel: 'Large',
    overlayScale: 1.0,
    cardScale: 1.0,
  },
  {
    id: 'xlarge',
    label: 'Extra Large',
    shortLabel: 'XL',
    overlayScale: 1.14,
    cardScale: 1.18,
  },
];

const UI_SIZE_STORAGE_KEY = 'thugga.uiSize';

function readInitialUiSize(): UiSizePreset {
  try {
    if (typeof localStorage === 'undefined') return 'large';
    const raw = localStorage.getItem(UI_SIZE_STORAGE_KEY);
    if (raw === 'standard' || raw === 'large' || raw === 'xlarge') {
      return raw;
    }
  } catch {
    // Ignore storage access errors in restricted environments
  }
  return 'large';
}

function persistUiSize(size: UiSizePreset): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(UI_SIZE_STORAGE_KEY, size);
    }
  } catch {
    // Ignore storage access errors in restricted environments
  }
}

export interface ExplorationSnapshot {
  activePeriod: PeriodId;
  selectedLandmarkId: LandmarkId | null;
  hoveredLandmarkId: LandmarkId | null;
  selectedDetailIndex: number;
  hoveredArtefactId: ArtefactId | null;
  grabbedArtefactId: ArtefactId | null;
  inspectedArtefactId: ArtefactId | null;
  activeGesture: string | null;
  gestureSupportDetected: boolean;
  discoveredArtefacts: ArtefactId[];
  visitedLandmarks: LandmarkId[];
  viewedPeriods: PeriodId[];
  reconstructionEnabled: boolean;
  uiSize: UiSizePreset;
  timelineOpen: boolean;
  mapOpen: boolean;
  collectionOpen: boolean;
  guideOpen: boolean;
  settingsOpen: boolean;
  progressionStage: ProgressionStage;
  completionPercent: number;
  lastNotification: string | null;
}

export type ExplorationListener = (snapshot: ExplorationSnapshot) => void;

export class ExplorationStore {
  private activePeriod: PeriodId = 'present';
  private selectedLandmarkId: LandmarkId | null = null;
  private hoveredLandmarkId: LandmarkId | null = null;
  private selectedDetailIndex = 0;
  private hoveredArtefactId: ArtefactId | null = null;
  private grabbedArtefactId: ArtefactId | null = null;
  private inspectedArtefactId: ArtefactId | null = null;
  private activeGesture: string | null = null;
  private gestureSupportDetected = false;
  private discoveredArtefacts = new Set<ArtefactId>();
  private visitedLandmarks = new Set<LandmarkId>();
  private viewedPeriods = new Set<PeriodId>(['present']);
  private reconstructionEnabled = true;
  private uiSize: UiSizePreset = readInitialUiSize();
  private timelineOpen = false;
  private mapOpen = false;
  private collectionOpen = false;
  private guideOpen = false;
  private settingsOpen = false;
  private landscapeExplored = false;
  private lastNotification: string | null = null;
  private listeners = new Set<ExplorationListener>();

  subscribe(listener: ExplorationListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }

  markLandscapeExplored(): void {
    if (this.landscapeExplored) return;
    this.landscapeExplored = true;
    this.emit();
  }

  setPeriod(period: PeriodId, notify = true): void {
    const changed = this.activePeriod !== period;
    this.activePeriod = period;
    this.viewedPeriods.add(period);
    if (period !== 'present') {
      this.reconstructionEnabled = true;
    }
    if (changed && notify) {
      const info = HISTORICAL_PERIODS.find((p) => p.id === period);
      this.lastNotification = info
        ? `Historical layer: ${info.label} (Interpretation)`
        : null;
    }
    this.emit();
  }

  toggleReconstruction(enabled?: boolean): void {
    const next = enabled ?? !this.reconstructionEnabled;
    if (next === this.reconstructionEnabled) return;
    this.reconstructionEnabled = next;
    this.lastNotification = next
      ? 'Architectural interpretation enabled'
      : 'Standing archaeological state shown';
    this.emit();
  }

  setHoveredLandmark(id: LandmarkId | null): void {
    if (this.hoveredLandmarkId === id) return;
    this.hoveredLandmarkId = id;
    this.emit();
  }

  setHoveredArtefact(id: ArtefactId | null): void {
    if (this.hoveredArtefactId === id) return;
    this.hoveredArtefactId = id;
    this.emit();
  }

  setGrabbedArtefact(id: ArtefactId | null): void {
    if (this.grabbedArtefactId === id) return;
    this.grabbedArtefactId = id;
    this.emit();
  }

  setActiveGesture(gesture: string | null): void {
    if (this.activeGesture === gesture) return;
    this.activeGesture = gesture;
    this.emit();
  }

  setGestureSupportDetected(supported: boolean): void {
    if (this.gestureSupportDetected === supported) return;
    this.gestureSupportDetected = supported;
    this.emit();
  }

  selectLandmark(id: LandmarkId | null): void {
    if (this.selectedLandmarkId !== id) {
      this.selectedDetailIndex = 0;
    }
    this.selectedLandmarkId = id;
    if (id) {
      this.landscapeExplored = true;
      const firstVisit = !this.visitedLandmarks.has(id);
      this.visitedLandmarks.add(id);
      if (firstVisit) {
        this.lastNotification = `Landmark surveyed: ${LANDMARKS[id].name}`;
      }
    }
    this.emit();
  }

  cycleLandmarkDetail(): number {
    if (!this.selectedLandmarkId) {
      return 0;
    }
    const details = LANDMARKS[this.selectedLandmarkId].architecturalDetails;
    this.selectedDetailIndex = (this.selectedDetailIndex + 1) % details.length;
    this.lastNotification = `Detail: ${details[this.selectedDetailIndex].label}`;
    this.emit();
    return this.selectedDetailIndex;
  }

  inspectArtefact(id: ArtefactId | null): void {
    this.inspectedArtefactId = id;
    if (!id) {
      this.grabbedArtefactId = null;
    }
    if (id) {
      this.landscapeExplored = true;
      const isNew = !this.discoveredArtefacts.has(id);
      this.discoveredArtefacts.add(id);
      this.lastNotification = isNew
        ? `Artefact discovered: ${ARTEFACTS[id].name}`
        : `Inspecting: ${ARTEFACTS[id].name}`;
    }
    this.emit();
  }

  setUiSize(size: UiSizePreset, notify = true): void {
    const changed = this.uiSize !== size;
    this.uiSize = size;
    persistUiSize(size);
    if (changed && notify) {
      const preset = UI_SIZE_PRESETS.find((item) => item.id === size);
      this.lastNotification = preset ? `UI size: ${preset.label}` : null;
    }
    this.emit();
  }

  setPanelOpen(
    panel: 'timeline' | 'map' | 'collection' | 'guide' | 'settings',
    open?: boolean
  ): void {
    const current =
      panel === 'timeline'
        ? this.timelineOpen
        : panel === 'map'
          ? this.mapOpen
          : panel === 'collection'
            ? this.collectionOpen
            : panel === 'guide'
              ? this.guideOpen
              : this.settingsOpen;
    const next = open === undefined ? !current : open;
    if (next) {
      this.timelineOpen = panel === 'timeline';
      this.mapOpen = panel === 'map';
      this.collectionOpen = panel === 'collection';
      this.guideOpen = panel === 'guide';
      this.settingsOpen = panel === 'settings';
    } else {
      if (panel === 'timeline') this.timelineOpen = false;
      if (panel === 'map') this.mapOpen = false;
      if (panel === 'collection') this.collectionOpen = false;
      if (panel === 'guide') this.guideOpen = false;
      if (panel === 'settings') this.settingsOpen = false;
    }
    this.emit();
  }

  clearNotification(): void {
    if (!this.lastNotification) return;
    this.lastNotification = null;
    this.emit();
  }

  computeProgressionStage(): ProgressionStage {
    const allLandmarks = this.visitedLandmarks.size === Object.keys(LANDMARKS).length;
    const allArtefacts = this.discoveredArtefacts.size === Object.keys(ARTEFACTS).length;
    const allPeriods = this.viewedPeriods.size >= HISTORICAL_PERIODS.length;

    if (allLandmarks && allArtefacts && allPeriods) return 'complete';
    if (this.viewedPeriods.size > 1 && (this.visitedLandmarks.size > 0 || this.discoveredArtefacts.size > 0)) {
      if (allLandmarks && allArtefacts) return 'reconstructions';
    }
    if (this.discoveredArtefacts.size > 0 && allLandmarks) return 'artefacts';
    if (this.visitedLandmarks.size > 0) return 'landmarks';
    if (this.landscapeExplored) return 'landscape';
    return 'arrival';
  }

  computeCompletionPercent(): number {
    const landmarkWeight = this.visitedLandmarks.size / Object.keys(LANDMARKS).length;
    const artefactWeight = this.discoveredArtefacts.size / Object.keys(ARTEFACTS).length;
    const periodWeight = this.viewedPeriods.size / HISTORICAL_PERIODS.length;
    return Math.round((landmarkWeight * 0.4 + artefactWeight * 0.4 + periodWeight * 0.2) * 100);
  }

  getSnapshot(): ExplorationSnapshot {
    return {
      activePeriod: this.activePeriod,
      selectedLandmarkId: this.selectedLandmarkId,
      hoveredLandmarkId: this.hoveredLandmarkId,
      selectedDetailIndex: this.selectedDetailIndex,
      hoveredArtefactId: this.hoveredArtefactId,
      grabbedArtefactId: this.grabbedArtefactId,
      inspectedArtefactId: this.inspectedArtefactId,
      activeGesture: this.activeGesture,
      gestureSupportDetected: this.gestureSupportDetected,
      discoveredArtefacts: Array.from(this.discoveredArtefacts),
      visitedLandmarks: Array.from(this.visitedLandmarks),
      viewedPeriods: Array.from(this.viewedPeriods),
      reconstructionEnabled: this.reconstructionEnabled,
      uiSize: this.uiSize,
      timelineOpen: this.timelineOpen,
      mapOpen: this.mapOpen,
      collectionOpen: this.collectionOpen,
      guideOpen: this.guideOpen,
      settingsOpen: this.settingsOpen,
      progressionStage: this.computeProgressionStage(),
      completionPercent: this.computeCompletionPercent(),
      lastNotification: this.lastNotification,
    };
  }

  buildAiGuideContext(question: string) {
    const snap = this.getSnapshot();
    const landmark = snap.selectedLandmarkId ? LANDMARKS[snap.selectedLandmarkId] : null;
    const selectedDetail = landmark
      ? landmark.architecturalDetails[snap.selectedDetailIndex % landmark.architecturalDetails.length]?.label ?? null
      : null;

    return {
      question: question.trim(),
      context: {
        activePeriod: snap.activePeriod,
        activePeriodLabel:
          HISTORICAL_PERIODS.find((p) => p.id === snap.activePeriod)?.label ?? snap.activePeriod,
        selectedLandmark: landmark ? landmark.name : null,
        selectedArchitecturalDetail: selectedDetail,
        inspectedArtefact: snap.inspectedArtefactId
          ? ARTEFACTS[snap.inspectedArtefactId].name
          : null,
        visitedLandmarks: snap.visitedLandmarks.map((id) => LANDMARKS[id].name),
        discoveredArtefacts: snap.discoveredArtefacts.map((id) => ARTEFACTS[id].name),
        progressionStage: snap.progressionStage,
        completionPercent: snap.completionPercent,
      },
    };
  }
}
