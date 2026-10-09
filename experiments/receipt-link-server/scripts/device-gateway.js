'use strict';
const http = require('node:http');
const {timingSafeEqual} = require('node:crypto');
const faults = require('./device-faults');

// 기기에는 필요한 인증·접수 경계만 공개한다. 에뮬레이터 관리 API는 루프백에 남긴다.
function route(method, path) {
  if (method === 'POST' && ['/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key',
    '/securetoken.googleapis.com/v1/token?key=demo-key'].includes(path)) return {port: 9099, path};
  const prefix = '/demo-lymo-receipt/us-central1/receipts';
  if ((method === 'POST' && path === prefix + '/v2/receipts') ||
      (method === 'DELETE' && path === prefix + '/v2/personal-data') ||
      (method === 'GET' && new RegExp('^' + prefix + '/v2/imports/[0-9A-HJKMNP-TV-Z]{26}$').test(path))) return {port: 5001, path};
  return null;
}
function createGateway(secret, faultControl = null) {
  if (!/^[a-f0-9]{64}$/.test(secret)) throw new Error('기기 연결 설정을 먼저 준비해 주세요.');
  return http.createServer((req, res) => {
    const provided = req.headers['x-lymo-device-key'];
    if (typeof provided !== 'string' || !/^[a-f0-9]{64}$/.test(provided) ||
        !timingSafeEqual(Buffer.from(provided), Buffer.from(secret))) {
      res.writeHead(403, {'Content-Type': 'application/json'}); return res.end('{"code":"forbidden"}');
    }
    const target = route(req.method, req.url);
    if (!target) { res.writeHead(404); return res.end(); }
    let size = 0; const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size <= 2048) chunks.push(chunk);
      else if (!res.headersSent) { res.writeHead(413); res.end(); }
    });
    req.on('end', () => {
      if (size > 2048) return;
      const body = Buffer.concat(chunks);
      if(target.port===9099){
        let input;try{input=JSON.parse(body);}catch{res.writeHead(400);return res.end();}
        const keys=input&&typeof input==='object'&&!Array.isArray(input)?Object.keys(input):[];
        const valid=target.path.includes('accounts:signUp')?
          keys.length===1&&input.returnSecureToken===true:
          keys.length===2&&keys.includes('grant_type')&&keys.includes('refresh_token')&&input.grant_type==='refresh_token'&&typeof input.refresh_token==='string'&&input.refresh_token.length>0;
        if(!valid){res.writeHead(400,{'Content-Type':'application/json'});return res.end('{"code":"invalid_resource"}');}
      }
      let attempt = {mode:'normal'};
      try {
        if (faultControl && req.method==='POST' && target.path.endsWith('/v2/receipts')) attempt=faultControl.begin(body);
      } catch { res.writeHead(503, {'Content-Type':'application/json'}); return res.end('{"code":"service_unavailable"}'); }
      if (['transient','permanent'].includes(attempt.mode)) {
        const status=attempt.mode==='transient'?503:400;
        faultControl.finish(attempt,status);
        res.writeHead(status, {'Content-Type':'application/json','Cache-Control':'no-store'});
        return res.end(JSON.stringify({code:attempt.mode==='transient'?'service_unavailable':'invalid_resource'}));
      }
      const headers = {'Content-Type': 'application/json'};
      if (target.port===5001 && req.headers.authorization) headers.Authorization = req.headers.authorization;
      const proxy = http.request({host: '127.0.0.1', port: target.port, path: target.path, method: req.method, headers}, upstream => {
        if (faultControl && attempt.index!==undefined) {
          const responseChunks=[];
          upstream.on('data', chunk=>responseChunks.push(chunk));
          upstream.on('end', ()=>{
            const data=Buffer.concat(responseChunks);
            let result;try{result=JSON.parse(data);}catch{result={};}
            faultControl.finish(attempt,upstream.statusCode,result.importId);
            if (attempt.mode==='drop_once' && upstream.statusCode===200) { res.destroy();return; }
            const deliver=()=>{if(!res.destroyed){res.writeHead(upstream.statusCode,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(data);}};
            if(attempt.mode==='delay_once' && upstream.statusCode===200) {
              const timer=setTimeout(deliver,20000);res.on('close',()=>clearTimeout(timer));
            }else deliver();
          });
          upstream.on('error', ()=>{if(!res.destroyed)res.destroy();});
        }else{
          res.writeHead(upstream.statusCode, {'Content-Type': 'application/json', 'Cache-Control': 'no-store'});
          upstream.pipe(res);
        }
      });
      proxy.setTimeout(15000, () => proxy.destroy());
      proxy.on('error', () => {
        if (!res.headersSent) res.writeHead(503, {'Content-Type': 'application/json'});
        if (!res.writableEnded) res.end('{"code":"service_unavailable"}');
      });
      res.on('close', () => { if (!res.writableEnded) proxy.destroy(); });
      proxy.end(body);
    });
    req.on('error', () => { if (!res.writableEnded) res.end(); });
  });
}
if (require.main === module) {
  const {readFileSync} = require('node:fs');
  const settings = JSON.parse(readFileSync(require('node:path').join(__dirname, '../.device-settings.json')));
  if (!/^((10\.)|(192\.168\.)|(172\.(1[6-9]|2\d|3[01])\.))/.test(settings.address)) throw new Error('로컬 Wi-Fi 주소가 필요합니다.');
  const server = createGateway(settings.secret, faults);
  server.on('error', error=>{
    console.error(error.code==='EADDRNOTAVAIL'?'기기 창구 주소가 현재 네트워크에 없습니다. prepare:device를 다시 실행해 주세요.':'기기 창구를 실행하지 못했습니다.');
    process.exitCode=1;
  });
  server.listen(5443, settings.address, () => console.log('기기 연결 창구 준비 완료 · 로컬 포트 5443'));
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { server.close(); server.closeAllConnections(); });
}
module.exports = {createGateway, route};
