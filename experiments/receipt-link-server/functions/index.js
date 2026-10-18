'use strict';
const {initializeApp} = require('firebase-admin/app');
const {getAuth} = require('firebase-admin/auth');
const {getFirestore, Timestamp} = require('firebase-admin/firestore');
const {onRequest} = require('firebase-functions/v2/https');
const {createHash} = require('node:crypto');
const {ulid} = require('ulid');
initializeApp();
const db = getFirestore();
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
class ReceiptError extends Error {
  constructor(code, status = 400, retryAfterSeconds) { super(code); Object.assign(this, {code, status, retryAfterSeconds}); }
}
function fail(code, status, retryAfterSeconds) { throw new ReceiptError(code, status, retryAfterSeconds); }
function validate(body) {
  if (!body || body.contractVersion !== 2) fail('unsupported_contract_version');
  // 첫 연결 실험은 YouTube Music만 받는다. 다른 제공업체의 입력 형식은 별도 검증한다.
  if (body.provider !== 'youtube_music') fail('unsupported_provider');
  if (typeof body.localReceiptId !== 'string' || typeof body.submissionId !== 'string' ||
      !uuid.test(body.localReceiptId) || !uuid.test(body.submissionId) ||
      typeof body.providerResourceId !== 'string' || !/^[A-Za-z0-9_-]{11}$/.test(body.providerResourceId) ||
      Object.keys(body).some(k => !['contractVersion','localReceiptId','submissionId','provider','providerResourceId'].includes(k))) fail('invalid_resource');
  return {contractVersion: 2, localReceiptId: body.localReceiptId.toLowerCase(), submissionId: body.submissionId.toLowerCase(), provider: body.provider, providerResourceId: body.providerResourceId};
}
async function authenticate(req) {
  const match = /^Bearer (\S+)$/.exec(req.headers.authorization || '');
  if (!match) fail('unauthenticated', 401);
  try {
    const token = await getAuth().verifyIdToken(match[1], true);
    if (token.firebase?.sign_in_provider !== 'anonymous') fail('forbidden', 403);
    return token.uid;
  } catch (error) {
    if (error instanceof ReceiptError) throw error;
    const code=typeof error.code==='string' && /^auth\/[a-z-]+$/.test(error.code) ? error.code : 'unknown';
    console.warn('익명 인증 확인 실패: '+code);
    fail('unauthenticated', 401);
  }
}
function ownerRef(uid) { return db.collection('owners').doc(uid); }
async function receive(uid, body) {
  const owner = ownerRef(uid);
  const requestRef = owner.collection('submissions').doc(body.submissionId);
  const resourceKey = createHash('sha256').update(`${body.provider}:${body.providerResourceId}`).digest('hex');
  const resourceRef = owner.collection('resources').doc(resourceKey);
  // 트랜잭션 재실행에서도 같은 후보 번호를 쓴다.
  const candidate = ulid();
  return db.runTransaction(async tx => {
    const [account, previous, resource] = await Promise.all([tx.get(owner), tx.get(requestRef), tx.get(resourceRef)]);
    if (account.data()?.deleted) fail('forbidden', 403);
    if (previous.exists) {
      const saved = previous.data();
      if (Object.keys(body).some(key => saved.input[key] !== body[key])) fail('idempotency_conflict', 409);
      return saved.response;
    }
    const now = Date.now();
    const bucket = Math.floor(now / 60000);
    const count = account.data()?.bucket === bucket ? account.data().count : 0;
    if (count >= 60) fail('rate_limited', 429, Math.ceil((60000 - now % 60000) / 1000));
    const importId = resource.exists ? resource.data().importId : candidate;
    const trackRef = owner.collection('imports').doc(importId);
    const response = {contractVersion: 2, localReceiptId: body.localReceiptId, submissionId: body.submissionId, importId};
    tx.set(owner, {deleted: false, bucket, count: count + 1}, {merge: true});
    if (!resource.exists) {
      tx.create(resourceRef, {importId});
      tx.create(trackRef, {contractVersion: 2, importId, provider: body.provider, providerResourceId: body.providerResourceId,
        status: 'awaiting_resolution', createdAt: Timestamp.fromMillis(now), updatedAt: Timestamp.fromMillis(now)});
    } else tx.update(trackRef, {updatedAt: Timestamp.fromMillis(now)});
    tx.create(requestRef, {input: body, response});
    return response;
  });
}
async function remove(uid) {
  const owner = ownerRef(uid);
  // 영구 차단 표식을 먼저 저장한다. 지연 요청은 새 기록을 만들 수 없다.
  await db.runTransaction(async tx => {
    await tx.get(owner);
    tx.set(owner, {deleted: true});
  });
  for (const name of ['imports', 'resources', 'submissions']) await db.recursiveDelete(owner.collection(name));
}
exports.receipts = onRequest({region: 'us-central1', maxInstances: 1, cors: false}, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    // 실험 코드와 에뮬레이터 인증을 클라우드에서 실수로 제공하지 않는다.
    if (!process.env.FIREBASE_AUTH_EMULATOR_HOST || !process.env.FIRESTORE_EMULATOR_HOST ||
        !process.env.GCLOUD_PROJECT?.startsWith('demo-')) fail('service_unavailable', 503);
    if (req.rawBody?.length > 2048) fail('invalid_resource', 413);
    const uid = await authenticate(req);
    if (req.path === '/v2/receipts' && req.method === 'POST') return res.json(await receive(uid, validate(req.body)));
    if (req.path === '/v2/personal-data' && req.method === 'DELETE') {
      await remove(uid); return res.status(204).end();
    }
    const account = await ownerRef(uid).get();
    if (account.data()?.deleted) fail('forbidden', 403);
    const match = /^\/v2\/imports\/([0-9A-HJKMNP-TV-Z]{26})$/.exec(req.path);
    if (match && req.method === 'GET') {
      const track = await ownerRef(uid).collection('imports').doc(match[1]).get();
      if (!track.exists) fail('forbidden', 403);
      const saved = track.data();
      return res.json({...saved, createdAt: saved.createdAt.toDate().toISOString(), updatedAt: saved.updatedAt.toDate().toISOString()});
    }
    fail('unsupported_contract_version', 404);
  } catch (error) {
    const known = error instanceof ReceiptError;
    res.status(known ? error.status : 503).json({code: known ? error.code : 'service_unavailable',
      ...(known && error.retryAfterSeconds !== undefined ? {retryAfterSeconds: error.retryAfterSeconds} : {})});
  }
});
