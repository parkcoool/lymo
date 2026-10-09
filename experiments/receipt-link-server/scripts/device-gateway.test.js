'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {createGateway, route} = require('./device-gateway');
test('기기 연결 키 없이 접근할 수 없고 관리 경로는 공개하지 않는다', async () => {
  const key = 'a'.repeat(64); const server = createGateway(key);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const base = 'http://127.0.0.1:' + server.address().port;
    assert.equal((await fetch(base + '/emulator/v1/projects/demo-lymo-receipt/accounts')).status, 403);
    assert.equal((await fetch(base + '/emulator/v1/projects/demo-lymo-receipt/accounts', {headers: {'X-Lymo-Device-Key': key}})).status, 404);
    assert.equal((await fetch(base + '/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key', {method:'POST',headers:{'X-Lymo-Device-Key':key,'Content-Type':'application/json',Authorization:'Bearer owner'},body:JSON.stringify({returnSecureToken:true,localId:'fixture-admin-input'})})).status,400);
    assert.equal(route('POST', '/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key').port, 9099);
    assert.equal(route('POST', '/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key'), null);
    assert.equal(route('GET', '/v1/imports/any'), null);
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});
