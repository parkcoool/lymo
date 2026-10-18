'use strict';
const {readFileSync, writeFileSync, renameSync, existsSync} = require('node:fs');
const {join} = require('node:path');
const {createHash} = require('node:crypto');
const modes = ['normal', 'transient', 'permanent', 'drop_once', 'delay_once'];
const digest = text => createHash('sha256').update(text.toLowerCase()).digest('hex');
function createFaultControl(file) {
function read() { return existsSync(file) ? JSON.parse(readFileSync(file)) : {mode:'normal', attempts:[]}; }
function write(value) { const temporary=file+'.tmp'; writeFileSync(temporary,JSON.stringify(value),{mode:0o600}); renameSync(temporary,file); }
function begin(body) {
  const value=read();
  if (!modes.includes(value.mode)) throw new Error('오류 실험 설정을 확인해 주세요.');
  let input; try { input=JSON.parse(body); } catch { return {mode:'normal'}; }
  if (typeof input.submissionId!=='string') return {mode:'normal'};
  const attempt={requestDigest:digest(input.submissionId), mode:value.mode, startedAt:new Date().toISOString()};
  value.attempts.push(attempt);
  if (['drop_once','delay_once'].includes(value.mode)) value.mode='normal';
  write(value); return {...attempt, index:value.attempts.length-1};
}
function finish(attempt, status, importId) {
  if (attempt.index===undefined) return;
  const value=read(); const saved=value.attempts[attempt.index];
  if (!saved || saved.requestDigest!==attempt.requestDigest || saved.startedAt!==attempt.startedAt) return;
  saved.status=status; if (typeof importId==='string') saved.importDigest=digest(importId);
  write(value);
}
function set(mode) { if(!modes.includes(mode)) throw new Error("오류 모드를 확인해 주세요."); write({mode,attempts:[]}); }
return {begin,finish,read,set};
}
const control=createFaultControl(join(__dirname, "../.device-faults.json"));
if(require.main===module){
 const mode=process.argv[2]; if(!modes.includes(mode)) throw new Error('normal, transient, permanent, drop_once, delay_once 중 하나를 선택해 주세요.');
 control.set(mode);console.log('접수 오류 실험 모드: '+mode);
}
module.exports={...control,createFaultControl};
