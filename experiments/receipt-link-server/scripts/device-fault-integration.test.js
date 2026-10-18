'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');
const {mkdtempSync,rmSync}=require('node:fs');const {tmpdir}=require('node:os');const {join}=require('node:path');const {randomUUID}=require('node:crypto');
const {createGateway}=require('./device-gateway');const {createFaultControl}=require('./device-faults');
test('실제 서버 저장 뒤 응답 제거·지연을 거쳐도 같은 요청과 서버 번호를 유지한다',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'lymo-fault-integration-'));const control=createFaultControl(join(directory,'control.json'));
 const key='c'.repeat(64);const server=createGateway(key,control);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+server.address().port;const prefix='/demo-lymo-receipt/us-central1/receipts';
 const headers={'Content-Type':'application/json','X-Lymo-Device-Key':key};let token;
 try{
  const identity=await fetch(base+'/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key',{method:'POST',headers:{...headers,Authorization:'Bearer owner'},body:'{"returnSecureToken":true}'});
  assert.equal(identity.status,200);token=(await identity.json()).idToken;assert.equal(typeof token,'string');headers.Authorization='Bearer '+token;
  const request={contractVersion:2,localReceiptId:randomUUID(),submissionId:randomUUID(),provider:'youtube_music',providerResourceId:'Fixture0001'};
  control.set('drop_once');
  await assert.rejects(fetch(base+prefix+'/v2/receipts',{method:'POST',headers,body:JSON.stringify(request)}));
  const replay=await fetch(base+prefix+'/v2/receipts',{method:'POST',headers,body:JSON.stringify(request)});assert.equal(replay.status,200);
  const received=await replay.json();const dropped=control.read().attempts;
  assert.equal(dropped.length,2);assert.equal(dropped[0].status,200);assert.equal(dropped[0].importDigest,dropped[1].importDigest);
  control.set('delay_once');request.submissionId=randomUUID();
  const abort=new AbortController();
  const pending=fetch(base+prefix+'/v2/receipts',{method:'POST',headers,body:JSON.stringify(request),signal:abort.signal});
  const rejection=assert.rejects(pending);
  const deadline=Date.now()+10000;
  while(control.read().attempts[0]?.status!==200&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,20));
  assert.equal(control.read().attempts[0]?.status,200);abort.abort();await rejection;
  const restored=await fetch(base+prefix+'/v2/receipts',{method:'POST',headers,body:JSON.stringify(request)});assert.equal(restored.status,200);
  assert.equal((await restored.json()).importId,received.importId);
  const delayed=control.read().attempts;assert.equal(delayed.length,2);assert.equal(delayed[0].requestDigest,delayed[1].requestDigest);assert.equal(delayed[0].importDigest,delayed[1].importDigest);
 }finally{
  if(token)await fetch(base+prefix+'/v2/personal-data',{method:'DELETE',headers});
  server.closeAllConnections();await new Promise(resolve=>server.close(resolve));rmSync(directory,{recursive:true,force:true});
 }
});
