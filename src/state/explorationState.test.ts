import test from 'node:test';
import assert from 'node:assert/strict';
import { ExplorationStore } from './explorationState';

test('exploration progression advances from arrival through complete', () => {
  const store = new ExplorationStore();
  assert.equal(store.getSnapshot().progressionStage, 'arrival');
  assert.equal(store.getSnapshot().activePeriod, 'present');

  store.markLandscapeExplored();
  assert.equal(store.getSnapshot().progressionStage, 'landscape');

  store.selectLandmark('capitolium');
  assert.equal(store.getSnapshot().progressionStage, 'landmarks');
  assert.deepEqual(store.getSnapshot().visitedLandmarks, ['capitolium']);

  store.selectLandmark('theatre');
  store.selectLandmark('mausoleum');
  store.inspectArtefact('numidian-coin');
  assert.equal(store.getSnapshot().progressionStage, 'artefacts');

  store.inspectArtefact('punic-amphora');
  store.inspectArtefact('corinthian-capital');
  store.inspectArtefact('bilingual-stele');
  store.inspectArtefact('victory-relief');
  store.setPeriod('roman');
  assert.equal(store.getSnapshot().progressionStage, 'reconstructions');

  store.setPeriod('numidian');
  store.setPeriod('byzantine');
  const finalSnap = store.getSnapshot();
  assert.equal(finalSnap.progressionStage, 'complete');
  assert.equal(finalSnap.completionPercent, 100);
});

test('discoveries and visits deduplicate cleanly and build AI context', () => {
  const store = new ExplorationStore();
  store.selectLandmark('capitolium');
  store.selectLandmark('capitolium');
  store.inspectArtefact('bilingual-stele');
  store.inspectArtefact('bilingual-stele');
  store.setPeriod('byzantine');

  const payload = store.buildAiGuideContext('Why did the Byzantines fortify this area?');
  assert.equal(payload.context.activePeriod, 'byzantine');
  assert.equal(payload.context.selectedLandmark, 'The Capitolium');
  assert.equal(payload.context.selectedArchitecturalDetail, 'Hexastyle Pronaos');
  assert.equal(payload.context.visitedLandmarks.length, 1);
  assert.equal(payload.context.discoveredArtefacts.length, 1);
  assert.match(payload.question, /Byzantines/);
});

test('architectural detail cycling wraps and resets when switching landmarks', () => {
  const store = new ExplorationStore();
  assert.equal(store.cycleLandmarkDetail(), 0);

  store.selectLandmark('capitolium');
  assert.equal(store.getSnapshot().selectedDetailIndex, 0);
  assert.equal(store.cycleLandmarkDetail(), 1);
  assert.equal(store.cycleLandmarkDetail(), 2);
  assert.equal(store.cycleLandmarkDetail(), 0);

  store.cycleLandmarkDetail();
  assert.equal(store.getSnapshot().selectedDetailIndex, 1);
  assert.equal(
    store.buildAiGuideContext('Explain this detail').context.selectedArchitecturalDetail,
    'Tympanum Relief'
  );

  // Switching landmark resets detail index back to 0
  store.selectLandmark('theatre');
  assert.equal(store.getSnapshot().selectedDetailIndex, 0);
});

test('artefact hover, grab, release, and hand gesture status update cleanly', () => {
  const store = new ExplorationStore();
  store.setGestureSupportDetected(true);
  store.setActiveGesture('point');
  store.setHoveredArtefact('punic-amphora');
  assert.equal(store.getSnapshot().gestureSupportDetected, true);
  assert.equal(store.getSnapshot().activeGesture, 'point');
  assert.equal(store.getSnapshot().hoveredArtefactId, 'punic-amphora');

  store.inspectArtefact('punic-amphora');
  store.setGrabbedArtefact('punic-amphora');
  assert.equal(store.getSnapshot().grabbedArtefactId, 'punic-amphora');
  assert.equal(store.getSnapshot().inspectedArtefactId, 'punic-amphora');

  // Returning artefact clears active grab state cleanly
  store.inspectArtefact(null);
  assert.equal(store.getSnapshot().inspectedArtefactId, null);
  assert.equal(store.getSnapshot().grabbedArtefactId, null);
});

test('ui size presets and settings panel state update cleanly', () => {
  const store = new ExplorationStore();
  assert.equal(store.getSnapshot().uiSize, 'large');
  assert.equal(store.getSnapshot().settingsOpen, false);

  store.setPanelOpen('timeline');
  assert.equal(store.getSnapshot().timelineOpen, true);

  store.setPanelOpen('settings');
  assert.equal(store.getSnapshot().settingsOpen, true);
  assert.equal(store.getSnapshot().timelineOpen, false);

  store.setUiSize('xlarge');
  assert.equal(store.getSnapshot().uiSize, 'xlarge');
  assert.equal(store.getSnapshot().lastNotification, 'UI size: Extra Large');

  store.setUiSize('standard');
  assert.equal(store.getSnapshot().uiSize, 'standard');
  assert.equal(store.getSnapshot().lastNotification, 'UI size: Standard');
});
