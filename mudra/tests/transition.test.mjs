import { test } from 'node:test';
import assert from 'node:assert/strict';
import { digits } from '../joint-limits.mjs';
import { chooseClearance, motionProgress, sameGesture, transitionDuration, transitionFrame } from '../transition.mjs';

const hand=(x,angle,flex)=>({position:{x,y:0,z:0},rotation:{x:angle,y:0,z:0},fingers:Object.fromEntries(digits.map(d=>[d,{spread:0,flex:[flex,0,0]}]))});
const start={leftHand:hand(.12,170,0),rightHand:hand(-.12,-170,0)};
const end={leftHand:hand(.3,-170,30),rightHand:hand(-.4,170,50)};

test('start and finish are exact, even when an intermediate route opens the wrists',()=>{
  assert.equal(transitionFrame(start,end,0,.17),start);
  assert.equal(transitionFrame(start,end,1,.17),end);
  assert.equal(motionProgress(0),0);
  assert.equal(motionProgress(239),0);
  assert.equal(motionProgress(transitionDuration),1);
});

test('midpoint is smooth, preserves anatomical sides and uses the shorter wrist rotation',()=>{
  const f=transitionFrame(start,end,.5,.1);
  assert.ok(Math.abs(f.leftHand.position.x-.31)<1e-10);
  assert.ok(Math.abs(f.rightHand.position.x+.36)<1e-10);
  assert.equal(f.leftHand.rotation.x,180);
  assert.equal(f.rightHand.rotation.x,-180);
  assert.equal(f.leftHand.fingers.index.flex[0],15);
  assert.equal(f.rightHand.fingers.index.flex[0],25);
  assert.equal(start.leftHand.fingers.index.flex[0],0);
  assert.equal(end.leftHand.rotation.x,-170);
});

test('direct playback is preferred; only a better sampled path adds clearance',()=>{
  assert.equal(chooseClearance(()=>false),0);
  assert.equal(chooseClearance(()=>true),0);
  assert.equal(chooseClearance((progress,offset)=>progress>.4 && offset<.095),.095);
});

test('identical gesture ignores metadata and treats equivalent rotations as equal',()=>{
  const copy=structuredClone(start);
  copy.name='Another name';
  copy.leftHand.rotation.z=360;
  assert.equal(sameGesture(start,copy),true);
  assert.equal(sameGesture(start,end),false);
});
