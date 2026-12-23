import {bindStudio,dictionarySearch} from './studio.mjs?v=3';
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
// Short Indonesian learning glosses for the local starter bank. They are common
// senses, not exhaustive translations; full English entries remain CC-CEDICT.
const idGlossGroups=[
 ['一','satu'],['七','tujuh'],['万萬','sepuluh ribu'],['三','tiga'],['上','atas; naik'],['下','bawah; turun'],['不','tidak'],['东東','timur'],['中','tengah; pusat'],['九','sembilan'],['习習','belajar; berlatih'],['书書','buku; menulis'],['二','dua'],['五','lima'],['人','orang; manusia'],['今','kini; sekarang'],['他','dia (laki-laki)'],['们們','penanda jamak'],['你','kamu'],['來来','datang'],['做','membuat; melakukan'],['八','delapan'],['六','enam'],['关關','menutup; berhubungan'],['再','lagi; kemudian'],['写寫','menulis'],['冬','musim dingin'],['分','membagi; menit; bagian'],['北','utara'],['十','sepuluh'],['千','seribu'],['南','selatan'],['去','pergi'],['友','teman'],['口','mulut'],['右','kanan'],['吃','makan'],['听聽','mendengar'],['喝','minum'],['四','empat'],['国國','negara'],['土','tanah'],['在','berada; di; sedang'],['地','tanah; tempat; partikel adverbial'],['夏','musim panas'],['大','besar'],['天','langit; hari'],['女','perempuan'],['她','dia (perempuan)'],['好','baik; bagus'],['子','anak; akhiran kata'],['字','karakter; aksara'],['学學','belajar'],['家','rumah; keluarga'],['小','kecil'],['山','gunung'],['工','pekerjaan; pekerja'],['左','kiri'],['师師','guru; ahli'],['年','tahun'],['床','tempat tidur'],['开開','membuka; memulai'],['心','hati; pikiran'],['我','saya; aku'],['手','tangan'],['文','tulisan; bahasa'],['日','matahari; hari'],['时時','waktu; saat'],['明','terang; jelas'],['春','musim semi'],['昨','kemarin'],['是','adalah; benar'],['月','bulan'],['有','ada; memiliki'],['朋','teman'],['木','kayu; pohon'],['水','air'],['汉漢','Han; Tionghoa'],['火','api'],['生','lahir; hidup; mentah'],['男','laki-laki'],['百','seratus'],['睡','tidur'],['秋','musim gugur'],['老','tua; lama'],['莲蓮','teratai'],['西','barat'],['見见','melihat; bertemu'],['覺觉','merasa; menyadari; tidur (jiào)'],['語语','bahasa; ujaran'],['說说','berbicara; mengatakan'],['謝谢','berterima kasih'],['讀读','membaca; belajar'],['起','bangkit; mulai'],['金','emas; logam'],['門门','pintu; gerbang'],['雨','hujan'],['零','nol'],['風风','angin'],['飯饭','nasi; makanan']
];
const idGloss = new Map(idGlossGroups.flatMap(([chars,meaning])=>Array.from(chars,char=>[char,meaning])));
export const practiceIndonesianMeaning=char=>idGloss.get(char)||'Arti belum tersedia';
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
 el('practiceFree').onclick=()=>practiceMode('free');
 el('practiceStroke').onclick=()=>{
  if(freePanel.hidden)return;
  // If no candidate was explicitly selected, use the first ranked suggestion.
  // Its click handler validates the current recognition epoch and highlights it.
  if(!drawnSelection)candidateList.firstElementChild?.click();
  if(drawnSelection){input.value=drawnSelection;if(selected===drawnSelection&&data){practiceMode('stroke');}else load(drawnSelection);}
  else practiceMode('stroke');
 };
 const pad=bindDrawingPad({canvas:el('practiceFreeCanvas'),result:candidateList,drawStatus:el('practiceDrawStatus'),undo:el('practiceUndo'),clear:el('practiceClear'),onEmpty:clearSelection,onStart:clearSelection,renderMatches:async(chars,{isCurrent})=>{
 clearSelection();if(!chars.length)return;
 const raw=await(dictionaryPromise??=fetch(new URL('./dictionary-starter.txt?v=1',import.meta.url),{credentials:'same-origin'}).then(r=>{if(!r.ok)throw Error();return r.text()}).catch(e=>{dictionaryPromise=null;throw e}));if(!isCurrent())return;
 for(const char of chars){const entries=dictionarySearch(raw,char).filter(r=>r.traditional===char||r.simplified===char);const card=document.createElement('button');card.type='button';card.className='practice-candidate';card.setAttribute('aria-pressed','false');const add=(tag,cls,value)=>{const item=document.createElement(tag);item.className=cls;item.textContent=value;card.append(item);return item;};add('span','practice-hanzi',char).lang='zh';add('span','studio-pinyin',[...new Set(entries.map(e=>e.pinyin))].join(' · ')||'Pinyin unavailable');add('span','practice-meaning','ID: '+practiceIndonesianMeaning(char));add('span','practice-meaning','EN: '+(entries.map(e=>e.english).join(' | ')||'Meaning unavailable'));card.onclick=()=>{if(!isCurrent())return;drawnSelection=char;for(const b of candidateList.children)b.setAttribute('aria-pressed',String(b===card));selectedActions.hidden=false;};candidateList.append(card);}
 }});
 el('practiceSelectedVoice').onclick=()=>{if(drawnSelection)voice()?.speak?.(drawnSelection,{owner:voiceOwner,interrupt:true,wait:true,preferFemale:true,onUnavailable:message=>el('practiceDrawStatus').textContent=message,onVoiceFallback:message=>el('practiceDrawStatus').textContent=message});};

 el('studioTabpractice').addEventListener('click',()=>practiceMode('free'));
 const clean=()=>{pad.erase();practiceMode('free');voice()?.cancel?.(voiceOwner);cancel();text.value='';input.value='';list=[];selected='';data=null;epoch++;busy=false;picker.replaceChildren();current.textContent='';score.textContent='';report('Choose Hanzi to start.');online.hidden=true;controls(false);stage.classList.add('stroke-unavailable');};
 document.addEventListener('lhs:member-signout',clean);document.addEventListener('lhs:view-change',()=>{if(document.documentElement.dataset.lhsView!=='member')clean();});
 bindInput(root);bindStudio(root);controls(false);online.hidden=true;stage.classList.add('stroke-unavailable');return {load,select};
}
