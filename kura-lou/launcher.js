(()=>{'use strict';
const root=document.getElementById('lhsKuraLauncher'),nav=document.getElementById('studioTabs');
if(!root)return;
const toggle=root.querySelector('#lhsKuraToggle'),panel=root.querySelector('#lhsKuraPanel'),closeButton=root.querySelector('#lhsKuraClose'),surface=root.querySelector('.lhsKuraSurface');
function measure(){
 const height=nav?.getBoundingClientRect().height||66,v=window.visualViewport;
 const keyboard=v?Math.max(0,window.innerHeight-v.height-v.offsetTop):0;
 root.style.setProperty('--kura-nav-h',Math.round(height)+'px');
 root.style.setProperty('--kura-keyboard',Math.round(keyboard)+'px');
}
function open(){
 if(!panel.hidden)return;
 const frame=document.createElement('iframe');
 frame.title='Kura Lou 3D animation';frame.setAttribute('sandbox','allow-scripts');frame.referrerPolicy='no-referrer';frame.src='./kura-lou/viewer.html?v=1';
 panel.hidden=false;toggle.setAttribute('aria-expanded','true');surface.append(frame);closeButton.focus();
}
function close(){
 if(panel.hidden)return;
 panel.hidden=true;toggle.setAttribute('aria-expanded','false');surface.replaceChildren();toggle.focus();
}
toggle.addEventListener('click',()=>panel.hidden?open():close());
closeButton.addEventListener('click',close);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden){e.preventDefault();close();}});
if(nav&&window.ResizeObserver)new ResizeObserver(measure).observe(nav);
window.addEventListener('resize',measure);window.visualViewport?.addEventListener('resize',measure);window.visualViewport?.addEventListener('scroll',measure);measure();
})();
