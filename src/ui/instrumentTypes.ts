import type { ArtefactId, LandmarkId, PeriodId } from '../data/thuggaData';
import type { UiSizePreset } from '../state/explorationState';

export interface SpatialInstrumentCallbacks {
  onSelectPeriod: (period: PeriodId) => void;
  onToggleReconstruction: () => void;
  onSelectLandmark: (id: LandmarkId | null) => void;
  onCycleLandmarkDetail: () => void;
  onVisitVista: (vistaId: 'arrival' | LandmarkId) => void;
  onInspectArtefact: (id: ArtefactId | null) => void;
  onRotateArtefact: (id: ArtefactId, deltaYaw: number, deltaPitch?: number) => void;
  onResetArtefactPose: (id: ArtefactId) => void;
  onSetUiSize: (size: UiSizePreset) => void;
  onTogglePanel: (panel: 'timeline' | 'map' | 'collection' | 'guide' | 'settings') => void;
  onAskGuide: (question: string) => Promise<string>;
  onToggleXrPreview?: (enabled?: boolean) => void;
}
