import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compactFitCheck} from '../contact-fit.mjs';

test('holds palm contact and rejects tip-only fixes',()=>{
  const original={palm:[0,0,.003],shaft:[.09,.04]};
  assert.ok(compactFitCheck(original,{palm:[.01,.017,.014],shaft:[.065,.024]}));
  assert.ok(!compactFitCheck(original,{palm:[.038,.034,.033],shaft:[.066,.025]}));
  assert.ok(!compactFitCheck(original,{palm:[.01,.01,.01],shaft:[.14,.06]}));
  assert.ok(!compactFitCheck(original,{palm:[.01,.01,.01],shaft:[null,.01]}));
});
