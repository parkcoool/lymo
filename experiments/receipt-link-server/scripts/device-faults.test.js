'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');
const {mkdtempSync,rmSync}=require('node:fs');const {tmpdir}=require('node:os');const {join}=require('node:path');
const {createFaultControl}=require('./device-faults');const {createGateway}=require('./device-gateway');
test('오류 주입은 접수에만 적용하고 응답 유실은 한 번만 실행한다', async()=>{
 const directory=mkdtempSync(join(tmpdir(),'lymo-fault-test-'));
 const control=createFaultControl(join(directory,'control.json'));control.set('transient');
 const body=Buffer.from(JSON.stringify({submissionId:'00000000-0000-0000-0000-000000000001'}));
 const server=createGateway('a'.repeat(64),control);
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{
  const response=await fetch('http://127.0.0.1:'+server.address().port+'/demo-lymo-receipt/us-central1/receipts/v2/receipts',
   {method:'POST',headers:{'X-Lymo-Device-Key':'a'.repeat(64),'Content-Type':'application/json'},body});
  assert.equal(response.status,503);assert.deepEqual(await response.json(),{code:'service_unavailable'});
  assert.equal(control.read().attempts.length,1);
  control.set('drop_once');const first=control.begin(body);const repeated=control.begin(body);
  assert.equal(first.mode,'drop_once');assert.equal(repeated.mode,'normal');
  assert.equal(first.requestDigest,repeated.requestDigest);
  control.finish(first,200,'01ARZ3NDEKTSV4RRFFQ69G5FAV');
  assert.equal(control.read().attempts[0].status,200);
  assert.ok(!JSON.stringify(control.read()).includes('submissionId'));
 }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));rmSync(directory,{recursive:true,force:true});}
});
