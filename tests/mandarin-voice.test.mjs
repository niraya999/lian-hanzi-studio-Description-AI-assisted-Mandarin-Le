import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source = readFileSync('mandarin-voice.js','utf8');
const female = {name:'Microsoft HsiaoChen',lang:'zh-TW',voiceURI:'hsiaochen',localService:true};
const male = {name:'Microsoft YunJhe',lang:'zh-TW',voiceURI:'yunjhe',localService:true};
const english = {name:'English',lang:'en-US',voiceURI:'english'};
const cantonese = {name:'Cantonese',lang:'zh-Hant-HK',voiceURI:'cantonese'};
function fixture(list=[],state=new Map(),{supported=true}={}){
 let voices=list, cancels=0, sequence=0;
 const timers=new Map(), listeners=new Map(), spoken=[];
 const synth={
   speaking:false,pending:false,getVoices:()=>voices,
   addEventListener:(type,fn)=>listeners.set(type,fn),
   speak(utterance){spoken.push(utterance);this.speaking=true;},
   cancel(){cancels++;this.speaking=false;}
 };
 const window = {
   speechSynthesis:supported?synth:undefined,
   SpeechSynthesisUtterance:class{constructor(text){this.text=text;}},
   localStorage:{getItem:k=>state.get(k)||null,setItem:(k,v)=>state.set(k,v)},
   setTimeout(fn){timers.set(++sequence,fn);return sequence;},
   clearTimeout:id=>timers.delete(id)
 };
 vm.runInNewContext(source,{window});
 return {api:window.lhsMandarinVoice, spoken, state, synth, get cancels(){return cancels;},
   load(list){voices=list;listeners.get('voiceschanged')?.();},
   timeout(){for(const fn of Array.from(timers.values()))fn();},
   end(){synth.speaking=false;spoken.at(-1)?.onend?.();}
 };
}

test('Kura and Daily Word choose the same voice and settings, including after enumeration reorder',()=>{
 const f=fixture([english,cantonese,male,female]);
 assert.equal(f.api.speak('每日一詞',{owner:'kura-lou'}),true);
 f.load([female,male,cantonese,english]);
 assert.equal(f.api.speak('測試',{owner:'daily-word',interrupt:true,wait:true}),true);
 assert.equal(f.cancels,1);
 assert.deepEqual(f.spoken.map(u=>[u.voice.voiceURI,u.rate,u.pitch,u.volume]),[['hsiaochen',.88,1.1,.85],['hsiaochen',.88,1.1,.85]]);
 const reload=fixture([male,female],f.state);
 reload.api.speak('不，不！',{owner:'kura-lou'});
 assert.equal(reload.spoken[0].voice.voiceURI,'hsiaochen');
});
test('explicit pronunciation waits for delayed voices, ambient Kura never queues',()=>{
 const f=fixture();
 assert.equal(f.api.speak('首頁',{owner:'kura-lou'}),false);
 f.api.speak('舊',{owner:'daily-word',interrupt:true,wait:true});
 f.api.speak('新',{owner:'daily-word',interrupt:true,wait:true});
 f.load([english,cantonese,male,female]);
 f.timeout();
 assert.deepEqual(f.spoken.map(u=>[u.text,u.voice.voiceURI]),[['新','hsiaochen']]);
});
test('missing, unsupported, or temporarily absent pinned voice never uses another timbre',()=>{
 const notes=[];
 const f=fixture([english,cantonese]);
 const opts={owner:'daily-word',wait:true,onUnavailable:text=>notes.push(text)};
 f.api.speak('新',opts);f.timeout();
 assert.equal(f.spoken.length,0);
 assert.match(notes.at(-1),/Mandarin tidak tersedia/);
 const g=fixture([male],new Map([['lhs.mandarin.voice.v1','hsiaochen|zh-TW']]));
 g.api.speak('新',opts);g.timeout();
 assert.equal(g.spoken.length,0);
 assert.match(notes.at(-1),/dipilih tidak tersedia/);
 const h=fixture([],new Map(),{supported:false});
 h.api.speak('新',opts);
 assert.match(notes.at(-1),/tidak didukung/);
});
test('Kura cancellation and chatter do not interrupt another speech owner',()=>{
 const f=fixture([female]);
 f.api.speak('新',{owner:'daily-word',interrupt:true});
 assert.equal(f.api.speak('首頁',{owner:'kura-lou'}),false);
 f.api.cancel('kura-lou');
 assert.equal(f.cancels,0);
 f.end();
 let settled=0;
 assert.equal(f.api.speak('首頁',{owner:'kura-lou',onSettled:()=>settled++}),true);
 f.api.cancel('kura-lou');
 assert.equal(f.cancels,1);
 assert.equal(settled,1);
});
test('Hanzi pronunciation prefers a known female Mandarin voice even when another voice is pinned, without changing the pin',()=>{
 const femaleCN={name:'Microsoft Xiaoxiao',lang:'zh-CN',voiceURI:'xiaoxiao'};
 const f=fixture([male,femaleCN,english],new Map([['lhs.mandarin.voice.v1','yunjhe|zh-TW']]));
 f.api.speak('一',{owner:'hanzi-writing',preferFemale:true,wait:true,interrupt:true});
 assert.equal(f.spoken[0].voice.voiceURI,'xiaoxiao');
 assert.equal(f.state.get('lhs.mandarin.voice.v1'),'yunjhe|zh-TW');
 f.end();f.api.speak('首頁',{owner:'kura-lou'});
 assert.equal(f.spoken[1].voice.voiceURI,'yunjhe');
});
test('Hanzi pronunciation labels a device fallback and refuses non-Mandarin voices',()=>{
 const notes=[];const f=fixture([male,english]);
 f.api.speak('一',{owner:'hanzi-writing',preferFemale:true,wait:true,onVoiceFallback:s=>notes.push(s)});
 assert.match(notes[0],/Female Mandarin voice not identified/);assert.equal(f.spoken[0].voice.voiceURI,'yunjhe');
 const g=fixture([english,cantonese]);g.api.speak('一',{owner:'hanzi-writing',preferFemale:true,wait:true,onUnavailable:s=>notes.push(s)});g.timeout();assert.equal(g.spoken.length,0);assert.match(notes.at(-1),/Mandarin tidak tersedia/);
});
