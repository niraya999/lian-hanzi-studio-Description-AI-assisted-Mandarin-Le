import {test} from 'node:test';
import assert from 'node:assert/strict';
import {videoSize,videoName} from '../video-export.mjs';
test('video dimensions preserve the view within the capture ceiling',()=>{
  assert.deepEqual(videoSize(1920,1080),{width:1280,height:720});
  assert.deepEqual(videoSize(375,633),{width:374,height:632});
  assert.deepEqual(videoSize(1200,2000),{width:576,height:960});
  assert.throws(()=>videoSize(0,0),/visible size/);
});
test('download filenames use the requested format and reject path separators',()=>{
  assert.equal(videoName('../My pose/ 1','mp4'),'My-pose-1-anjali-transition.mp4');
  assert.equal(videoName('','webm'),'mudra-anjali-transition.webm');
});
