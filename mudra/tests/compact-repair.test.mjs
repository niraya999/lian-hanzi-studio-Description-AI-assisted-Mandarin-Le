import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compactSeeds,maxCompactMove} from '../compact-repair.mjs';
const hand=x=>({position:{x,y:0,z:0},rotation:{x:0,y:0,z:0},fingers:{
 index:{spread:2,flex:[35,58,12]},middle:{spread:4,flex:[0,0,0]}
}});
const limits=()=>[85,95,70].map(max=>({min:0,max}));
test('compact seeds tuck only flagged folds and split root movement around the midpoint',()=>{
 const p={leftHand:hand(.2),rightHand:hand(-.1)};
 const out=[...compactSeeds(p,{leftHand:['index'],rightHand:['index']},limits)];
 assert.ok(out.length>1);
 for(const q of out){
  assert.ok(Math.abs(q.leftHand.position.x+q.rightHand.position.x-.1)<1e-8);
  assert.ok(q.leftHand.position.x-.2<=maxCompactMove+1e-8);
  assert.deepEqual(q.leftHand.fingers.middle,p.leftHand.fingers.middle);
  assert.notDeepEqual(q.leftHand.fingers.index,p.leftHand.fingers.index);
  assert.ok(q.leftHand.fingers.index.flex.every((a,i)=>a>=0&&a<=limits()[i].max));
 }
 assert.equal(p.leftHand.position.x,.2);
});
