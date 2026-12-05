import {test} from 'node:test';
import assert from 'node:assert/strict';
import {localAcceptance,counts,eligibleControls,weaveTrials} from '../local-contact-repair.mjs';

const hand={position:{x:.10,y:0,z:0},rotation:{x:20,y:1,z:10},
  fingers:{thumb:{spread:10,flex:[0,0,0]},index:{spread:0,flex:[48,70,20]},
    middle:{spread:0,flex:[0,0,0]},ring:{spread:15,flex:[50,56,20]},little:{spread:0,flex:[0,0,0]}}};
test('weaving tries folded digits without moving wrists or straight digits',()=>{
  const pose={leftHand:hand,rightHand:structuredClone(hand)};
  const report={between:{'ring:ring':15,'index:index':8},within:{leftHand:{'little:ring':11},rightHand:{}}};
  const controls=eligibleControls(pose,report);
  const proposals=[...weaveTrials(pose,controls,report)];
  assert.ok(proposals.length>0);
  for(const q of proposals)for(const h of ['leftHand','rightHand']){
    const a=pose[h],b=q[h];
    assert.deepEqual(b.position,a.position); assert.deepEqual(b.rotation,a.rotation);
    for(const f of ['thumb','middle','little'])assert.deepEqual(b.fingers[f],a.fingers[f]);
  }
});
test('local repair refuses new unrelated overlap or more overlap within either scope',()=>{
  const before={between:{'ring:ring':9},within:{leftHand:{'little:ring':8},rightHand:{}}};
  const controls=[['leftHand','ring'],['rightHand','ring']];
  const after={between:{'ring:ring':3},within:{leftHand:{'little:ring':6},rightHand:{}}};
  assert.deepEqual(counts(after),{between:3,within:6});
  assert.ok(localAcceptance(before,after,controls));
  assert.equal(localAcceptance(before,{...after,between:{'thumb:little':1}},controls),false);
  assert.equal(localAcceptance(before,{...after,within:{leftHand:{'little:ring':9},rightHand:{}}},controls),false);
});
