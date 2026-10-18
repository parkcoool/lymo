'use strict';
// 개발자가 관리하는 루프백 demo 인증 서버에서만 실행한다. 제품 계정 복구 기능이 아니다.
const {readFileSync}=require('node:fs');const {createHash}=require('node:crypto');
const request=require('node:module').createRequire(require('node:path').join(__dirname,'../functions/package.json'));
const {initializeApp}=request('firebase-admin/app');const {getFirestore}=request('firebase-admin/firestore');const {getAuth}=request('firebase-admin/auth');
if(process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099'||process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080') throw new Error('루프백의 demo 에뮬레이터에서만 실행합니다.');
initializeApp({projectId:'demo-lymo-receipt'});
(async()=>{
 const summary=JSON.parse(readFileSync(process.argv[2]));
 const hashes=new Set(summary.receipts.map(r=>r.importDigest).filter(Boolean));
 if(!hashes.size) throw new Error('이미 연결된 기기 기록의 검증 요약이 필요합니다.');
 const db=getFirestore();const owners=await db.collection('owners').get();const matches=[];
 for(const owner of owners.docs){
  if(owner.data().deleted)continue;
  const imports=await owner.ref.collection('imports').get();
  const digests=imports.docs.map(d=>createHash('sha256').update(d.id.toLowerCase()).digest('hex'));
  if(digests.length===hashes.size&&digests.every(d=>hashes.has(d)))matches.push(owner.id);
 }
 if(matches.length!==1)throw new Error('기기와 같은 기록을 가진 실험 계정을 하나로 특정하지 못했습니다.');
 const before=await getAuth().getUser(matches[0]);
 if(before.disabled||before.providerData.length||before.email||before.phoneNumber)throw new Error('활성 익명 실험 계정만 대상으로 합니다.');
 const response=await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-lymo-receipt/accounts:update',{
  method:'POST',headers:{Authorization:'Bearer owner','Content-Type':'application/json'},
  body:JSON.stringify({localId:matches[0],lastLoginAt:Date.now().toString()})});
 if(response.status!==200)throw new Error('로컬 실험 세션 재인증 실패');
 const after=await getAuth().getUser(matches[0]);
 if(before.uid!==after.uid||before.tokensValidAfterTime!==after.tokensValidAfterTime)throw new Error('계정·인증 만료 기준 보존 검사 실패');
 console.log('기기와 같은 익명 demo 계정의 로컬 세션 재인증 완료 · 계정과 만료 검사는 유지');
})().catch(()=>{console.error('로컬 demo 세션 재인증을 완료하지 못했습니다.');process.exitCode=1;});
