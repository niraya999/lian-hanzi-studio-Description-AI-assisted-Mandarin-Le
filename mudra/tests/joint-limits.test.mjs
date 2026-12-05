import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {digits,limitsFor,enforceFingerLimits} from '../joint-limits.mjs';

const pose=()=>{
  const create=()=>({rotation:{x:20,y:0,z:0},fingers:Object.fromEntries(digits.map(f=>[f,{spread:0,flex:[0,25,0]}]))});
  return {flexConvention:'palm-v1',leftHand:create(),rightHand:create()};
};
test('every joint is clamped independently, with separate thumb ranges',()=>{
 const p=pose();
 for(const side of [p.leftHand,p.rightHand])for(const f of digits)side.fingers[f]={spread:999,flex:[-35,121,105]};
 assert.equal(enforceFingerLimits(p),10);
 for(const side of [p.leftHand,p.rightHand])for(const f of digits){
  assert.equal(side.fingers[f].spread,45);
  assert.deepEqual(side.fingers[f].flex,[0,limitsFor(f)[1].max,70]);
 }
 assert.equal(enforceFingerLimits(p),0);
});
test('ordinary pose and wrist values stay unchanged; malformed angles become neutral',()=>{
 const p=pose(), a=structuredClone(p);
 assert.equal(enforceFingerLimits(p),0);
 assert.deepEqual(p,a);
 p.leftHand.fingers={index:{spread:NaN,flex:[undefined,'60',Infinity]}};
 assert.equal(enforceFingerLimits(p),5);
 assert.deepEqual(p.leftHand.fingers.index,{spread:0,flex:[0,0,0]});
 assert.throws(()=>enforceFingerLimits({leftHand:[],rightHand:{}}),/Missing hand transforms/);
});
test('schema matches runtime limit for every flexion slot',async()=>{
 const schema=JSON.parse(await readFile(new URL('../data/pose-schema.json',import.meta.url)));
 for(const digit of digits){
  const ref=schema.$defs.hand.properties.fingers.properties[digit].$ref.split('/').at(-1);
  assert.deepEqual(schema.$defs[ref].properties.flex.prefixItems.map(({minimum,maximum})=>[minimum,maximum]),limitsFor(digit).map(({min,max})=>[min,max]));
 }
});
