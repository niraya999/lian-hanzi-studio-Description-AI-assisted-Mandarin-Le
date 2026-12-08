/* LHS Word of the Day — sourced only from lyrics actually opened in Music Library. */
(()=>{'use strict';
const KEY='lhs.lyricWords.v1',MAX_TRACKS=120;
const meanings={
'喜歡':'menyukai','喜欢':'menyukai','學習':'belajar','学习':'belajar','中文':'bahasa Mandarin',
'希望':'harapan; berharap','一天':'satu hari','意義':'makna','意义':'makna',
'生命':'kehidupan','夢想':'impian','梦想':'impian','漫長':'panjang','漫长':'panjang',
'溫柔':'lembut','温柔':'lembut','陪伴':'menemani','春風':'angin musim semi','春风':'angin musim semi',
'落花':'bunga yang gugur','歲月':'perjalanan waktu','岁月':'perjalanan waktu',
'曾經':'pernah','曾经':'pernah','受傷':'terluka','受伤':'terluka',
'借':'meminjam','假':'palsu; semu','修':'melatih diri','真':'sejati','苦':'penderitaan',
'借苦':'menggunakan penderitaan untuk melatih diri','借假修真':'menggunakan yang sementara untuk mengembangkan yang sejati'
};
const $=id=>document.getElementById(id);
const DAY_MS=86400000,JAKARTA_OFFSET=7*3600000;
const HISTORY_KEY='lhs.wordAssignments.v2',ROTATION_START=Math.floor(Date.UTC(2026,11,4)/DAY_MS);
const dayNumber=(now=Date.now())=>Math.floor((now+JAKARTA_OFFSET)/DAY_MS);
const keyFor=day=>new Date(day*DAY_MS).toISOString().slice(0,10);
const dateKey=()=>keyFor(dayNumber());
const mod=(value,size)=>((value%size)+size)%size;
function getTracks(){try{const a=JSON.parse(localStorage.getItem(KEY)||'[]');return Array.isArray(a)?a:[]}catch{return []}}
function hanLines(text){return String(text).split(/\r?\n/).map(x=>x.trim()).filter(x=>/\p{Script=Han}/u.test(x)&&x.length<=160)}
function entries(){const out=[],seen=new Set();for(const item of (window.lhsVerifiedWords||[])){if(item.word&&item.line){out.push(item);seen.add(item.word)}}for(const track of getTracks()){for(const line of hanLines(track.lyrics)){for(const [word,meaning] of Object.entries(meanings)){if(!line.includes(word)||seen.has(word))continue;seen.add(word);out.push({word,meaning,line,trackId:track.id,title:track.title,url:track.url||''})}}}return out.sort((a,b)=>a.word.localeCompare(b.word,'zh'))}
function legacyIndex(day,size){
 let h=2166136261;for(const ch of keyFor(day))h=Math.imul(h^ch.charCodeAt(0),16777619)>>>0;
 return h%size;
}
let assignments={};
try{const saved=JSON.parse(localStorage.getItem(HISTORY_KEY)||'{}');if(saved&&typeof saved==='object'&&!Array.isArray(saved))assignments=saved}catch{}
function dailySlots(today,list){
 const items=new Map(list.map(x=>[x.word,x])),slots=new Map(),before=JSON.stringify(assignments);
 let previous=items.get(assignments[today-8]?.word);
 const startIndex=legacyIndex(ROTATION_START,list.length);
 for(let day=today-7;day<=today;day++){
  const index=day<ROTATION_START?legacyIndex(day,list.length):mod(startIndex+day-ROTATION_START,list.length);
  let item=items.get(assignments[day]?.word);
  if(!item){
   item=list[index];
   if(day>=ROTATION_START&&list.length>1&&item.word===previous?.word)item=list[(index+1)%list.length];
   assignments[day]={word:item.word};
  }
  slots.set(day,item);previous=item;
 }
 for(const day of Object.keys(assignments))if(Number(day)<today-30)delete assignments[day];
 if(JSON.stringify(assignments)!==before)try{localStorage.setItem(HISTORY_KEY,JSON.stringify(assignments))}catch{}
 return slots;
}
function speak(word,onUnavailable){const voice=window.lhsMandarinVoice;if(!voice){onUnavailable('Audio Mandarin tidak tersedia.');return}voice.speak(word,{owner:'daily-word',interrupt:true,wait:true,onUnavailable})}
const el=(tag,cls,text)=>{const x=document.createElement(tag);if(cls)x.className=cls;if(text!==undefined)x.textContent=text;return x};
let detailDay=0,renderDay=null,midnightTimer;
function reactToWord(kind='word'){document.dispatchEvent(new CustomEvent('lhs:daily-word-activate',{detail:{kind}}));}
function showWord(item,day){const root=$('dailyWord');root.replaceChildren();if(!item)return;
 if(day<0){const back=el('button','daily-history-back','← Kembali ke hari ini');back.type='button';back.onclick=()=>{detailDay=0;render()};root.append(back)}
 const hanzi=el('button','daily-hanzi daily-word-trigger',item.word);hanzi.type='button';hanzi.lang='zh';hanzi.setAttribute('aria-label','Kura Lou: '+item.word);hanzi.onclick=()=>reactToWord();
 root.onclick=e=>{if(!e.target.closest('button,a'))reactToWord();};
 root.append(hanzi,el('div','daily-pinyin',(typeof window.pinyinPro?.pinyin==='function'?window.pinyinPro.pinyin(item.word,{toneType:'symbol'}):item.pinyin||'Pinyin tidak tersedia')),el('div','daily-meaning',item.meaning),el('p','daily-lyric',item.line),el('p','daily-source','Sumber: '+item.title));
 const actions=el('div','daily-actions');const audio=el('button','','▶ Dengarkan kata');audio.type='button';const audioNote=el('p','daily-audio-note','');audioNote.hidden=true;audioNote.setAttribute('role','status');audio.onclick=()=>{audioNote.hidden=true;audioNote.textContent='';speak(item.word,message=>{audioNote.textContent=message;audioNote.hidden=false});reactToWord('listen')};actions.append(audio);
 const source=el('button','','Buka lagu sumber');source.type='button';source.onclick=()=>{if(typeof window.lhsOpenTrack==='function')window.lhsOpenTrack(item.trackId,item.title);else window.showTab('library')};actions.append(source);root.append(actions,audioNote);
}
function render(){
 const root=$('dailyWord');if(!root)return;
 const today=dayNumber(),list=entries(),history=$('wordHistory');
 if(renderDay!==today){renderDay=today;detailDay=0}
 $('wordDate').textContent=keyFor(today+detailDay)+' WIB'+(detailDay<0?' · Arsip':'');
 root.replaceChildren();history.replaceChildren();
 if(!list.length){root.append(el('p','','Belum ada kosakata. Hubungkan Google Drive, buka Music Library, lalu pilih lagu yang memiliki lirik Mandarin.'));return}
 const slots=dailySlots(today,list);
 showWord(slots.get(today+detailDay),detailDay);
 for(let offset=-1;offset>=-7;offset--){
  const day=today+offset,item=slots.get(day),key=keyFor(day);
  const row=el('button','daily-history-row',key+' · '+item.word+' · '+item.meaning);
  row.type='button';
  row.style.cssText='display:block;width:100%;text-align:left;cursor:pointer;padding:12px 10px;margin:6px 0;border:1px solid #444753;border-radius:10px;background:transparent;color:inherit;font:inherit';
  row.setAttribute('aria-label','Lihat detail kata '+item.word+' tanggal '+key);
  row.setAttribute('aria-current',detailDay===offset?'date':'false');
  row.onclick=()=>{if(dayNumber()===today)detailDay=offset;render();root.scrollIntoView({block:'nearest',behavior:'smooth'})};
  history.append(row);
 }
}
function scheduleMidnight(){
 clearTimeout(midnightTimer);
 const now=Date.now(),next=(dayNumber(now)+1)*DAY_MS-JAKARTA_OFFSET;
 midnightTimer=setTimeout(refreshDailyWord,next-now+30);
}
function refreshDailyWord(){
 if(renderDay!==dayNumber())render();
 scheduleMidnight();
}
window.lhsCaptureLyrics=(id,title,lyrics,url)=>{if(!id||!hanLines(lyrics).length)return;const tracks=getTracks().filter(t=>t.id!==id);tracks.push({id,title:String(title),lyrics:String(lyrics).slice(0,80000),url:String(url||'')});try{localStorage.setItem(KEY,JSON.stringify(tracks.slice(-MAX_TRACKS)))}catch(e){console.warn('Word of the Day cache unavailable',e)}render()};
let scanning=false;
window.lhsAutoDiscoverWords=async albums=>{
 if(scanning||!Array.isArray(albums)||!albums.length||typeof window.lhsScanLyrics!=='function')return;
 const stamp=dateKey(),scanKey='lhs.wordscan.'+stamp;
 if(entries().length>=12&&localStorage.getItem(scanKey)==='done')return;
 scanning=true;
 const root=$('dailyWord');
 const hint=document.createElement('p');hint.id='wordScanStatus';hint.textContent='Mencari kosakata dari lirik Google Drive…';root?.append(hint);
 try{const found=await window.lhsScanLyrics(albums,(count,checked)=>{hint.textContent='Memindai lirik: '+checked+' lagu diperiksa, '+count+' memiliki Hanzi…'});if(found>0)localStorage.setItem(scanKey,'done')}
 catch(e){console.warn('Daily word discovery unavailable',e)}
 finally{scanning=false;render()}
};
window.lhsRenderDailyWord=()=>{detailDay=0;render();scheduleMidnight()};
window.addEventListener('pageshow',refreshDailyWord);
window.addEventListener('focus',refreshDailyWord);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshDailyWord()});
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',refreshDailyWord);else refreshDailyWord();
})();