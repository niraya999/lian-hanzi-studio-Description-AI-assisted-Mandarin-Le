import {bindStudio,dictionarySearch} from './studio.mjs?v=2';
import {bindInput,bindDrawingPad} from './input.mjs?v=3';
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
 const el=id=>root.querySelector('#'+id),text=el('mandarinWritingText'),input=el('strokeInput'),picker=el('strokePicker'),stage=el('strokeGrid'),current=el('strokeCurrent'),feedback=el('strokeStatus'),score=el('strokeScore'),animate=el('strokeAnimate'),guided=el('strokeGuided'),quiz=el('strokeQuiz'),online=el('strokeOnline'),next=el('strokeNext');
 let list=[],index=0,selected='',data=null,writer=null,epoch=0,round=0,completed=new Map(),busy=false;
 const loader=options.loader||createStrokeLoader(),voiceOwner='hanzi-writing';
 const voice=()=>options.voice||globalThis.lhsMandarinVoice;
 const report=s=>{feedback.textContent=s};
 function controls(ready){for(const b of [animate,guided,quiz])b.disabled=!ready;next.disabled=busy||index+1>=list.length;}
 function refreshPicker(){picker.replaceChildren();for(const [n,char] of list.entries()){const b=document.createElement('button');b.type='button';b.textContent=char;b.setAttribute('aria-pressed',String(n===index));b.setAttribute('aria-label',`Practice ${char}`);b.onclick=()=>select(n);picker.append(b);} }
 function updateScore(extra=''){score.textContent=`Completed ${completed.size}/${list.length} characters${extra?' · '+extra:''}`;}
 function cancel(){round++;writer?.cancelQuiz();}
 async function select(n,allowOnline=false){if(n<0||n>=list.length)return;cancel();const ticket=++epoch;index=n;selected=list[n];data=null;busy=true;stage.classList.add('stroke-unavailable');refreshPicker();controls(false);online.hidden=true;current.textContent=selected;report('Loading stroke guide…');updateScore();try{const found=await loader(selected,allowOnline);if(ticket!==epoch)return;if(!found){report(allowOnline?'No verified stroke-order data found for this character.':'Not in the built-in bank. Load this single character online if you wish.');online.hidden=allowOnline;stage.classList.add('stroke-unavailable');stage.setAttribute('aria-label',`Stroke guide unavailable for ${selected}`);return;}if(!globalThis.HanziWriter){report('Stroke engine unavailable. Reload LHS and try again.');return;}data=found;stage.classList.remove('stroke-unavailable');stage.setAttribute('aria-label',`Writing area for ${selected}`);
 if(!writer){const size=Math.floor(stage.getBoundingClientRect().width)||300;writer=globalThis.HanziWriter.create(stage,selected,{width:size,height:size,padding:18,showOutline:true,showCharacter:true,strokeColor:'#3a2520',outlineColor:'#cbb89a',drawingColor:'#6c281d',highlightColor:'#ab7b47',highlightCompleteColor:'#438343',charDataLoader:()=>data});}else await writer.setCharacter(selected);
 await writer.showCharacter();if(ticket!==epoch)return;report(`${selected} · ${found.strokes.length} strokes. Watch the demonstration or start practice.`);controls(true);
 }catch{if(ticket===epoch){data=null;report('Stroke data could not be loaded. Try again or choose another character.');online.hidden=false;}}finally{if(ticket===epoch){busy=false;controls(!!data);}}
 }
 function load(value){practiceMode('stroke');const chars=extractCharacters(value);if(!chars.length){report('Type at least one Chinese character.');return;}list=chars;completed=new Map();select(0);}
 el('strokeLoad').addEventListener('click',()=>load(input.value));el('strokeFromText').addEventListener('click',()=>{input.value=text.value;load(text.value)});
 online.addEventListener('click',()=>select(index,true));next.addEventListener('click',()=>select(index+1));
 animate.addEventListener('click',async()=>{if(!data||busy)return;cancel();const r=round;report('Watch the stroke order…');try{await writer.showOutline();await writer.animateCharacter();if(r===round)report('Demonstration complete. Try Guided or Test.');}catch{if(r===round)report('Animation unavailable. Try again.');}});
 async function start(mode){if(!data||busy)return;cancel();const r=round;const char=selected,total=data.strokes.length;let errors=0;report(mode==='guided'?'Trace in the correct order. Hints appear after mistakes.':'Draw from memory in the correct order. No outline or hints.');updateScore(`0/${total} strokes · 0 mistakes`);
 try{await writer.hideCharacter({duration:0});if(r!==round)return;await (mode==='guided'?writer.showOutline({duration:0}):writer.hideOutline({duration:0}));if(r!==round)return;await writer.quiz({showHintAfterMisses:mode==='guided'?2:false,acceptBackwardsStrokes:false,markStrokeCorrectAfterMisses:false,onMistake:x=>{if(r!==round)return;errors=x.totalMistakes;report('Not quite. Try the stroke again.');updateScore(`${total-x.strokesRemaining}/${total} strokes · ${errors} mistakes`);},onCorrectStroke:x=>{if(r!==round)return;errors=x.totalMistakes;report('Correct stroke!');updateScore(`${total-x.strokesRemaining}/${total} strokes · ${errors} mistakes`);},onComplete:x=>{if(r!==round)return;completed.set(char,{mode,mistakes:x.totalMistakes});report(`${char} completed · ${x.totalMistakes} mistake${x.totalMistakes===1?'':'s'}.`);updateScore(`${total}/${total} strokes · ${x.totalMistakes} mistakes`);}});}catch{if(r===round)report('Practice failed to start. Try again.');}}
 guided.addEventListener('click',()=>start('guided'));quiz.addEventListener('click',()=>start('test'));
 if(globalThis.ResizeObserver)new ResizeObserver(()=>{const width=Math.floor(stage.getBoundingClientRect().width);if(writer&&width>0)writer.updateDimensions({width,height:width,padding:18});}).observe(stage);
 let drawnSelection='',dictionaryPromise;
 const freePanel=el('practiceFreePanel'),strokePanel=el('practiceStrokePanel'),candidateList=el('practiceCandidates'),selectedActions=el('practiceSelected');
 function clearSelection(){drawnSelection='';selectedActions.hidden=true;}
 function practiceMode(mode){const free=mode==='free';freePanel.hidden=!free;strokePanel.hidden=free;el('practiceFree').setAttribute('aria-pressed',String(free));el('practiceStroke').setAttribute('aria-pressed',String(!free));if(free)cancel();}
 el('practiceFree').onclick=()=>practiceMode('free');el('practiceStroke').onclick=()=>practiceMode('stroke');
 const pad=bindDrawingPad({canvas:el('practiceFreeCanvas'),result:candidateList,drawStatus:el('practiceDrawStatus'),undo:el('practiceUndo'),clear:el('practiceClear'),onEmpty:clearSelection,onStart:clearSelection,renderMatches:async(chars,{isCurrent})=>{
 clearSelection();if(!chars.length)return;
 const raw=await(dictionaryPromise??=fetch(new URL('./dictionary-starter.txt?v=1',import.meta.url),{credentials:'same-origin'}).then(r=>{if(!r.ok)throw Error();return r.text()}).catch(e=>{dictionaryPromise=null;throw e}));if(!isCurrent())return;
 for(const char of chars){const entries=dictionarySearch(raw,char).filter(r=>r.traditional===char||r.simplified===char);const card=document.createElement('button');card.type='button';card.className='practice-candidate';card.setAttribute('aria-pressed','false');const add=(tag,cls,value)=>{const item=document.createElement(tag);item.className=cls;item.textContent=value;card.append(item);return item;};add('span','practice-hanzi',char).lang='zh';add('span','studio-pinyin',[...new Set(entries.map(e=>e.pinyin))].join(' · ')||'Pinyin unavailable');add('span','practice-meaning',entries.map(e=>e.english).join(' | ')||'Meaning unavailable');card.onclick=()=>{if(!isCurrent())return;drawnSelection=char;for(const b of candidateList.children)b.setAttribute('aria-pressed',String(b===card));selectedActions.hidden=false;};candidateList.append(card);}
 }});
 el('practiceSelectedStroke').onclick=()=>{if(drawnSelection){input.value=drawnSelection;load(drawnSelection);}};
 el('practiceSelectedVoice').onclick=()=>{if(drawnSelection)voice()?.speak?.(drawnSelection,{owner:voiceOwner,interrupt:true,wait:true});};
 el('practiceSelectedTranslate').onclick=()=>{if(!drawnSelection)return;el('studioTabtranslator').click();el('studioSource').value='zh';el('studioTarget').value='id';el('studioSource').dispatchEvent(new Event('change'));text.value=drawnSelection;text.dispatchEvent(new Event('input',{bubbles:true}));el('studioTranslate').click();};
 el('studioTabpractice').addEventListener('click',()=>practiceMode('free'));
 const clean=()=>{pad.erase();practiceMode('free');voice()?.cancel?.(voiceOwner);cancel();text.value='';input.value='';list=[];selected='';data=null;epoch++;busy=false;picker.replaceChildren();current.textContent='';score.textContent='';report('Choose Hanzi to start.');online.hidden=true;controls(false);stage.classList.add('stroke-unavailable');};
 document.addEventListener('lhs:member-signout',clean);document.addEventListener('lhs:view-change',()=>{if(document.documentElement.dataset.lhsView!=='member')clean();});
 bindInput(root);bindStudio(root);controls(false);online.hidden=true;stage.classList.add('stroke-unavailable');return {load,select};
}
