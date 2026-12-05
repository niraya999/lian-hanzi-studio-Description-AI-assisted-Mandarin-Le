import {test} from 'node:test';
import assert from 'node:assert/strict';
import {splitPanels,drawSplitTitles} from '../dual-preview.mjs';

test('front and side viewports cover the entire canvas, including odd widths',()=>{
  assert.deepEqual(splitPanels(359,256),[
    {x:0,y:0,width:179,height:256,label:'Front'},
    {x:179,y:0,width:180,height:256,label:'Side'}
  ]);
});
test('video overlay writes both camera titles and a divider, then restores context',()=>{
  const calls=[];
  const ctx={save:()=>calls.push('save'),restore:()=>calls.push('restore'),fillRect:(...args)=>calls.push(['rect',...args]),fillText:(...args)=>calls.push(args),measureText:()=>({width:32})};
  drawSplitTitles(ctx,600,300);
  assert.deepEqual(calls[1],['rect',300,0,1,300]);
  assert.equal(calls[3][0],'Front');assert.equal(calls[5][0],'Side');
  assert.equal(calls[3][1]+300,calls[5][1]);
  assert.equal(calls.at(-1),'restore');
});
