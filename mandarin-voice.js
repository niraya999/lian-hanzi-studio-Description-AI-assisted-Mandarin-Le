(() => {
'use strict';
const key='lhs.mandarin.voice.v1';
const synth=window.speechSynthesis, utterance=window.SpeechSynthesisUtterance;
const identity=v=>String(v.voiceURI||v.name)+'|'+String(v.lang);
const locale=v=>String(v.lang||'').replaceAll('_','-').toLowerCase();
const isMandarin=v=>/^(?:zh(?:$|-(?:cn|tw|sg|hans|hant|cmn)(?:-|$))|cmn(?:-|$))/i.test(locale(v)) &&
 !/-(?:hk|mo)(?:-|$)/i.test(locale(v)) && !/cantonese|yue|粵語|粤语/i.test(v.name||'');
const isKnownFemale=v=>/hsiao.?chen|mei.?jia|ting.?ting|xiao.?xiao|xiao.?yi|hui.?hui|chinese.*female|mandarin.*female|female.*mandarin|女聲|女声/i.test(v.name||'');
const rank=v=>{
 const a=locale(v), female=isKnownFemale(v);
 return (/(?:-tw|-hant)(?:-|$)/.test(a)?30:0)+(female?10:0)+(v.localService?1:0);
};
const label={
 unsupported:'Audio Mandarin tidak didukung browser ini.',
 missing:'Suara Mandarin tidak tersedia. Aktifkan suara Mandarin di pengaturan perangkat.',
 savedMissing:'Suara Mandarin yang dipilih tidak tersedia. Periksa pengaturan suara perangkat.',
 error:'Suara Mandarin tidak dapat diputar. Coba lagi.'
};
let saved='', active=null, pending=null;
try { saved=window.localStorage.getItem(key)||''; } catch {}
function choose(options={}){
 const available=(synth?.getVoices?.()||[]).filter(isMandarin);
 if(options.preferFemale){const known=available.filter(isKnownFemale);const list=known.length?known:available;return list.sort((a,b)=>rank(b)-rank(a)||(identity(a)<identity(b)?-1:identity(a)>identity(b)?1:0))[0];}
 const list=available;
 if(saved) return list.find(v=>identity(v)===saved);
 list.sort((a,b)=>rank(b)-rank(a)||(identity(a)<identity(b)?-1:identity(a)>identity(b)?1:0));
 return list[0];
}
function clearPending(){if(pending){window.clearTimeout(pending.timeout);pending=null;}}
function cancel(owner){
 if(pending?.owner===owner)clearPending();
 if(active?.owner===owner)interrupt();
}
function interrupt(){
 const previous=active;active=null;synth.cancel();previous?.settled?.();
}
function play(text,options,voice){
 if(!options.interrupt&&active?.owner!==options.owner&&(synth.speaking||synth.pending))return false;
 const u=new utterance(text);
 u.voice=voice;u.lang=voice.lang;u.rate=.88;u.pitch=1.1;u.volume=.85;
 function finish(){if(active?.u!==u)return;active=null;options.onSettled?.();}
 u.onend=finish;
 u.onerror=e=>{if(active?.u!==u)return;finish();if(!['interrupted','canceled'].includes(e?.error))options.onUnavailable?.(label.error);};
 try{
  if((options.interrupt||active?.owner===options.owner)&&(active||synth.speaking||synth.pending))interrupt();
  active={owner:options.owner,u,settled:options.onSettled};
  synth.speak(u);
  if(options.preferFemale&&!isKnownFemale(voice))options.onVoiceFallback?.('Female Mandarin voice not identified. Using the available device Mandarin voice.');
  if(!saved&&!options.preferFemale){saved=identity(voice);try{window.localStorage.setItem(key,saved);}catch{}}
  return true;
 }catch{finish();options.onUnavailable?.(label.error);return false;}
}
function speak(text,opts={}){
 const options={owner:'mandarin',...opts};
 if(!text)return false;
 if(!synth||!utterance){options.onUnavailable?.(label.unsupported);return false;}
 if(pending&&(options.wait||pending.owner===options.owner))clearPending();
 const voice=choose(options);
 if(voice)return play(text,options,voice);
 // Never let the OS default pick another language or voice. Only explicit
 // pronunciation requests can wait for a browser that populates its list late.
 if(!options.wait)return false;
 pending={text,options,owner:options.owner,timeout:window.setTimeout(()=>{
  const request=pending;clearPending();
  if(!request)return;
  const ready=choose(request.options);
  if(ready)play(request.text,request.options,ready);
  else request.options.onUnavailable?.(saved&&!request.options.preferFemale?label.savedMissing:label.missing);
 },850)};
 return false;
}
synth?.addEventListener?.('voiceschanged',()=>{
 if(!pending)return;
 const voice=choose(pending.options);
 if(!voice)return;
 const request=pending;clearPending();
 play(request.text,request.options,voice);
});
window.lhsMandarinVoice={speak,cancel,isActive:owner=>active?.owner===owner||pending?.owner===owner};
})();
