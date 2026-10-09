'use strict';
const {test, after} = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {initializeApp} = require('firebase-admin/app');
const {getFirestore} = require('firebase-admin/firestore');
initializeApp({projectId: 'demo-lymo-receipt'});
const db = getFirestore();
const createdUsers = [];
after(async () => { for (const uid of createdUsers) await db.recursiveDelete(db.collection('owners').doc(uid)); });
const base = 'http://127.0.0.1:5001/demo-lymo-receipt/us-central1/receipts';
async function identity() {
  const response = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key', {
    method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({returnSecureToken: true})});
  assert.equal(response.status, 200);
  const result = await response.json(); createdUsers.push(result.localId); return result;
}
function input() { return {contractVersion: 2, localReceiptId: randomUUID(), submissionId: randomUUID(), provider: 'youtube_music', providerResourceId: 'AbCdEf12345'}; }
async function call(token, path, method = 'GET', body) {
  const response = await fetch(base + path, {method, headers: {'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json'}, ...(body ? {body: JSON.stringify(body)} : {})});
  return {status: response.status, body: response.status === 204 ? null : await response.json()};
}
test('응답 유실 후 재전송과 동시 재공유는 하나의 접수만 유지한다', async () => {
  const user = await identity(); const request = input();
  const first = await call(user.idToken, '/v2/receipts', 'POST', request);
  assert.equal(first.status, 200);
  const before = (await call(user.idToken, '/v2/imports/' + first.body.importId)).body;
  const repeated = await call(user.idToken, '/v2/receipts', 'POST', request);
  assert.deepEqual(repeated, first);
  const reordered = Object.fromEntries(Object.entries(request).reverse());
  assert.deepEqual(await call(user.idToken, '/v2/receipts', 'POST', reordered), first);
  assert.deepEqual((await call(user.idToken, '/v2/imports/' + first.body.importId)).body, before);
  await db.collection('owners').doc(user.localId).collection('imports').doc(first.body.importId).update({readingPosition: {section: 'fixture-section'}});
  const results = await Promise.all(Array.from({length: 8}, () => call(user.idToken, '/v2/receipts', 'POST', {...request, submissionId: randomUUID()})));
  assert.ok(results.every(r => r.status === 200 && r.body.importId === first.body.importId));
  assert.equal((await db.collection('owners').doc(user.localId).collection('imports').get()).size, 1);
  assert.deepEqual((await call(user.idToken, '/v2/imports/' + first.body.importId)).body.readingPosition, {section: 'fixture-section'});
  assert.equal(before.status, 'awaiting_resolution'); assert.equal(before.canonicalTrackId, undefined);
});
test('요청 번호 충돌, 잘못된 입력과 미지원 버전을 거부한다', async () => {
  const user = await identity(); const request = input();
  await call(user.idToken, '/v2/receipts', 'POST', request);
  assert.equal((await call(user.idToken, '/v2/receipts', 'POST', {...request, providerResourceId: 'BbCdEf12345'})).body.code, 'idempotency_conflict');
  assert.equal((await call(user.idToken, '/v2/receipts', 'POST', {...input(), providerResourceId: 'https://example.com'})).body.code, 'invalid_resource');
  assert.equal((await call(user.idToken, '/v2/receipts', 'POST', {...input(), contractVersion: 1})).body.code, 'unsupported_contract_version');
  assert.equal((await call(user.idToken, '/v1/imports/anything')).status, 404);
});
test('다른 계정과 인증 없는 요청을 차단한다', async () => {
  const a = await identity(), b = await identity();
  const saved = await call(a.idToken, '/v2/receipts', 'POST', input());
  assert.equal((await call(b.idToken, '/v2/imports/' + saved.body.importId)).status, 403);
  assert.equal((await call('invalid', '/v2/receipts', 'POST', input())).status, 401);
});
test('삭제와 동시 접수 후 지연 요청으로 개인 기록이 되살아나지 않는다', async () => {
  const user = await identity(); const request = input();
  await call(user.idToken, '/v2/receipts', 'POST', request);
  await Promise.all([call(user.idToken, '/v2/personal-data', 'DELETE'), ...Array.from({length: 5}, () => call(user.idToken, '/v2/receipts', 'POST', input()))]);
  assert.equal((await call(user.idToken, '/v2/receipts', 'POST', request)).status, 403);
  assert.equal((await db.collection('owners').doc(user.localId).collection('imports').get()).size, 0);
  assert.equal((await db.collection('owners').doc(user.localId).collection('submissions').get()).size, 0);
});
test('계정별 요청 상한을 넘으면 대기 시간을 반환한다', async () => {
  const user = await identity();
  await db.collection('owners').doc(user.localId).set({deleted: false, bucket: Math.floor(Date.now()/60000), count: 60});
  const result = await call(user.idToken, '/v2/receipts', 'POST', input());
  assert.equal(result.status, 429); assert.equal(result.body.code, 'rate_limited'); assert.ok(result.body.retryAfterSeconds >= 0);
});
