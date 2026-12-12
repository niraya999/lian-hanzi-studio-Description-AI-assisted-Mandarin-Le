(() => {
'use strict';
const card=document.getElementById('openPalmAtlas');
if(!card)return;
const member=()=>document.documentElement.dataset.lhsView==='member';
let dialog=null, opener=null, watcher=null;
function close(){
  if(!dialog)return;
  const d=dialog;dialog=null;watcher?.disconnect();watcher=null;
  d.remove();
  if(member())opener?.focus();
  opener=null;
}
card.addEventListener('click',()=>{
  if(!member()||dialog)return;
  opener=card;dialog=document.createElement('dialog');
  dialog.setAttribute('aria-label','Palm Atlas');dialog.setAttribute('aria-modal','true');
  Object.assign(dialog.style,{width:'min(1080px, calc(100% - 16px))',maxWidth:'none',height:'min(860px, calc(100% - 16px))',maxHeight:'none',padding:'0',border:'1px solid #a7865c',borderRadius:'13px',background:'#141923',color:'#f6e3be',zIndex:'10000',overflow:'hidden'});
  const header=document.createElement('div');
  Object.assign(header.style,{height:'48px',display:'flex',alignItems:'center',justifyContent:'end',padding:'3px 9px',background:'#241f2a'});
  const button=document.createElement('button');button.type='button';button.textContent='×';button.title='Close Palm Atlas';button.setAttribute('aria-label','Close Palm Atlas');
  Object.assign(button.style,{width:'44px',height:'42px',fontSize:'23px',color:'#f6e3be',background:'#352a37',border:'1px solid #a7865c',borderRadius:'8px',cursor:'pointer'});
  button.addEventListener('click',close);header.append(button);
  const frame=document.createElement('iframe');frame.title='Palm Atlas photo editor';
  frame.setAttribute('sandbox','allow-scripts');
  frame.setAttribute('referrerpolicy','no-referrer');
  frame.src='./palm-atlas/index.html?v=1';
  Object.assign(frame.style,{display:'block',width:'100%',height:'calc(100% - 48px)',border:'0'});
  dialog.append(header,frame);dialog.addEventListener('close',close);document.body.append(dialog);
  if(typeof dialog.showModal==='function')dialog.showModal();
  else{dialog.open=true;Object.assign(dialog.style,{position:'fixed',inset:'8px',margin:'auto'});}
  button.focus();
  watcher=new MutationObserver(()=>{if(!member())close();});
  watcher.observe(document.documentElement,{attributes:true,attributeFilter:['data-lhs-view']});
});
document.addEventListener('lhs:member-signout',close);
window.addEventListener('pagehide',close);
})();
