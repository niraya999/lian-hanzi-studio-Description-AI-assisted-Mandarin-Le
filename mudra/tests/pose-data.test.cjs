const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..', 'data');

test('Di Mu draft retains provenance and leaves unknown 3D transforms unset', () => {
  const draft = JSON.parse(fs.readFileSync(path.join(root, 'DI_MU_MUDRA_DRAFT_V0.1.json'), 'utf8'));
  assert.equal(draft.mudraId, 'DI_MU_MUDRA_DRAFT_V0.1');
  assert.equal(draft.names.chineseTraditional, '地母菩薩手印');
  assert.equal(draft.references[0].published, '2014-10-13');
  assert.equal(draft.pose.leftHand, null);
  assert.equal(draft.pose.rightHand, null);
  assert.equal(draft.approval.status, 'OWNER REVIEW REQUIRED');
  assert.ok(draft.poseVerification.unverified.length >= 3);
});

test('pose schema and master hand rig metadata are valid JSON with separated model/pose data', () => {
  const schema = JSON.parse(fs.readFileSync(path.join(root, 'pose-schema.json'), 'utf8'));
  const model = JSON.parse(fs.readFileSync(path.join(root, 'master-hand-rig-v0.1.json'), 'utf8'));
  assert.equal(schema.properties.schemaVersion.const, 'lhs-mudra-pose/1.0');
  assert.deepEqual(model.hands, ['left', 'right']);
  assert.match(model.poseStorage, /Separate JSON/);
});
