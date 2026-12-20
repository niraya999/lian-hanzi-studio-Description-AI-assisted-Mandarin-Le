import test from 'node:test';
import assert from 'node:assert/strict';
import {act2Registry} from './act2-registry.mjs';
const env={ACT2_ZH_REGISTRY_ID:'synthetic_zh_registry',ACT2_ID_REGISTRY_ID:'synthetic_id_registry'};
const req=(auth='Bearer test-grant-123')=>new Request('https://test.invalid/',{headers:{authorization:auth}});
const reply=(status,data)=>Response.json(data,{status});
const json=(id)=>Response.json({id,mimeType:'application/json',trashed:false});

test('fixed editions use only their deployment ID and the caller Drive grant', async()=>{
 for(const [bookId,id] of Object.entries({'vod-s02-act2-zh':env.ACT2_ZH_REGISTRY_ID,'vod-s02-act2-id':env.ACT2_ID_REGISTRY_ID})) {
  const response=await act2Registry(req(),{bookId,registryId:'not-accepted'},env,reply,async(url,opts)=>{
   assert.equal(url,'https://www.googleapis.com/drive/v3/files/'+id+'?fields=id,mimeType,trashed');
   assert.equal(opts.headers.Authorization,'Bearer test-grant-123');
   assert.equal(opts.redirect,'manual');
   return json(id);
  });
  assert.deepEqual(await response.json(),{registryId:id});
 }
});
test('missing grant or unexpected edition never reaches Drive',async()=>{
 for(const [request,bookId,expected] of [[req(''),'vod-s02-act2-zh',401],[req(),'__proto__',404],[req(),'vod-s02-act2-zh/draft',404]]) {
  const response=await act2Registry(request,{bookId},env,reply,()=>assert.fail('No Google request allowed'));
  assert.equal(response.status,expected);
 }
});
test('Google denial or incorrect metadata never returns private ID',async()=>{
 for(const upstream of [new Response('',{status:401}),new Response('',{status:403}),new Response('',{status:404}),json('unexpected_file'),Response.json({id:env.ACT2_ZH_REGISTRY_ID,mimeType:'application/json',trashed:true})]){
  const response=await act2Registry(req(),{bookId:'vod-s02-act2-zh'},env,reply,async()=>upstream);
  assert.equal(response.status,404);
  assert.deepEqual(await response.json(),{error:'NOT_FOUND'});
 }
});
