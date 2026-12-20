import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {setTimeout as wait} from 'node:timers/promises';

const dir=mkdtempSync(join(tmpdir(),'quicktest-')).replaceAll('\\','/');
const base='http://127.0.0.1:49461';
const origin='https://example.test';
const env={...process.env,PORT:'49461',NODE_ENV:'production',FRONTEND_ORIGIN:origin,
 DATABASE_URL:'file:'+dir+'/smoke.db',EVIDENCE_DIR:dir+'/evidence',AI_ENABLED:'false'};
const credentials={email:'tester@example.test',password:crypto.randomUUID()};
for(const action of ['register','login']){
 const child=spawn(process.execPath,['server/scripts/start.mjs'],{env,stdio:'inherit'});
 const finished=once(child,'exit');
 try{
  for(let i=0;i<120;i++){
   if(child.exitCode!==null)throw Error('Startup failed');
   if(await fetch(base+'/api/health').then(r=>r.ok,()=>false))break;
   await wait(500);
  }
  assert.equal((await (await fetch(base+'/api/health')).json()).data.database,'connected');
  const page=await fetch(base+'/app/dashboard');
  const asset=(await page.text()).match(/src="(\/assets\/[^"]+)"/);
  assert(asset&& (await fetch(base+asset[1])).ok);
  for(const path of ['/.env','/server/src/app.ts','/data/smoke.db','/evidence/test.png'])assert.equal((await fetch(base+path)).status,404);
  const api=await fetch(base+'/api/unknown');
  assert(!api.ok&&api.headers.get('content-type').includes('json'));
  const post=from=>fetch(base+'/api/auth/'+action,{method:'POST',headers:{origin:from,'content-type':'application/json'},body:JSON.stringify(action==='register'?{...credentials,name:'Tester'}:credentials)});
  assert.equal((await post('https://other.test')).status,403);
  const response=await post(origin);
  assert(response.ok);
  if(action==='login')for(const flag of ['__Host-','HttpOnly','Secure','SameSite=Strict'])assert(response.headers.get('set-cookie').includes(flag));
 }finally{child.kill();await finished}
}
console.log('Production startup and restart passed');
