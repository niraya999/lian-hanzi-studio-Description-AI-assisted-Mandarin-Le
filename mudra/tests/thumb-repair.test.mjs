import {test} from 'node:test';
import assert from 'node:assert/strict';
import {acceptsThumbRepair,thumbCandidates} from '../thumb-repair.mjs';

const hand={position:{x:.15,y:0,z:0},rotation:{x:0,y:5,z:0},fingers:{
  thumb:{spread:35,flex:[0,2,3]},index:{spread:4,flex:[0,0,0]},
}};
test('thumb-only search leaves the base pose and other controls untouched',()=>{
  const original={leftHand:hand,rightHand:structuredClone(hand)};
  const copy=structuredClone(original);
  const all=[...thumbCandidates(original)];
  assert.ok(all.length>0);
  for(const q of all)for(const h of ['leftHand','rightHand']){
    assert.deepEqual(q[h].position,original[h].position);
    assert.deepEqual(q[h].rotation,original[h].rotation);
    assert.deepEqual(q[h].fingers.index,original[h].fingers.index);
    assert.ok(Math.abs(q[h].fingers.thumb.spread)<=45);
    assert.ok(q[h].fingers.thumb.flex.every(v=>v>=0));
  }
  assert.deepEqual(original,copy);
});
test('does not exchange thumb intersections for other intersections',()=>{
  const base={'thumb:thumb':5,'index:thumb':1,'palm:palm':2};
  assert.ok(acceptsThumbRepair(base,{'palm:palm':2}));
  assert.ok(!acceptsThumbRepair(base,{'thumb:thumb':1}));
  assert.ok(!acceptsThumbRepair(base,{'ring:thumb':1}));
  assert.ok(!acceptsThumbRepair(base,{'index:ring':1}));
  assert.ok(!acceptsThumbRepair(base,{'palm:palm':3}));
});
