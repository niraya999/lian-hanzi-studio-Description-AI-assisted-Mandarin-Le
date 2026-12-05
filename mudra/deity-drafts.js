/* Local snapshots shared by Mudra Studio and Deity Studio. No Drive writes. */
(() => {
  const KEY='lhs.mudra.deity-drafts.v1', PENDING='lhs.mudra.deity-pending.v1';
  const axes=['x','y','z'], fingers=['thumb','index','middle','ring','little'];
  const vector=(value,limit)=>value && axes.every(k=>Number.isFinite(value[k]) && Math.abs(value[k])<=limit);
  const joint=value=>Number.isFinite(value)&&Math.abs(value)<=360;
  const poseValid=pose=>pose?.rigHandedness==='anatomical-v1' && ['leftHand','rightHand'].every(side=>{
    const h=pose[side];
    return h && vector(h.position,10) && vector(h.rotation,360) && fingers.every(f=>{
      const d=h.fingers?.[f];
      return d && joint(d.spread) && Array.isArray(d.flex) && d.flex.length===3 && d.flex.every(joint);
    });
  });
  const targetValid=t=>Boolean(t && ['drive','project','catalog'].includes(t.kind) && /^[A-Za-z0-9_-]{1,160}$/.test(t.id) && typeof t.name==='string' && t.name.trim());
  const validId=id=>typeof id==='string' && /^[0-9a-f-]{36}$/.test(id);
  function read(){
    const rows=JSON.parse(localStorage.getItem(KEY)||'[]');
    if(!Array.isArray(rows))throw new Error('Invalid saved mudra drafts.');
    return rows;
  }
  function list(){
    try{return read().filter(r=>validId(r?.id) && targetValid(r.target) && typeof r.name==='string' && poseValid(r.pose));}
    catch{return [];}
  }
  function stage(pose){
    if(!poseValid(pose))throw new Error('This pose has incomplete hand controls.');
    const id=crypto.randomUUID();
    sessionStorage.setItem(PENDING,JSON.stringify({id,pose}));
    return id;
  }
  function pending(id){
    try{
      const p=JSON.parse(sessionStorage.getItem(PENDING)||'null');
      return validId(id)&&p?.id===id&&poseValid(p.pose)?p:null;
    }catch{return null;}
  }
  function save(id,target,name){
    const p=pending(id);
    if(!p || !targetValid(target) || typeof name!=='string' || !name.trim())throw new Error('Choose a deity and enter a name.');
    const rows=read();
    // Retrying the same handoff must not create a second copy.
    const existing=rows.find(r=>r.id===id);
    if(existing)throw new Error('This pose draft was already linked.');
    const row={id:p.id,target:{kind:target.kind,id:target.id,name:target.name.trim().slice(0,160)},name:name.trim().slice(0,100),pose:p.pose};
    localStorage.setItem(KEY,JSON.stringify([...rows,row]));
    try{sessionStorage.removeItem(PENDING);}catch{}
    return row;
  }
  const viewer=(id,restore=false)=>'./mudra/?'+(restore?'restoreDraft':'deityMudra')+'='+encodeURIComponent(id)+'#studio';
  window.lhsMudraDeityDrafts={stage,pending,save,list,viewer,find:id=>list().find(r=>r.id===id)};
})();
