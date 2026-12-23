import {bindStudio} from './studio.mjs?v=1';
import {bindInput} from './input.mjs?v=1';
const HAN=/\p{Script=Han}/u;
export function extractCharacters(text,limit=24){return [...new Set(Array.from(String(text)).filter(c=>HAN.test(c)))].slice(0,limit);}
export function validStrokeData(data){return !!(data&&Array.isArray(data.strokes)&&data.strokes.length>=1&&data.strokes.length<=64&&Array.isArray(data.medians)&&data.medians.length===data.strokes.length&&data.strokes.every(s=>typeof s==='string'&&s.length>0&&s.length<20000)&&data.medians.every(m=>Array.isArray(m)&&m.length>=2&&m.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite))));}
export function createStrokeLoader(fetcher=fetch){
 let localPromise;const remote=new Map();
 return async (char,online=false)=>{
  if(extractCharacters(char).length!==1||Array.from(char).length!==1)throw new Error('Choose one Hanzi character.');
  const local=await (localPromise??=fetcher(new URL('./starter-strokes.json?v=1',import.meta.url),{credentials:'same-origin'}).then(r=>{if(!r.ok)throw Error('Starter data unavailable');return r.json()}).catch(()=>{localPromise=null;return {}}));
  if(validStrokeData(local[char]))return local[char];
  if(remote.has(char))return remote.get(char);
  if(!online)return null;
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),9000);
  try{const response=await fetcher(`https://cdn.jsdelivr.net/npm/hanzi-writer-data@2.0.1/${encodeURIComponent(char)}.json`,{credentials:'omit',referrerPolicy:'no-referrer',signal:controller.signal});if(!response.ok)return null;const data=await response.json();if(!validStrokeData(data))return null;remote.set(char,data);return data;}finally{clearTimeout(timer)}
 };
}
export function bindWriting(root,options={}){
 const el=id=>root.querySelector('#'+id),text=el('mandarinWritingText'),preview=el('mandarinWritingPreview'),previewBtn=el('mandarinWritingPreviewButton'),read=el('mandarinWritingRead'),copy=el('mandarinWritingCopy'),status=el('mandarinWritingStatus'),count=el('mandarinWritingCount'),input=el('strokeInput'),picker=el('strokePicker'),stage=el('strokeGrid'),current=el('strokeCurrent'),feedback=el('strokeStatus'),score=el('strokeScore'),animate=el('strokeAnimate'),guided=el('strokeGuided'),quiz=el('strokeQuiz'),online=el('strokeOnline'),next=el('strokeNext');
 let list=[],index=0,selected='',data=null,writer=null,epoch=0,round=0,completed=new Map(),busy=false;
 const loader=options.loader||createStrokeLoader(),voiceOwner='hanzi-writing';
 const voice=()=>options.voice||globalThis.lhsMandarinVoice;
 const message=s=>{status.textContent=s};const report=s=>{feedback.textContent=s};
 const syncText=()=>{const v=text.value.trim();count.textContent=`${Array.from(text.value).length} characters · ${Array.from(text.value).filter(c=>HAN.test(c)).length} Hanzi`;previewBtn.disabled=!v;read.disabled=!v;copy.disabled=!v;};
 text.addEventListener('input',()=>{syncText();preview.replaceChildren();const lookup=document.getElementById('lookup');if(lookup)lookup.hidden=true;message(text.value.trim()?'Text updated. Preview when ready.':'');});
 previewBtn.addEventListener('click',()=>{if(!text.value.trim())return;options.render(text.value,preview);message('Tap a Hanzi word for Pinyin and available dictionary meaning.');});
 read.addEventListener('click',()=>{const v=voice();if(!v?.speak){message('Mandarin audio is unavailable on this device.');return;}message('Preparing Mandarin pronunciation…');v.speak(text.value,{owner:voiceOwner,interrupt:true,wait:true,onUnavailable:message,onSettled:()=>message('')});});
 copy.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(text.value);message('Copied.');}catch{message('Copy unavailable. Select and copy the text manually.');}});
 function controls(ready){for(const b of [animate,guided,quiz])b.disabled=!ready;next.disabled=busy||index+1>=list.length;}
 function refreshPicker(){picker.replaceChildren();for(const [n,char] of list.entries()){const b=document.createElement('button');b.type='button';b.textContent=char;b.setAttribute('aria-pressed',String(n===index));b.setAttribute('aria-label',`Practice ${char}`);b.onclick=()=>select(n);picker.append(b);} }
 function updateScore(extra=''){score.textContent=`Completed ${completed.size}/${list.length} characters${extra?' · '+extra:''}`;}
 function cancel(){round++;writer?.cancelQuiz();}
 async function select(n,allowOnline=false){if(n<0||n>=list.length)return;cancel();const ticket=++epoch;index=n;selected=list[n];data=null;busy=true;stage.classList.add('stroke-unavailable');refreshPicker();controls(false);online.hidden=true;current.textContent=selected;report('Loading stroke guide…');updateScore();try{const found=await loader(selected,allowOnline);if(ticket!==epoch)return;if(!found){report(allowOnline?'No verified stroke-order data found for this character.':'Not in the built-in bank. Load this single character online if you wish.');online.hidden=allowOnline;stage.classList.add('stroke-unavailable');stage.setAttribute('aria-label',`Stroke guide unavailable for ${selected}`);return;}if(!globalThis.HanziWriter){report('Stroke engine unavailable. Reload LHS and try again.');return;}data=found;stage.classList.remove('stroke-unavailable');stage.setAttribute('aria-label',`Writing area for ${selected}`);
 if(!writer){const size=Math.floor(stage.getBoundingClientRect().width)||300;writer=globalThis.HanziWriter.create(stage,selected,{width:size,height:size,padding:18,showOutline:true,showCharacter:true,strokeColor:'#3a2520',outlineColor:'#cbb89a',drawingColor:'#6c281d',highlightColor:'#ab7b47',highlightCompleteColor:'#438343',charDataLoader:()=>data});}else await writer.setCharacter(selected);
 await writer.showCharacter();if(ticket!==epoch)return;report(`${selected} · ${found.strokes.length} strokes. Watch the demonstration or start practice.`);controls(true);
 }catch{if(ticket===epoch){data=null;report('Stroke data could not be loaded. Try again or choose another character.');online.hidden=false;}}finally{if(ticket===epoch){busy=false;controls(!!data);}}
 }
 function load(value){const chars=extractCharacters(value);if(!chars.length){report('Type at least one Chinese character.');return;}list=chars;completed=new Map();select(0);}
 el('strokeLoad').addEventListener('click',()=>load(input.value));el('strokeFromText').addEventListener('click',()=>{input.value=text.value;load(text.value)});
 online.addEventListener('click',()=>select(index,true));next.addEventListener('click',()=>select(index+1));
 animate.addEventListener('click',async()=>{if(!data||busy)return;cancel();const r=round;report('Watch the stroke order…');try{await writer.showOutline();await writer.animateCharacter();if(r===round)report('Demonstration complete. Try Guided or Test.');}catch{if(r===round)report('Animation unavailable. Try again.');}});
 async function start(mode){if(!data||busy)return;cancel();const r=round;const char=selected,total=data.strokes.length;let errors=0;report(mode==='guided'?'Trace in the correct order. Hints appear after mistakes.':'Draw from memory in the correct order. No outline or hints.');updateScore(`0/${total} strokes · 0 mistakes`);
 try{await writer.hideCharacter({duration:0});if(r!==round)return;await (mode==='guided'?writer.showOutline({duration:0}):writer.hideOutline({duration:0}));if(r!==round)return;await writer.quiz({showHintAfterMisses:mode==='guided'?2:false,acceptBackwardsStrokes:false,markStrokeCorrectAfterMisses:false,onMistake:x=>{if(r!==round)return;errors=x.totalMistakes;report('Not quite. Try the stroke again.');updateScore(`${total-x.strokesRemaining}/${total} strokes · ${errors} mistakes`);},onCorrectStroke:x=>{if(r!==round)return;errors=x.totalMistakes;report('Correct stroke!');updateScore(`${total-x.strokesRemaining}/${total} strokes · ${errors} mistakes`);},onComplete:x=>{if(r!==round)return;completed.set(char,{mode,mistakes:x.totalMistakes});report(`${char} completed · ${x.totalMistakes} mistake${x.totalMistakes===1?'':'s'}.`);updateScore(`${total}/${total} strokes · ${x.totalMistakes} mistakes`);}});}catch{if(r===round)report('Practice failed to start. Try again.');}}
 guided.addEventListener('click',()=>start('guided'));quiz.addEventListener('click',()=>start('test'));
 if(globalThis.ResizeObserver)new ResizeObserver(()=>{const width=Math.floor(stage.getBoundingClientRect().width);if(writer&&width>0)writer.updateDimensions({width,height:width,padding:18});}).observe(stage);
 const clean=()=>{voice()?.cancel?.(voiceOwner);cancel();text.value='';input.value='';preview.replaceChildren();syncText();message('');list=[];selected='';data=null;epoch++;busy=false;picker.replaceChildren();current.textContent='';score.textContent='';report('Choose Hanzi to start.');online.hidden=true;controls(false);stage.classList.add('stroke-unavailable');};
 document.addEventListener('lhs:member-signout',clean);document.addEventListener('lhs:view-change',()=>{if(document.documentElement.dataset.lhsView!=='member')clean();});
 bindInput(root);bindStudio(root);syncText();controls(false);online.hidden=true;stage.classList.add('stroke-unavailable');return {load,select};
}
