import {test} from 'node:test';
import assert from 'node:assert/strict';
import {splitContact,fitContactSteps} from '../paired-repair.mjs';

test('each surface receives half the penetration correction in opposite directions',()=>{
  const [a,b]=splitContact([0,1,0],.038);
  assert.ok(Math.abs(a[1]-.020)<1e-9);
  assert.ok(Math.abs(b[1]+.020)<1e-9);
  assert.ok(a.every((x,i)=>x+b[i]===0),'the pair midpoint stays fixed');
});
test('least squares maps the two goals to independent joint steps',()=>{
  const [a,b]=fitContactSteps([[.05,0],[0,-.05]],[.02,-.02],.0000001);
  assert.ok(Math.abs(a-.4)<.001);
  assert.ok(Math.abs(b-.4)<.001);
});
test('unavailable movement does not produce invalid control values',()=>{
  const [a,b]=fitContactSteps([[0,0],[.04,-.04]],[.018,-.018]);
  assert.equal(a,0);
  assert.ok(Number.isFinite(b)&&b>0);
});
