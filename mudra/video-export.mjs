const videoTypes=[
  ['video/mp4;codecs=avc1.420028','mp4'],
  ['video/webm;codecs=vp8','webm'],
  ['video/webm','webm']
];

export function videoSize(width,height){
  if(!width||!height)throw new Error('The 3D view has no visible size.');
  const scale=Math.min(1,1280/width,960/height);
  const even=n=>Math.max(2,Math.floor(n*scale/2)*2);
  return {width:even(width),height:even(height)};
}

export function videoName(id,extension){
  const stem=String(id||'mudra').replace(/[^a-zA-Z0-9_-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,80)||'mudra';
  return stem+'-anjali-transition.'+extension;
}

export function supportsVideoExport(){
  return typeof globalThis.MediaRecorder==='function'&&typeof globalThis.HTMLCanvasElement?.prototype.captureStream==='function';
}

// Only local pixels from the 3D canvas: no screen share, audio, or uploads.
export function startVideo(source,overlay=null){
  const canvas=document.createElement('canvas');
  Object.assign(canvas,videoSize(source.width,source.height));
  const ctx=canvas.getContext('2d',{alpha:false});
  if(!ctx)throw new Error('Video canvas unavailable.');
  const draw=()=>{
    ctx.drawImage(source,0,0,canvas.width,canvas.height);
    overlay?.(ctx,canvas.width,canvas.height);
  };
  draw();
  const stream=canvas.captureStream(30);
  const closeTracks=()=>stream.getTracks().forEach(track=>track.stop());
  let recorder,extension;
  for(const [mimeType,ext] of videoTypes){
    if(MediaRecorder.isTypeSupported&&!MediaRecorder.isTypeSupported(mimeType))continue;
    try{
      const candidate=new MediaRecorder(stream,{mimeType,videoBitsPerSecond:4_000_000});
      candidate.start();
      recorder=candidate;extension=ext;break;
    }catch{}
  }
  if(!recorder){closeTracks();throw new Error('This browser has no compatible video encoder.');}
  let resolve,error=false,aborted=false,finished=false;
  const done=new Promise(r=>resolve=r),parts=[];
  const settle=value=>{if(finished)return;finished=true;closeTracks();resolve(value);};
  recorder.ondataavailable=event=>{if(!aborted&&event.data.size)parts.push(event.data);};
  recorder.onerror=()=>{error=true;settle(null);};
  recorder.onstop=()=>{
    const type=(recorder.mimeType||parts[0]?.type||'').split(';')[0];
    settle(!error&&!aborted&&parts.length?{blob:new Blob(parts,{type}),extension}:null);
  };
  return {
    draw,
    done,
    stop(){if(recorder.state!=='inactive')recorder.stop();},
    abort(){aborted=true;if(recorder.state!=='inactive')recorder.stop();settle(null);}
  };
}
