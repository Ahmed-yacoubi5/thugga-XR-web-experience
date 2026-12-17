import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ARTEFACT_PLAN_POSITIONS,
  LANDMARK_PLAN_POSITIONS,
  getArtefactWorldPosition,
  getLandmarkWorldPosition,
  groundHeightAt,
  worldToMiniMapCoords,
} from './terrainMath';
import type { ArtefactId, LandmarkId } from '../data/thuggaData';

test('groundHeightAt produces finite terrain and terraced Forum plateau', () => {
  const arrivalY = groundHeightAt(0, 0);
  const forumY = groundHeightAt(0, -14);
  const farHillY = groundHeightAt(95, -95);

  assert.equal(Number.isFinite(arrivalY), true);
  assert.ok(Math.abs(forumY) < 0.25, `expected near-flat forum, got ${forumY}`);
  assert.ok(farHillY > forumY + 4, `expected outer hills to rise above forum, got ${farHillY}`);
});

test('landmarks maintain clear spatial separation (>= 18m)', () => {
  const ids = Object.keys(LANDMARK_PLAN_POSITIONS) as LandmarkId[];
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const a = getLandmarkWorldPosition(ids[i]);
      const b = getLandmarkWorldPosition(ids[j]);
      const dist = Math.hypot(a.x - b.x, a.z - b.z);
      assert.ok(dist >= 18, `landmarks ${ids[i]} and ${ids[j]} too close (${dist.toFixed(1)}m)`);
    }
  }
});

test('artefacts sit flush on terrain and outside landmark cores', () => {
  const artefactIds = Object.keys(ARTEFACT_PLAN_POSITIONS) as ArtefactId[];
  const landmarkIds = Object.keys(LANDMARK_PLAN_POSITIONS) as LandmarkId[];
  for (const aid of artefactIds) {
    const pos = getArtefactWorldPosition(aid);
    assert.equal(pos.y, groundHeightAt(pos.x, pos.z));
    for (const lid of landmarkIds) {
      const lpos = getLandmarkWorldPosition(lid);
      const dist = Math.hypot(pos.x - lpos.x, pos.z - lpos.z);
      assert.ok(dist >= 4.5, `artefact ${aid} overlaps landmark ${lid} (${dist.toFixed(1)}m)`);
    }
  }
});

test('worldToMiniMapCoords clamps cleanly inside map bounds', () => {
  const c1 = worldToMiniMapCoords(0, -14, 280, 220);
  assert.ok(c1.u > 0 && c1.u < 280);
  assert.ok(c1.v > 0 && c1.v < 220);

  const extreme = worldToMiniMapCoords(500, -500, 280, 220);
  assert.ok(extreme.u >= 0 && extreme.u <= 280);
  assert.ok(extreme.v >= 0 && extreme.v <= 220);
});
