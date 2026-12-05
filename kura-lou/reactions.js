(()=>{'use strict';
const v=document.getElementById('kura'),p=document.getElementById('play'),s=document.getElementById('status'),payload=document.getElementById('lhsKuraModel');
const clips={standby:'Standby',thinking:'Thinking',answered:'Answered',wag:'No No · finger wag'};
if(new URLSearchParams(location.search).get('mode')==='chat'){
 const style=document.createElement('style');
 style.textContent=':root,body{background:#c7e4d0}body{margin:0;overflow:hidden}main{padding:0!important;max-width:none}figure{border:0;border-radius:0!important}nav{display:none}model-viewer{height:100dvh!important;min-height:0!important}';
 document.head.append(style);
}
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
let ready=false,wanted='standby',current=null,resetTimer;
function resume(){
 const wasWag=current==='wag';
 reaction('standby');
 if(wasWag&&parent!==window)parent.postMessage({type:'lhs-kura-standby'},'*');
}
function reaction(state,manual=false){
 if(!Object.hasOwn(clips,state))return;
 wanted=state;if(!ready||!v.availableAnimations.includes(clips[state]))return;
 clearTimeout(resetTimer);v.animationCrossfadeDuration=100;v.animationName=clips[state];v.currentTime=0;
 if(reduce.matches&&!manual){v.pause();}
 else if(state==='answered'||state==='wag'){v.play({repetitions:1});}
 else {v.play();}
 current=state;if(state==='answered'||state==='wag')resetTimer=setTimeout(()=>{if(current===state)resume();},state==='answered'?1400:2300);v.dataset.reaction=state;s.textContent=clips[state];
 p.textContent=state==='wag'?'⏸ No No':'▶ No No';p.setAttribute('aria-pressed',String(state==='wag'));
}
window.addEventListener('message',e=>{
 if(e.source!==window.parent||e.data?.type!=='lhs-kura-reaction')return;
 reaction(e.data.state,e.data.preview===true);
});
v.addEventListener('load',()=>{
 ready=true;document.querySelectorAll('nav button').forEach(x=>x.disabled=false);
 reaction(wanted);if(parent!==window)parent.postMessage({type:'lhs-kura-ready'},'*');
});
v.addEventListener('finished',()=>{if(current==='answered'||current==='wag')resume();});
v.addEventListener('error',()=>{s.textContent='Model 3D could not load.';if(parent!==window)parent.postMessage({type:'lhs-kura-error'},'*');});
p.addEventListener('click',()=>reaction(current==='wag'?'standby':'wag',true));
document.querySelectorAll('button[data-view]').forEach(b=>b.addEventListener('click',()=>{v.cameraOrbit=b.dataset.view+'deg 81deg 110%';}));
customElements.whenDefined("model-viewer").then(()=>{v.src=payload.textContent.trim();payload.remove();});
})();
