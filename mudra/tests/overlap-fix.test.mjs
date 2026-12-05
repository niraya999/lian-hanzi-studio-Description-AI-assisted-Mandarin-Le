import {test} from 'node:test';
import assert from 'node:assert/strict';
import {findOverlapRepair} from '../overlap-fix.mjs';
const mk=(x,y,z)=>({position:{x,y,z},rotation:{x:3,y:15,z:-23},fingers:{thumb:{flex:[4,8,2],spread:15}}});
test('clean or unrepairable poses are not replaced',()=>{
 const pose={leftHand:mk(.1,0,0),rightHand:mk(-.1,0,0)};
 assert.deepEqual(findOverlapRepair(pose,()=>false),{status:'clean'});
 assert.deepEqual(findOverlapRepair(pose,()=>true),{status:'blocked'});
});
test('spatial adjustment is reversible and preserves orientation and articulation',()=>{
 const pose={leftHand:mk(.1,0,0),rightHand:mk(-.1,0,0),name:'Draft'};
 const before=structuredClone(pose);
 const r=findOverlapRepair(pose,v=>Math.hypot(...v)<.07);
 assert.equal(r.status,'fixed');
 assert.deepEqual(pose,before);
 assert.deepEqual(r.pose.leftHand.rotation,pose.leftHand.rotation);
 assert.deepEqual(r.pose.rightHand.fingers,pose.rightHand.fingers);
 assert.ok(r.maxMove>.034&&r.maxMove<.038);
 assert.equal(r.pose.leftHand.position.y,0);
});
test('repair distribution respects workspace limits even at the edge',()=>{
 const p={leftHand:mk(1.5,0,0),rightHand:mk(1.5,0,0)};
 const r=findOverlapRepair(p,v=>v[0]>=-.15);
 assert.equal(r.status,'fixed');assert.equal(r.pose.leftHand.position.x,1.5);assert.ok(r.pose.rightHand.position.x<1.35);
});

test('close repair mode does not silently pull a gesture apart',()=>{
 const p={leftHand:mk(.035,0,0),rightHand:mk(-.035,0,0)};
 const apart=v=>Math.hypot(...v)<.52;
 assert.equal(findOverlapRepair(p,apart).status,'fixed');
 assert.deepEqual(findOverlapRepair(p,apart,.11),{status:'blocked'});
});
