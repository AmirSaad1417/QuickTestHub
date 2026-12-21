import sharp from 'sharp';
import {readdir} from 'node:fs/promises';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import type {AddressInfo} from 'node:net';
interface Row {number:number;code:string;updatedAt:string;id:string;title:string;projectId:string;steps:{id:string;action:string;expected:string}[];requirementIds:string[];executionId:string;status:string}
interface Run {number:number;id:string;status:string;results:{id:string;action:string;expected:string;actual:string;outcome:string}[]}
test('real HTTP APIs with an isolated migrated database',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'qth-api-'));const file=join(dir,'test.db');new DatabaseSync(file).close();
 process.env.EVIDENCE_DIR=join(dir,'images');
 process.env.AI_ENABLED='false'; // HTTP regression must never inherit live provider enablement.
 process.env.DATABASE_URL='file:'+file.replaceAll('\\','/');process.env.NODE_ENV='test';process.env.FRONTEND_ORIGIN='http://127.0.0.1:5174';
 execFileSync(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy'],{env:process.env,stdio:'pipe'});
 const {app}=await import('../src/app.js');const {db}=await import('../src/lib/db.js');
 const server=app.listen(0,'127.0.0.1');await new Promise<void>(resolve=>server.once('listening',resolve));
 const base='http://127.0.0.1:'+(server.address() as AddressInfo).port+'/api';
 async function req(path:string,method='GET',body?:unknown,cookie='',origin:string|null=process.env.FRONTEND_ORIGIN!,tag?:string):Promise<Response>{
  if(tag===undefined && (['PUT','DELETE','PATCH'].includes(method)||path.endsWith('/complete'))&&!path.includes('/members/')&&!path.startsWith('/attachments/')){
   const current=await req(path.replace(/\/(status|complete)$/,''),'GET',undefined,cookie);
   if(current.ok){
    const row=(await current.json()).data;
    tag=JSON.stringify(String(row.updatedAt??row.revision));
   }
  }
  return fetch(base+path,{method,headers:{...(tag?{'If-Match':tag}:{}),...(origin?{Origin:origin}:{}),...(cookie?{Cookie:cookie}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},body:body===undefined?undefined:JSON.stringify(body)})}
 async function data<T>(path:string,method='GET',body?:unknown,cookie='',status=200){const res=await req(path,method,body,cookie);const json=await res.json() as {data:T};assert.equal(res.status,status,JSON.stringify(json));return json.data}
 const password='Test-only-password-42';let alice='',bob='',p:Row,r:Row,s:Row,c:Row,other:Row,failed:Run;
 const save=(path:string,value:unknown,method='POST')=>data<Row>(path,method,value,alice,method==='POST'?201:200);
 try{
 await t.test('health and unauthenticated rejection',async()=>{assert.equal((await req('/health')).status,200);assert.equal((await req('/projects')).status,401)});
 await t.test('registration, duplicate emails, validation and password hashing',async()=>{
  for(const name of ['Alice','Bob']){const user=await data<object>('/auth/register','POST',{name,email:name+'@example.test',password},'',201);assert.deepEqual(Object.keys(user).sort(),['email','id','name']);}
  assert.equal((await req('/auth/register','POST',{name:'Duplicate',email:'ALICE@example.test',password})).status,409);
  assert.equal((await req('/auth/register','POST',{name:'',email:'bad',password:'short'})).status,400);
  const stored=await db.user.findUniqueOrThrow({where:{email:'alice@example.test'}});assert.notEqual(stored.passwordHash,password);assert.match(stored.passwordHash,/^\$2/);
 });
 await t.test('login and HTTP-only cookies; session tokens hashed in database',async()=>{
  assert.equal((await req('/auth/login','POST',{email:'alice@example.test',password:'Wrong-password'})).status,401);
  for(const name of ['alice','bob']){const res=await req('/auth/login','POST',{email:name+'@example.test',password});assert.equal(res.status,200);const cookie=res.headers.get('set-cookie')!;assert.match(cookie,/HttpOnly/i);assert.match(cookie,/SameSite=Strict/i);assert.match(cookie,/Path=\//);if(name==='alice')alice=cookie.split(';')[0];else bob=cookie.split(';')[0];}
  assert.equal((await data<{email:string}>('/auth/me','GET',undefined,alice)).email,'alice@example.test');
  assert.ok(!JSON.stringify(await db.session.findMany()).includes(alice.split('=')[1]));
 });
 await t.test('CSRF and restrictive CORS',async()=>{
  assert.equal((await req('/projects','POST',{title:'blocked'},alice,null)).status,403);
  assert.equal((await req('/projects','POST',{title:'blocked'},alice,'https://evil.test')).status,403);
  assert.equal((await req('/projects','GET',undefined,alice,'https://evil.test')).status,403);
  const res=await req('/projects','OPTIONS');assert.equal(res.status,204);assert.equal(res.headers.get('access-control-allow-origin'),process.env.FRONTEND_ORIGIN);
 });
 await t.test('project create update list and detail',async()=>{
  p=await save('/projects',{title:'Release'});p=await save('/projects/'+p.id,{title:'Updated release',status:'Active'},'PUT');assert.equal(p.title,'Updated release');
  assert.equal((await data<Row>('/projects/'+p.id,'GET',undefined,alice)).id,p.id);assert.equal((await data<Row[]>('/projects','GET',undefined,alice)).length,1);other=await save('/projects',{title:'Other'});
 });
 await t.test('requirement suite case associations and ordered steps',async()=>{
  r=await save('/requirements',{title:'Receipt',projectId:p.id});s=await save('/suites',{title:'Smoke',projectId:p.id});
  c=await save('/cases',{title:'Pay',projectId:p.id,suiteId:s.id,requirementIds:[r.id],status:'Ready',steps:[{action:'Open',expected:'Items'},{action:'Pay',expected:'Receipt'}]});assert.equal(c.steps.length,2);assert.equal(c.steps[0].action,'Open');assert.deepEqual(c.requirementIds,[r.id]);
 });
 await t.test('metadata-only edits retain ordered steps and linked requirements',async()=>{
  const updated=await save('/cases/'+c.id,{title:c.title,priority:'High'},'PUT');
  assert.deepEqual(updated.steps,c.steps);
  assert.deepEqual(updated.requirementIds,c.requirementIds);
  c=updated;
 });
 await t.test('two-user isolation across reads updates deletes and associations',async()=>{
  for(const [kind,row] of [['projects',p],['requirements',r],['suites',s],['cases',c]] as const){for(const method of ['GET','DELETE','PUT'])assert.equal((await req('/'+kind+'/'+row.id,method,method==='PUT'?{title:'Stolen'}:undefined,bob)).status,404);assert.deepEqual(await data<Row[]>('/'+kind,'GET',undefined,bob),[]);}
  assert.equal((await req('/requirements','POST',{title:'Stolen',projectId:p.id},bob)).status,404);
 });
 await t.test('cross-project associations and invalid status rejected',async()=>{
  assert.equal((await req('/cases','POST',{title:'Bad',projectId:other.id,suiteId:s.id},alice)).status,400);
  assert.equal((await req('/cases','POST',{title:'Bad',projectId:other.id,requirementIds:[r.id]},alice)).status,400);
  assert.equal((await req('/projects','POST',{title:'Bad',status:'Unknown'},alice)).status,400);
 });
 await t.test('relinking a case invalidates a pending execution without changing steps',async()=>{
  const stale={caseId:c.id,caseUpdatedAt:c.updatedAt,results:c.steps.map(step=>({...step,outcome:'Pass'}))};
  const version=JSON.stringify(c.updatedAt);
  await save('/cases/'+c.id,{title:c.title,requirementIds:[]},'PUT');
  assert.equal((await req('/cases/'+c.id,'PUT',{title:'Stale'},alice,undefined,version)).status,409);
  assert.equal((await req('/cases/'+c.id,'DELETE',undefined,alice,undefined,version)).status,409);
  assert.equal((await req('/cases/'+c.id,'PUT',{title:'Missing'},alice,undefined,'')).status,409);
  assert.equal((await req('/executions','POST',{caseId:c.id,results:stale.results},alice)).status,400);
  assert.equal((await req('/executions','POST',stale,alice)).status,409);
  assert.deepEqual(await data('/executions','GET',undefined,alice),[]);
  c=await save('/cases/'+c.id,{title:c.title,requirementIds:[r.id]},'PUT');
 });
 await t.test('failed execution and linked defect saved atomically',async()=>{
  failed=await data<Run>('/executions','POST',{caseId:c.id,caseUpdatedAt:c.updatedAt,results:c.steps.map((step,i)=>({...step,outcome:i?'Fail':'Pass',actual:'Observed'})),defect:{title:'Missing receipt',priority:'High'}},alice,201);assert.equal(failed.status,'Fail');
  const defects=await data<Row[]>('/defects','GET',undefined,alice);assert.equal(defects.length,1);assert.equal(defects[0].executionId,failed.id);
  assert.equal((await req('/executions/'+failed.id,'GET',undefined,bob)).status,404);assert.equal((await req('/defects/'+defects[0].id,'GET',undefined,bob)).status,404);
 });
 await t.test('step reorder edit add remove preserves snapshots and rejects stale runs',async()=>{
  c=await save('/cases/'+c.id,{title:'Pay revised',steps:[{...c.steps[1],expected:'Revised'},c.steps[0],{action:'New',expected:'Done'}]},'PUT');assert.equal(c.steps[0].action,'Pay');
  c=await save('/cases/'+c.id,{title:c.title,steps:c.steps.slice(0,2)},'PUT');assert.equal(c.steps.length,2);
  assert.deepEqual(await data<Run>('/executions/'+failed.id,'GET',undefined,alice),failed);
  assert.equal((await req('/executions','POST',{caseId:c.id,caseUpdatedAt:c.updatedAt,results:failed.results},alice)).status,409);
 });
 await t.test('retest preserves both attempts; defect status update and link validation',async()=>{
  const passed=await data<Run>('/executions','POST',{caseId:c.id,caseUpdatedAt:c.updatedAt,results:c.steps.map(step=>({...step,outcome:'Pass',actual:'Fixed'}))},alice,201);assert.equal(passed.status,'Pass');
  const attempts=await data<Run[]>('/executions?caseId='+c.id,'GET',undefined,alice);assert.equal(attempts.length,2);assert.deepEqual(attempts.find(e=>e.id===failed.id),failed);
  assert.equal((await req('/defects','POST',{title:'Bad',projectId:p.id,caseId:c.id,executionId:passed.id},alice)).status,400);
  const defect=(await data<Row[]>('/defects','GET',undefined,alice))[0];assert.equal((await req('/defects/'+defect.id,'PUT',{title:defect.title,status:'Closed'},alice)).status,409);
 });
 await t.test('deletion guards historical evidence and supports disposable CRUD',async()=>{
  for(const [kind,row] of [['projects',p],['requirements',r],['suites',s],['cases',c]] as const)assert.equal((await req('/'+kind+'/'+row.id,'DELETE',undefined,alice)).status,409);
  const temp=await save('/projects',{title:'Disposable'});assert.equal((await req('/projects/'+temp.id,'DELETE',undefined,alice)).status,200);assert.equal((await req('/projects/'+temp.id,'GET',undefined,alice)).status,404);
 });
 await t.test('failed validation leaves no partial data; persistence after reconnect',async()=>{
  assert.equal((await req('/executions','POST',{caseId:c.id,caseUpdatedAt:c.updatedAt,results:[]},alice)).status,400);
  assert.equal((await req('/executions','POST',{caseId:c.id,caseUpdatedAt:c.updatedAt,results:c.steps.map(step=>({...step,outcome:'Pass'})),defect:{title:'Bad'}},alice)).status,400);
  await db.$disconnect();await db.$connect();assert.equal(await db.testExecution.count(),2);assert.equal(await db.defect.count(),1);
  assert.ok((await data<unknown[]>('/activity','GET',undefined,alice)).length>0);assert.deepEqual(await data<unknown[]>('/activity','GET',undefined,bob),[]);
 });
 await t.test('updates preserve omitted fields and reject empty statuses',async()=>{
  const draft=await save('/requirements',{title:'Temporary',projectId:p.id,description:'Keep context',priority:'High'});
  const updated=await data<{description:string;priority:string}>('/requirements/'+draft.id,'PUT',{title:'Renamed'},alice);
  assert.equal(updated.description,'Keep context');assert.equal(updated.priority,'High');
  assert.equal((await req('/requirements/'+draft.id,'PUT',{title:'Bad',status:''},alice)).status,400);
  assert.equal((await req('/requirements/'+draft.id,'DELETE',undefined,alice)).status,200);
  const suite=await save('/suites',{title:'Temporary suite',projectId:p.id});await save('/suites/'+suite.id,{title:'Edited suite'},'PUT');assert.equal((await req('/suites/'+suite.id,'DELETE',undefined,alice)).status,200);
 });
 await t.test('manual defects and ownership protect related data',async()=>{
  const defect=await save('/defects',{title:'Manual bug',projectId:p.id,caseId:c.id});
  for(const method of ['PUT','DELETE'])assert.equal((await req('/defects/'+defect.id,method,method==='PUT'?{title:'Stolen'}:undefined,bob)).status,404);
  assert.equal((await req('/defects','POST',{title:'Cross-project',projectId:other.id,caseId:c.id},alice)).status,400);
  assert.equal((await req('/executions','POST',{caseId:c.id,caseUpdatedAt:c.updatedAt,results:c.steps.map(step=>({...step,outcome:'Pass'}))},bob)).status,404);
  assert.equal((await req('/defects/'+defect.id,'DELETE',undefined,alice)).status,200);
 });
 await t.test('Open standalone defects allow same-project corrections but keep reviewed links',async()=>{
  const project=await save('/projects',{title:'Link corrections'});
  const make=(title:string)=>save('/cases',{projectId:project.id,title});
  const first=await make('Desktop'),second=await make('Mobile');
  const bug=await save('/defects',{projectId:project.id,title:'Overlap',caseId:first.id});
  const path='/defects/'+bug.id;
  const link=(caseId:string|null)=>req(path,'PUT',{title:bug.title,caseId},alice).then(r=>r.status);
  assert.equal(await link(second.id),200);
  assert.equal((await data<{caseId:string}>(path,'GET',undefined,alice)).caseId,second.id);
  assert.equal(await link(c.id),400);
  assert.equal(await link(null),200);
  assert.equal((await data<{caseId:string}>(path,'GET',undefined,alice)).caseId,'');
  assert.equal(await link(first.id),200);
  const change=(status:string,details={})=>data(path+'/status','PATCH',{status,...details},alice);
  await change('In Progress');
  assert.equal(await link(second.id),409);
  await change('Resolved',{resolution:'Not a Bug',resolutionNotes:'Matches approved design'});
  assert.equal(await link(null),409);
  await change('Closed');
  assert.equal(await link(null),409);
  await change('Reopened',{reopeningReason:'New supporting evidence'});
  assert.equal(await link(second.id),409);
  await change('Open');
  assert.equal(await link(second.id),409);
  assert.equal((await data<{caseId:string}>(path,'GET',undefined,alice)).caseId,first.id);
 });
 await t.test('invalid step replacement rolls back without losing definitions',async()=>{
  const before=await data<Row>('/cases/'+c.id,'GET',undefined,alice);
  assert.equal((await req('/cases/'+c.id,'PUT',{title:c.title,steps:[c.steps[0],c.steps[0]]},alice)).status,400);
  const after=await data<Row>('/cases/'+c.id,'GET',undefined,alice);assert.deepEqual(after,before);
 });
 await t.test('project team, scoped assignments, least privilege and revocation',async()=>{
  const project=await save('/projects',{title:'Shared'});
  const team='/projects/'+project.id+'/members';
  const accounts=await Promise.all(['dev','outside','second'].map(async name=>{
   const email=name+'@example.test';
   const {id}=await data<Row>('/auth/register','POST',{name,email,password},'',201);
   const res=await req('/auth/login','POST',{email,password});
   return {id,email,cookie:res.headers.get('set-cookie')!.split(';')[0]};
  }));
  const [dev,outside,second]=accounts;
  const add=(email:string,role:string,cookie=alice)=>req(team,'POST',{email,role},cookie).then(r=>r.status);
  const owner=await data<Row>('/auth/me','GET',undefined,alice);
  const qa=await data<Row>('/auth/me','GET',undefined,bob);
  assert.equal(await add('alice@example.test','Developer'),409);
  assert.equal(await add('bob@example.test','Owner'),400);
  assert.equal(await add(dev.email,'Developer'),201);
  assert.equal(await add(' BOB@example.test ','QA Tester'),201);
  assert.equal(await add('bob@example.test','Developer'),409);
  assert.equal(await add(dev.email,'Developer',bob),403);
  assert.equal(await add(second.email,'Developer'),201);
  assert.equal((await req(team+'/'+owner.id,'DELETE',undefined,alice)).status,409);
  assert.equal((await req(team+'/'+qa.id,'DELETE',undefined,dev.cookie)).status,403);
  assert.equal((await req('/projects/'+project.id,'DELETE',undefined,bob)).status,403);
  assert.equal((await req('/projects/'+project.id,'PUT',{title:'Rename'},dev.cookie)).status,403);
  assert.equal((await data<Row[]>('/projects','GET',undefined,bob)).length,1);
  const projectId=project.id;
  const create=(kind:string,body:object)=>data<Row>('/'+kind,'POST',{title:'QA check',projectId,...body},bob,201);
  const requirement=await create('requirements',{}),suite=await create('suites',{});
  const tc=await create('cases',{suiteId:suite.id,requirementIds:[requirement.id],steps:[{action:'Try',expected:'Done'}]});
  { // Plan permissions, lifecycle and non-destructive links
   const draft={projectId,title:'Smoke'};
   const created=await data<Row>('/plans','POST',draft,bob,201);
   const url='/plans/'+created.id;
   const active={...draft,status:'Active',scope:'Web',objectives:'Checkout',strategy:'Manual',exitCriteria:'Review',startDate:'2026-12-15',endDate:'2026-12-15',suiteIds:[suite.id]};
   const update=(body:object,cookie=bob)=>req(url,'PUT',body,cookie).then(r=>r.status);
   assert.equal(await update(active),200);
   const empty=await create('suites',{title:'Empty'});
   assert.equal(await update({...active,suiteIds:[empty.id]}),200);
   assert.equal(await update({...active,suiteIds:[suite.id,empty.id]}),200);
   tc.updatedAt=(await data<Row>('/cases/'+tc.id,'PUT',{title:tc.title,status:'Ready'},bob)).updatedAt;
   assert.equal(await update({...active,endDate:'2026-12-14'}),400);
   assert.equal(await update({...active,suiteIds:[s.id]}),400);
   assert.equal(await update({...active,suiteIds:[suite.id,suite.id]}),400);
   assert.equal(await update({...active,scope:''}),400);
   assert.equal(await update({...active,suiteIds:[]}),200);
   assert.equal(await update(active),200);
   assert.equal((await req(url,'PUT',draft,bob,undefined,'"1"')).status,409);
   assert.equal(await update(draft),200);
   assert.deepEqual((await data<{suiteIds:string[]}>(url,'GET',undefined,alice)).suiteIds,[]);
   assert.equal(await update(active),200);
   assert.equal((await req(url,'GET',undefined,dev.cookie)).status,200);
   assert.equal(await update(active,dev.cookie),403);
   assert.equal((await req(url,'DELETE',undefined,dev.cookie)).status,403);
   assert.equal((await req(url,'GET',undefined,outside.cookie)).status,404);
   assert.equal(await update(active,outside.cookie),404);
   assert.equal(await update({...active,status:'Completed'}),400);
   assert.equal((await req(url+'/complete','POST',{},alice)).status,400);
   assert.equal((await req(url+'/complete','POST',{confirm:true},dev.cookie)).status,403);
   assert.equal((await data<Row>(url+'/complete','POST',{confirm:true},bob)).status,'Completed');
   assert.equal(await update(active),409);
   assert.equal((await req(url,'GET',undefined,outside.cookie)).status,404);
   assert.equal((await req(url,'DELETE',undefined,bob)).status,200);
   assert.equal((await req('/suites/'+suite.id,'GET',undefined,bob)).status,200);
   assert.equal((await req('/cases/'+tc.id,'GET',undefined,bob)).status,200);
   await data('/plans','POST',draft,alice,201);
  }
  const run={caseId:tc.id,caseUpdatedAt:tc.updatedAt,results:tc.steps.map(step=>({...step,outcome:'Fail'}))};
  const upload=async(path:string,payload:object,files:Buffer[],cookie=bob,method='POST')=>{
   const form=new FormData();form.set('payload',JSON.stringify(payload));
   for(const file of files)form.append('images',new Blob([new Uint8Array(file)],{type:'image/png'}),'../screen.png');
   return fetch(base+path,{method,headers:{Cookie:cookie,Origin:process.env.FRONTEND_ORIGIN!,...(method==='PUT'?{'If-Match':JSON.stringify((await data<Row>(path,'GET',undefined,cookie)).updatedAt)}:{})},body:form});
  };
  const image=sharp({create:{width:12,height:12,channels:3,background:'red'}});
  const png=await image.png().toBuffer();
  const draft={projectId,title:'Screenshot'};
  assert.equal((await upload('/defects',draft,[png,Buffer.from('<svg/>')])).status,400);
  assert.deepEqual(await readdir(process.env.EVIDENCE_DIR!),[]);
  assert.equal((await upload('/defects',draft,[Buffer.alloc(5242881)])).status,400);
  assert.equal((await upload('/defects',draft,Array(6).fill(png))).status,400);
  assert.equal((await upload('/defects',draft,[png],dev.cookie)).status,403);
  const uploaded=await upload('/defects',draft,[png,await image.jpeg().toBuffer(),await image.webp().toBuffer()]);
  assert.equal(uploaded.status,201);
  const evidence=(await uploaded.json()).data;
  const imagePath='/attachments/'+evidence.attachments[0].id;
  assert.equal((await req(imagePath)).status,401);
  assert.equal((await req(imagePath,'GET',undefined,outside.cookie)).status,404);
  assert.equal((await req(imagePath,'GET',undefined,dev.cookie)).status,404);
  await data('/defects/'+evidence.id,'PUT',{...draft,assigneeId:dev.id},bob);
  assert.equal((await req(imagePath,'GET',undefined,dev.cookie)).status,200);
  assert.equal((await req(imagePath,'GET',undefined,second.cookie)).status,404);
  assert.equal((await upload('/defects/'+evidence.id,draft,[png,png,png],bob,'PUT')).status,400);
  await data('/defects/'+evidence.id,'PUT',{...draft,removeImages:[evidence.attachments[0].id]},bob);
  assert.equal((await req(imagePath,'GET',undefined,bob)).status,404);
  await data('/defects/'+evidence.id,'DELETE',undefined,bob);
  assert.deepEqual(await readdir(process.env.EVIDENCE_DIR!),[]);
  const original=(await (await upload('/executions',{...run,defect:{title:'Bug'}},[png])).json()).data;
  const proof='/attachments/'+original.attachments[0].id;
  assert.equal((await req(proof,'DELETE',undefined,bob)).status,400);
  assert.equal((await req(proof,'GET',undefined,dev.cookie)).status,200);
  const bug=(await data<Row[]>('/defects?projectId='+projectId,'GET',undefined,alice))[0];
  assert.equal(bug.executionId,original.id);
  const path='/defects/'+bug.id;
  const assign=(assigneeId:string)=>req(path,'PUT',{title:'Bug',assigneeId},bob).then(r=>r.status);
  assert.equal(await assign(qa.id),400);
  assert.equal(await assign(outside.id),400);
  assert.equal((await req('/defects','POST',{title:'Cross',projectId:other.id,assigneeId:dev.id},alice)).status,400);
  const discover=()=>data<Row[]>('/search?q=bug-'+bug.number+'&projectId='+projectId,'GET',undefined,dev.cookie);
  assert.equal(await assign(second.id),200);
  assert.equal((await req(path,'GET',undefined,dev.cookie)).status,404);
  assert.ok(!(await data<Row[]>('/defects','GET',undefined,dev.cookie)).some(r=>r.id===bug.id));
  assert.equal((await req(path,'GET',undefined,second.cookie)).status,200);assert.deepEqual(await discover(),[]);
  assert.equal(await assign(''),200);
  assert.equal(await assign(dev.id),200);assert.equal((await discover())[0].id,bug.id);
  for(const kind of ['requirements','suites','cases','defects']){
   assert.equal((await req('/'+kind,'POST',{title:'Blocked',projectId},dev.cookie)).status,403);
   assert.deepEqual(await data<Row[]>('/'+kind,'GET',undefined,outside.cookie),[]);
  }
  assert.equal((await req('/executions','POST',run,dev.cookie)).status,403);
  assert.equal((await req(path,'PUT',{title:'Tampered'},dev.cookie)).status,403);
  assert.equal((await req(path,'DELETE',undefined,dev.cookie)).status,403);
  assert.equal((await req(path,'GET',undefined,outside.cookie)).status,404);
  assert.equal((await req('/executions/'+original.id,'GET',undefined,outside.cookie)).status,404);
  const advance=(status:string,cookie=dev.cookie,extra={})=>req(path+'/status','PATCH',{status,...extra},cookie).then(r=>r.status);
  assert.equal(await advance('In Progress',second.cookie),403);
  assert.equal(await advance('In Progress',dev.cookie,{title:'Changed'}),400);
  assert.equal(await advance('Closed'),403);
  assert.equal(await advance('Resolved'),409);
  assert.equal(await advance('In Progress'),200);
  assert.equal(await advance('Resolved'),400);
  const fix={resolution:'Fixed',resolutionNotes:'Fixed receipt rendering'};
  assert.equal(await advance('Resolved',dev.cookie,fix),200);
  const close=(verificationExecutionId:string)=>advance('Closed',bob,{verificationExecutionId});
  assert.equal(await close(original.id),409);
  assert.equal((await req(path,'PUT',{title:'Bug',caseId:null},bob)).status,409);
  assert.equal((await req(path,'PUT',{title:'Bug',status:'Closed'},bob)).status,409);
  const pass=await data<Run>('/executions','POST',{caseId:tc.id,caseUpdatedAt:tc.updatedAt,results:tc.steps.map(step=>({...step,outcome:'Pass'}))},bob,201);
  assert.equal(original.number,1);assert.equal(pass.number,2);assert.equal(evidence.number,1);assert.equal(bug.number,2);
  const revise=async(preconditions:string)=>data<Row>('/cases/'+tc.id,'PUT',{title:tc.title,preconditions},bob);
  await revise('New instructions');
  assert.equal(await close(pass.id),409);
  run.caseUpdatedAt=(await revise('')).updatedAt;
  assert.equal(await close(pass.id),200);
  assert.equal(await advance('Reopened',bob),400);
  assert.equal(await advance('Reopened',bob,{reopeningReason:'Regression on checkout'}),200);
  assert.equal((await data<Row>(path,'GET',undefined,bob)).number,bug.number);
  assert.equal(await advance('In Progress'),200);
  assert.equal(await advance('Open',bob),200);
  assert.equal(await advance('In Progress'),200);
  assert.equal(await advance('Resolved',dev.cookie,fix),200);
  const failedRetest=await data<Run>('/executions','POST',run,bob,201);
  assert.equal(await close(failedRetest.id),409);
  assert.equal(await close(pass.id),409);
  assert.equal(await advance('Reopened',bob,{reopeningReason:'Still failing after fix'}),200);
  assert.equal((await req(proof,'GET',undefined,dev.cookie)).status,200);
  const manual=await data<Row>('/defects','POST',{projectId,title:'Standalone'},bob,201);
  const change=(status:string,extra={},cookie=bob)=>req('/defects/'+manual.id+'/status','PATCH',{status,...extra},cookie).then(r=>r.status);
  assert.equal(await change('In Progress'),200);
  assert.equal(await change('Resolved',fix),200);
  assert.equal(await change('Closed'),403);
  assert.equal(await change('Closed',{verificationNotes:'Confirmed manually on checkout'}),403);
  assert.equal(await change('Closed',{},alice),400);
  assert.equal(await change('Closed',{verificationNotes:'Confirmed manually on checkout'},alice),200);
  { // Decisions remain independent of execution outcomes.
   const originalBug=await create('defects',{title:'Original'});
   const copy=await create('defects',{title:'Duplicate',caseId:tc.id,executionId:original.id,assigneeId:dev.id});
   const route='/defects/'+copy.id;
   const step=(status:string,extra={},cookie=bob)=>req(route+'/status','PATCH',{status,...extra},cookie).then(r=>r.status);
   const reopen=()=>step('Reopened',{reopeningReason:'Additional evidence found'});
   const start=()=>step('In Progress',{},dev.cookie);
   const duplicate={resolution:'Duplicate',resolutionNotes:'Same receipt error',duplicateOfId:originalBug.id};
   assert.equal(await start(),200);
   for(const resolution of ['Fixed','Duplicate','Not a Bug','Cannot Reproduce',"Won't Fix"])
    assert.equal(await step('Resolved',{resolution,resolutionNotes:'  '}),400);
   const foreign=await save('/defects',{projectId:p.id,title:'Outside'});
   for(const duplicateOfId of [undefined,copy.id,foreign.id,crypto.randomUUID()])
    assert.equal(await step('Resolved',{...duplicate,duplicateOfId}),400);
   for(const extra of [{resolution:'Invalid'},{resolution:'Fixed'},{reviewedBy:'spoof'},{resolvedAt:'yesterday'}])
    assert.equal(await step('Resolved',{...duplicate,...extra}),400);
   assert.equal(await step('Resolved',duplicate,dev.cookie),400);
   await data('/defects/'+originalBug.id,'PUT',{title:'Original',assigneeId:dev.id},bob);
   const race=await Promise.all([step('Resolved',duplicate,dev.cookie),step('Resolved',duplicate,dev.cookie)]);
   assert.deepEqual(race.sort(),[200,409]);
   assert.equal((await req(route,'PUT',{title:'Forged',resolution:'Fixed'},bob)).status,400);
   assert.equal(await step('Closed',{},dev.cookie),403);
   assert.equal(await step('Closed'),200);
   const target='/defects/'+originalBug.id;
   assert.equal((await data<Row>(target,'GET',undefined,bob)).status,'Open');
   assert.equal((await req(target,'DELETE',undefined,bob)).status,409);
   await data(target+'/status','PATCH',{status:'In Progress'},bob);
   for(const duplicateOfId of [copy.id,manual.id])
    assert.equal((await req(target+'/status','PATCH',{status:'Resolved',...duplicate,duplicateOfId},bob)).status,409);
   assert.equal(await reopen(),200);
   assert.equal((await req(target,'DELETE',undefined,bob)).status,409);
   for(const resolution of ['Not a Bug','Cannot Reproduce',"Won't Fix"]){
    assert.equal(await start(),200);
    assert.equal(await step('Resolved',{resolution,resolutionNotes:'Checked approved expectations in staging'},dev.cookie),200);
    assert.equal(await step('Closed',{verificationExecutionId:pass.id}),400+(resolution==="Won't Fix"?3:0));
    if(resolution==="Won't Fix")assert.equal(await step('Closed'),403);
    assert.equal(await step('Closed',{},resolution==="Won't Fix"?alice:bob),200);
    assert.equal(await reopen(),200);
   }
   const row=await db.defect.findUniqueOrThrow({where:{id:copy.id}});
   assert.equal(row.resolution,null);assert.equal(row.duplicateOfId,null);
   const history=JSON.parse(row.history!);assert.equal(history[0].duplicateOfId,originalBug.id);
   assert.equal(history[3].reviewedBy,'Alice');assert.equal(history[3].resolution,"Won't Fix");
   assert.equal((await data<Run>('/executions/'+original.id,'GET',undefined,bob)).status,'Fail');
   await db.defect.update({where:{id:copy.id},data:{status:'Resolved'}});
   assert.equal(await step('Closed'),409);
   assert.equal(await reopen(),200);
  }
  const events=await data<{message:string}[]>('/activity','GET',undefined,dev.cookie);
  assert.ok(events.length>0);assert.ok(events.every(e=>!e.message.includes(' of ')&&!e.message.includes('staging')));
  const decisions=(await db.activity.findMany({where:{module:'defects'}})).map(a=>a.message);
  for(const category of ['Fixed','Duplicate','Not a Bug','Cannot Reproduce',"Won't Fix"]){
   assert.ok(decisions.some(s=>s.includes('Resolved as '+category)),category);
   assert.ok(decisions.some(s=>s.includes('Approved '+category)),category);
  }
  assert.ok(decisions.some(s=>s.includes('→ Reopened')));
  assert.equal((await req(team+'/'+dev.id,'DELETE',undefined,alice)).status,200);
  assert.equal((await req(path,'GET',undefined,dev.cookie)).status,404);
  assert.equal(await advance('In Progress'),404);
  assert.equal((await req(proof,'GET',undefined,dev.cookie)).status,404);
  assert.deepEqual(await discover(),[]);
  assert.deepEqual(await data('/activity','GET',undefined,dev.cookie),[]);
  assert.deepEqual(await data('/plans','GET',undefined,dev.cookie),[]);
  assert.deepEqual(await data('/projects','GET',undefined,dev.cookie),[]);
  assert.equal((await data<{assigneeId:string}>(path,'GET',undefined,bob)).assigneeId,'');
  assert.equal((await data<Row[]>('/executions?projectId='+projectId,'GET',undefined,bob)).length,3);
  assert.deepEqual(await data('/executions/'+original.id,'GET',undefined,alice),original);
  assert.equal((await req(team+'/'+qa.id,'DELETE',undefined,alice)).status,200);
  const review=await save('/defects',{projectId:project.id,title:'Independent review'});
  const decision='/defects/'+review.id+'/status';
  await data(decision,'PATCH',{status:'In Progress'},alice);
  const propose=(resolution:string)=>req(decision,'PATCH',{status:'Resolved',resolution,resolutionNotes:'Checked the design'},alice);
  assert.equal((await propose('Not a Bug')).status,409);
  await save(team,{email:'outside@example.test',role:'QA Tester'});
  assert.equal((await propose("Won't Fix")).status,409);
  assert.equal((await propose('Not a Bug')).status,200);
  await data(decision,'PATCH',{status:'Closed'},outside.cookie);
 });
 await t.test('personal activity checks current permissions before reference search, dates and pagination',async()=>{
  const project=await save('/projects',{title:'Activity scope'}),projectId=project.id;
  const team='/projects/'+projectId+'/members',member=await data<Row>('/auth/me','GET',undefined,bob);
  const add=(role:string)=>save(team,{email:'bob@example.test',role});
  const feed=(cookie:string,filters='')=>data<{actor:string;message:string;createdAt:string}[]>('/activity?projectId='+projectId+filters,'GET',undefined,cookie);
  await add('QA Tester');
  const first=await data<Row>('/requirements','POST',{projectId,title:'Sensitive title'},bob,201);
  const path='/requirements/'+first.id;
  await data(path,'PUT',{title:first.title},bob);
  assert.equal((await feed(bob)).length,1);
  const tag=JSON.stringify((await data<Row>(path,'GET',undefined,bob)).updatedAt);
  const update=()=>req(path,'PUT',{title:'Edited',status:'Active'},bob,undefined,tag);
  assert.equal((await update()).status,200);assert.equal((await update()).status,409);
  const rows=await feed(bob,'&module=requirements&q=req-001');
  assert.equal(rows.length,2);assert.ok(rows.every(r=>r.actor==='Bob'&&!r.message.includes('Sensitive')));
  assert.match(rows[0].message,/Draft → Active/);
  assert.equal((await feed(bob,'&from='+rows[1].createdAt)).length,2);
  assert.deepEqual(await feed(bob,'&until='+rows[1].createdAt),[]);
  assert.deepEqual(await feed(alice,'&q=req-001'),[]);
  await data(path,'DELETE',undefined,bob);
  assert.equal((await feed(bob)).length,3);
  await db.activity.createMany({data:Array.from({length:21},()=>({projectId,userId:member.id,message:'Private legacy text'}))});
  const page=await feed(bob);assert.equal(page.length,20);assert.ok(page.every(r=>!r.message.includes('Private')));
  assert.equal((await feed(bob,'&page=2')).length,4);
  await data(team+'/'+member.id,'DELETE',undefined,alice);
  assert.deepEqual(await feed(bob),[]);
  await add('Developer');assert.deepEqual(await data('/search?q=req-1&projectId='+projectId,'GET',undefined,bob),[]);assert.deepEqual(await feed(bob,'&q=req-001'),[]);
  assert.equal((await feed(alice,'&module=team')).length,3);
 });
 await t.test('execution context stays with each authorized attempt and linked defect',async()=>{
  const {id:projectId}=await save('/projects',{title:'Context'});
  const tc=await save('/cases',{title:'Receipt',projectId,steps:[{action:'Open',expected:'Visible'}]});
  const run={caseId:tc.id,caseUpdatedAt:tc.updatedAt,results:tc.steps.map(s=>({...s,outcome:'Fail'}))};
  for(const invalid of [{environment:{}},{buildVersion:['bad']},{environment:'Other'},{buildVersion:'a'.repeat(161)},{browserDevice:'two\nlines'}]){
   assert.equal((await req('/executions','POST',{...run,...invalid},alice)).status,400);
  }
  const attempt=(values:object)=>data<Run&{buildVersion?:string;environment?:string;browserDevice?:string}>('/executions','POST',{...run,...values},alice,201);
  const empty=await attempt({environment:'  ',buildVersion:' ',browserDevice:'   '});
  assert.equal(empty.number,1);assert.ok(!empty.environment&&!empty.buildVersion&&!empty.browserDevice);
  for(const key of ['buildVersion','environment','browserDevice'] as const){
   const row=await attempt({[key]:'  staging-2026.12.18  '});assert.equal(row[key],'staging-2026.12.18');
  }
  const details={buildVersion:'v1.0',environment:'University Lab',browserDevice:'<Chrome>'};
  const first=await attempt({...details,defect:{title:'Example'}});
  const path='/executions/'+first.id;
  assert.equal((await req(path,'GET',undefined,bob)).status,404);
  assert.equal((await req('/executions','POST',{...run,...details},bob)).status,404);
  const next=await attempt({...details,buildVersion:'v1.1',defect:{title:'Manual',environment:'My notes'}});
  const bugs=await data<(Row&{environment:string})[]>('/defects?projectId='+projectId,'GET',undefined,alice);
  assert.equal(bugs.find(b=>b.executionId===first.id)?.environment,'Build: v1.0 · Environment: University Lab · Browser / Device: <Chrome>');
  assert.equal(bugs.find(b=>b.executionId===next.id)?.environment,'My notes');
  await save('/cases/'+tc.id,{title:'Edited',preconditions:'New setup'},'PUT');
  assert.deepEqual(await data(path,'GET',undefined,alice),first);
 });
 await t.test('independent plans freeze scope, evidence and defect state on completion',async()=>{
  const {id:projectId}=await save('/projects',{title:'Plan snapshot'});
  const date=new Date().toISOString().slice(0,10);
  const active={title:'Early',projectId,status:'Active',startDate:date,endDate:date,scope:'Web',objectives:'Check',strategy:'Manual',exitCriteria:'Review'};
  const plan=await save('/plans',active),path='/plans/'+plan.id;
  assert.equal((await req(path,'GET')).status,401);
  assert.equal((await req(path+'/complete','POST',{confirm:true,completion:{}},alice)).status,400);
  const empty=await save('/plans',active);
  const done=await data<{completion:{executions:unknown[]}}>('/plans/'+empty.id+'/complete','POST',{confirm:true},alice);
  assert.deepEqual(done.completion.executions,[]);
  const suite=await save('/suites',{projectId,title:'Suite'});
  await save(path,{...active,suiteIds:[suite.id]},'PUT');
  const base={projectId,suiteId:suite.id,title:'Case',steps:[{action:'Try',expected:'OK'}]};
  const tc=await save('/cases',base);
  const attempt={caseId:tc.id,caseUpdatedAt:tc.updatedAt,results:tc.steps.map(s=>({...s,outcome:'Fail'}))};
  await save('/executions',{...attempt,defect:{title:'Broken'}});
  const pass={...attempt,results:tc.steps.map(s=>({...s,outcome:'Pass'}))};
  await save('/executions',pass);
  const edited=await save('/cases/'+tc.id,{title:'Changed',preconditions:'Sign in'},'PUT');
  const frozen=await data<{completion:{cases:Row[];executions:{status:string;needsRetest:boolean}[];defects:Row[]}}>(path+'/complete','POST',{confirm:true},alice);
  const snap=frozen.completion;
  assert.equal(snap.cases.length,1);assert.equal(snap.executions[0].status,'Pass');assert.ok(snap.executions[0].needsRetest);
  assert.equal(snap.defects[0].status,'Open');
  await save('/executions',{...attempt,caseUpdatedAt:edited.updatedAt});
  await save('/cases',base);
  await save('/cases/'+tc.id,{title:'Removed',suiteId:''},'PUT');
  const bug='/defects/'+snap.defects[0].id+'/status';
  await data(bug,'PATCH',{status:'In Progress'},alice);
  await data(bug,'PATCH',{status:'Resolved',resolution:'Fixed',resolutionNotes:'Fixed issue'},alice);
  assert.deepEqual(await data(path,'GET',undefined,alice),frozen);
 });
 await t.test('optional preconditions survive partial edits and each run uses its own authorized revision',async()=>{
  const {id:projectId}=await save('/projects',{title:'Initial state'});
  const title='Checkout',text='Active account\n<signed out> & ready';
  const tc=await save('/cases',{projectId,title,status:'Ready',steps:[{action:'Open',expected:'Shown'}]});
  const path='/cases/'+tc.id;
  const run=(row:Row)=>({caseId:tc.id,caseUpdatedAt:row.updatedAt,results:tc.steps.map(s=>({...s,outcome:'Pass'}))});
  const execute=(row:Row)=>data<Run&{preconditions?:string}>('/executions','POST',run(row),alice,201);
  const first=await execute(tc);
  assert.equal(first.preconditions,undefined);
  const edit=(preconditions?:string)=>save(path,{title,preconditions},'PUT') as Promise<Row&{preconditions?:string}>;
  assert.equal((await edit('  '+text+'  ')).preconditions,text);
  const kept=await edit();assert.equal(kept.preconditions,text);
  assert.equal((await req(path,'PUT',{title,preconditions:'other'},bob)).status,404);
  assert.equal((await req('/executions','POST',run(tc),alice)).status,409);
  assert.equal((await req('/executions','POST',{...run(kept),presentedPreconditions:''},alice)).status,409);
  await save(path,{title,priority:'High'},'PUT');
  const second=await data<Run&{testerName:string;preconditions:string}>('/executions','POST',{...run(kept),presentedPreconditions:text},alice,201);
  assert.equal(second.testerName,'Alice');assert.equal(second.preconditions,text);
  assert.equal((await execute(await edit('Updated'))).preconditions,'Updated');
  assert.equal((await edit('  \n ')).preconditions,undefined);
  for(const old of [first,second])assert.deepEqual(await data('/executions/'+old.id,'GET',undefined,alice),old);
 });
 await t.test('duplicate creation checks project access, creates independent steps and rolls back invalid links',async()=>{
  const {id:projectId}=await save('/projects',{title:'Copy checks'});
  const steps=[{action:'Enter',expected:'Accepted'},{action:'Submit',expected:'Receipt'}];
  const source=await save('/cases',{projectId,title:'Source',status:'Deprecated',steps});
  const draft={sourceCaseId:source.id,projectId,title:'Copy',steps};
  assert.equal((await req('/cases','POST',draft)).status,401);
  assert.equal((await req('/cases','POST',draft,bob)).status,404);
  for(const invalid of [{status:'Ready'},{steps:source.steps},{suiteId:s.id},{requirementIds:[r.id]},{number:1},{executionId:failed.id}]){
   assert.equal((await req('/cases','POST',{...draft,...invalid},alice)).status,400);
  }
  assert.equal((await req('/cases','POST',{...draft,projectId:p.id},alice)).status,404);
  await data('/projects/'+projectId+'/members','POST',{email:'bob@example.test',role:'QA Tester'},alice,201);
  const copy=await data<Row>('/cases','POST',draft,bob,201);
  assert.equal(copy.number,2);assert.notEqual(copy.id,source.id);assert.equal(copy.status,'Draft');
  assert.deepEqual(copy.steps.map(({action,expected})=>({action,expected})),steps);
  assert.ok(copy.steps.every(step=>!source.steps.some(old=>old.id===step.id)));
  await save('/cases/'+copy.id,{title:'Edited',steps:[copy.steps[1]]},'PUT');
  assert.deepEqual(await data('/cases/'+source.id,'GET',undefined,alice),source);
 });
 await t.test('concurrent project codes, independent scoped sequences, immutable numbers and exact authorized searches',async()=>{
  const projects=await Promise.all(['University Management System','University Marketing System','University Monitoring System'].map(title=>save('/projects',{title})));
  assert.deepEqual(projects.map(row=>row.code).sort(),['UMS','UMS2','UMS3']);
  const projectId=projects.find(p=>p.code==='UMS')!.id;
  assert.equal((await save('/projects/'+projectId,{title:'Renamed'},'PUT')).code,'UMS');
  assert.match((await save('/projects',{title:'!?東京'})).code,/^[A-Z0-9]+$/);
  const create=(id=projectId)=>save('/cases',{title:'Scope test',projectId:id});
  const cases=await Promise.all(Array.from({length:10},()=>create()));
  const ordered=cases.sort((a,b)=>a.number-b.number);
  assert.deepEqual(ordered.map(c=>c.number),[1,2,3,4,5,6,7,8,9,10]);
  const suite=await save('/suites',{projectId,title:'First suite'});
  assert.equal(suite.number,1);
  assert.equal((await save('/cases/'+ordered[0].id,{title:'Moved',suiteId:suite.id},'PUT')).number,1);
  assert.equal((await create(projects.find(p=>p.code==='UMS2')!.id)).number,1);
  assert.equal((await req('/cases','POST',{title:'Spoof',projectId,number:42},alice)).status,400);
  assert.equal((await req('/projects','POST',{title:'Spoof',code:'UMS'},alice)).status,400);
  await data('/cases/'+ordered[9].id,'DELETE',undefined,alice);
  assert.equal((await create()).number,11);
  assert.equal((await req('/cases','POST',{title:'Invalid',projectId,suiteId:s.id},alice)).status,400);
  assert.equal((await create()).number,12);
  const search='/cases?q=%20ums-tc-1%20';
  assert.deepEqual((await data<Row[]>(search,'GET',undefined,alice)).map(r=>r.id),[ordered[0].id]);
  assert.deepEqual(await data(search,'GET',undefined,bob),[]);
  assert.equal((await req('/cases/UMS-TC-001','GET',undefined,bob)).status,404);
  assert.equal((await data<Row[]>('/cases?q=tc-001&projectId='+projectId,'GET',undefined,alice)).length,1);
  await db.recordSequence.update({where:{projectId_kind:{projectId,kind:'TC'}},data:{value:998}});
  assert.equal((await create()).number,999);
  await db.$disconnect();await db.$connect();
  assert.equal((await create()).number,1000);
  assert.equal((await data<Row>('/cases/'+ordered[0].id,'GET',undefined,alice)).number,1);
 });
 await t.test('AI explicit attachments, scope privacy, revoked access and read-only provider processing',async aiTest=>{
  const settings={AI_ENABLED:'true',AI_FREE_ONLY:'true',AI_PRIMARY_PROVIDER:'gemini',AI_FALLBACK_PROVIDER:'',GEMINI_MODEL:'gemini-3.1-flash-lite',GEMINI_API_KEY:'mock',GEMINI_FREE_CONFIRMED:'true',AI_DAILY_USER_LIMIT:'10',AI_DAILY_GLOBAL_LIMIT:'50'};
  const previous=Object.fromEntries(Object.keys(settings).map(key=>[key,process.env[key]]));
  Object.assign(process.env,settings);
  const originalFetch=globalThis.fetch,prompts:string[]=[];
  let revoke:undefined|(()=>Promise<unknown>);
  aiTest.mock.method(globalThis,'fetch',async(input:Parameters<typeof fetch>[0],options?:RequestInit)=>{
   const url=String(input);
   if(url.startsWith(base+'/'))return originalFetch(input,options);
   assert.ok(url.startsWith('https://generativelanguage.googleapis.com/'),'Only the simulated provider may be requested');
   prompts.push(String(options?.body));
   await revoke?.();
   return Response.json({candidates:[{content:{parts:[{text:'Review the supplied evidence.'}]}}]});
  });
  try{
   const project=await save('/projects',{title:'Project metadata stays private'});
   const record=await save('/requirements',{projectId:project.id,title:'Synthetic record',description:'Original evidence'});
   const body={area:'requirements',projectId:project.id,message:'Review the requirement'};
   const post=(value:object,cookie=alice)=>req('/ai/conversation','POST',value,cookie);
   assert.equal((await post({...body,consent:false})).status,400);
   assert.equal((await post({...body,area:'reports'})).status,400);
   assert.equal((await post({...body,id:record.id},bob)).status,404);
   assert.equal(prompts.length,0);
   const counts=async()=>Promise.all([db.requirement.count(),db.testCase.count(),db.defect.count(),db.testExecution.count()]);
   const before=await counts();
   const referral=await post({...body,message:'Design test cases for this requirement'});
   assert.match((await referral.json()).data.answer,/Test Cases Assistant/);
   const math=await post({area:'executions',message:'12 eligible cases, 9 distinct cases executed'});
   assert.match((await math.json()).data.answer,/75%/);
   assert.equal(prompts.length,0,'Direct referrals and exact calculations need no provider');
   assert.equal((await post(body)).status,200);
   assert.doesNotMatch(prompts[0],/Project metadata stays private|Synthetic record|Original evidence/);
   const reply=(await (await post({...body,id:record.id})).json()).data;
   assert.equal(reply.answer,'Review the supplied evidence.');
   assert.deepEqual(Object.keys(reply).sort(),['answer','thread','user']);
   assert.equal(prompts.length,2);assert.match(prompts[1],/Original evidence/);
   assert.ok(!prompts[1].includes(record.id));
   assert.equal((await post({...body,area:'cases',thread:reply.thread})).status,409);
   assert.equal((await post({...body,thread:reply.thread})).status,409);
   assert.equal(prompts.length,2);
   assert.deepEqual(await counts(),before,'Provider processing cannot create records');
   await data('/projects/'+project.id+'/members','POST',{email:'bob@example.test',role:'QA Tester'},alice,201);
   const user=await data<{id:string}>('/auth/me','GET',undefined,bob);
   revoke=()=>db.projectMember.delete({where:{projectId_userId:{projectId:project.id,userId:user.id}}});
   assert.equal((await post(body,bob)).status,404,'Recheck permissions after provider processing');
   assert.equal(prompts.length,3);
   revoke=undefined;
   const projectId=project.id;
   await data('/projects/'+projectId+'/members','POST',{email:'bob@example.test',role:'Developer'},alice,201);
   const mine=await save('/defects',{title:'Assigned example',projectId,assigneeId:user.id});
   const other=await save('/defects',{title:'Private example',projectId});
   const review={...body,area:'defects',id:mine.id};
   assert.equal((await post({...body,id:record.id},bob)).status,403);
   assert.equal((await post({...review,id:other.id},bob)).status,404);
   assert.equal((await post({...review,module:'plans'})).status,404);
   assert.equal(prompts.length,3);
   const assigned=await data<{thread:string}>('/ai/conversation','POST',review,bob,200);
   assert.match(prompts[3],/Assigned example/);
   assert.doesNotMatch(prompts[3],/Private example/);
   const metrics={...body,area:'executions',module:'rtm',source:'metrics'};
   assert.equal((await post(metrics,bob)).status,200);
   assert.match(prompts[4],/assigned only/);
   const totals=JSON.parse(JSON.parse(prompts[4]).contents[0].parts[0].text).evidence;
   assert.equal(totals.outstanding,1);
   assert.equal(totals.requirements,1);
   assert.equal(totals.designPercent,0);
   assert.doesNotMatch(prompts[4],/Assigned example|Private example/);
   const plan=await save('/plans',{title:'Selected plan',projectId});
   const selected={...metrics,module:'plans',source:'plans',id:plan.id};
   assert.equal((await post(selected,bob)).status,403);
   assert.equal((await post(selected)).status,200);
   assert.match(prompts[5],/Selected plan/);
   assert.equal((await post({...review,thread:assigned.thread})).status,409);
  }finally{
   for(const [key,value] of Object.entries(previous))if(value===undefined)delete process.env[key];else process.env[key]=value;
  }
 });
 await t.test('global search ranks authorized references, scopes links and preserves data',async()=>{
  const project=await save('/projects',{title:'Search Dimensions'}),projectId=project.id;
  const other=await save('/projects',{title:'Search Dimensions Two'});
  const find=(q:string,id='',cookie=alice,page=1)=>data<{id:string;ref:string;kind:string}[]>('/search?q='+encodeURIComponent(q)+'&page='+page+(id?'&projectId='+id:''),'GET',undefined,cookie);
  const r=await save('/requirements',{projectId,title:'Login goal',description:'Secondary keyword'});
  const suite=await save('/suites',{projectId,title:'Login suite'});
  const tc=await save('/cases',{projectId,title:'Login',status:'Ready',suiteId:suite.id,requirementIds:[r.id],steps:[{action:'Enter',expected:'Welcome'}]});
  const plan=await save('/plans',{projectId,title:'Login plan',objectives:'Unique objective'});
  const run=await data<Run>('/executions','POST',{caseUpdatedAt:tc.updatedAt,caseId:tc.id,buildVersion:'v1.5',environment:'Sandbox',browserDevice:'Chrome Mobile',results:tc.steps.map(s=>({...s,outcome:'Pass'}))},alice,201);
  const bug=await save('/defects',{projectId,title:'Login problem',caseId:tc.id});
  const next=await save('/cases',{projectId:other.id,title:'Second case'});
  for(const number of [10,100,1001]){
   await db.recordSequence.update({where:{projectId_kind:{projectId,kind:'TC'}},data:{value:number-1}});
   assert.equal((await save('/cases',{projectId,title:'More'})).number,number);
  }
  const count=await db.activity.count();
  for(const [q,id] of [['Search Dimensions',projectId],[project.code,projectId],['Login',tc.id],['req-1',r.id],['secondary keyword',r.id],['ts-001',suite.id],['unique objective',plan.id],['qp-1',plan.id],['EX-1',run.id],['v1.5',run.id],['sandbox',run.id],['chrome mobile',run.id],['BUG-1',bug.id]]){
   assert.equal((await find(q,projectId))[0]?.id,id,q);
  }
  for(const q of [' TC-001 ','tc-1',project.code.toLowerCase()+'-tc-001']){
   const hits=await find(q,projectId);assert.deepEqual(hits.map(x=>x.id),[tc.id,bug.id,run.id]);
  }
  assert.equal((await find('TC-1001',projectId))[0].ref,project.code+'-TC-1001');
  assert.ok((await find('TC-1')).some(x=>x.id===next.id));
  for(const q of ['v15',other.code+'-TC-001','%','<script>','_'])assert.deepEqual(await find(q,projectId),[]);
  assert.deepEqual(await find('login',projectId,bob),[]);
  assert.equal((await req('/search?q=login')).status,401);
  assert.equal((await req('/search?q='+'x'.repeat(161),'GET',undefined,alice)).status,400);
  assert.equal(await db.activity.count(),count);
  for(let i=0;i<26;i++)await save('/requirements',{projectId,title:'Paging '+i});
  const first=await find('paging',projectId),last=await find('paging',projectId,alice,2);
  assert.equal(first.length,25);assert.equal(last.length,1);assert.equal(new Set([...first,...last].map(x=>x.id)).size,26);
 });
 await t.test('CSV imports bind checked groups and links to one authorized atomic confirmation',async()=>{
  const project=await save('/projects',{title:'Import acceptance'}),projectId=project.id;
  const suite=await save('/suites',{projectId,title:'Suite'});
  for(const title of ['First','Second'])await save('/requirements',{projectId,title});
  const header='Case Key,Title,Description,Preconditions,Priority,Suite,Requirements,Step,Action,Expected Result\r\n';
  const csv='\uFEFF'+header+'a,"One, ""quoted""","Multi\nline","Start\nhere",HIGH,'+project.code+'-TS-1,REQ-1;req-001;'+project.code+'-REQ-002,2,Check,Time < 2 s\r\nb,Two,,,,,,,,\r\na,,,,,,,1,Enter,-10 °C\r\n';
  const send=(body:string,cookie=alice,token='',type='text/csv')=>fetch(base+'/case-import/'+projectId+'/'+(token?'confirm':'preview'),{method:'POST',body,headers:{Origin:process.env.FRONTEND_ORIGIN!,Cookie:cookie,'Content-Type':type,...(token?{'If-Match':JSON.stringify(token)}:{})}});
  const inspect=async(body:string,cookie=alice)=>{
   const res=await send(body,cookie);assert.equal(res.status,200);return res.json() as Promise<{token?:string;warnings:string[];errors:string[];totalSteps:number}>;
  };
  const count=()=>db.testCase.count({where:{projectId}});
  const logs=()=>db.activity.count({where:{projectId,module:'cases'}});
  assert.equal((await send(csv,'')).status,401);
  assert.equal((await send(csv,bob)).status,404);
  assert.equal((await send(csv,alice,'','application/octet-stream')).status,400);
  for(const bad of ['',header,header.replace('Title','Status'),header.replace('Title','Step'),header+'a,"unclosed',header+'\0x',header+'c,Title,,,,,,,,\n'.repeat(2001)]){
   assert.equal((await send(bad)).status,400);
  }
  assert.equal((await send('a'.repeat(2097153))).status,413);
  for(const bad of ['c,,,,,,,,,',',Missing,,,,,,,,','c,Title,,,Urgent,,,,,','c,Title,,,,,,2,Act,Result','c,Title,,,,,,1,Act,','c,Title,,,,TS-3,,,,','c,Title,,,,,REQ-3,,,','c,Title,,,,BAD-TS-1,,,,','c,Title,,,,,BAD-REQ-1,,,','a,Conflict,,,,,,3,A,B','a,,,,,,,1,A,B','a,,,,,,,,,']){
   const invalid=await inspect(csv+bad);assert.ok(invalid.errors.length,bad);assert.equal(invalid.token,undefined);
  }
  const preview=await inspect(csv);assert.ok(preview.token);assert.equal(preview.totalSteps,2);
  assert.equal((await send(csv+'c,,,,,,,,,',alice,preview.token)).status,409);
  assert.equal((await send(csv.replace('Two','Three'),alice,preview.token)).status,409);
  const team='/projects/'+projectId+'/members',user=await data<Row>('/auth/me','GET',undefined,bob);
  const add=(role:string)=>save(team,{email:'bob@example.test',role});
  await add('Developer');assert.equal((await send(csv,bob)).status,403);
  await data(team+'/'+user.id,'DELETE',undefined,alice);await add('QA Tester');
  const tester=await inspect(csv,bob);assert.ok(tester.token);
  await data(team+'/'+user.id,'DELETE',undefined,alice);
  assert.equal((await send(csv,bob,tester.token)).status,404);
  assert.equal(await count(),0);assert.equal(await logs(),0);
  await db.$executeRawUnsafe("CREATE TRIGGER reject_second BEFORE INSERT ON TestCase WHEN NEW.title='Two' BEGIN SELECT RAISE(ABORT,'fixture'); END");
  try{assert.ok((await send(csv,alice,preview.token)).status>=400)}finally{await db.$executeRawUnsafe('DROP TRIGGER reject_second')}
  assert.equal(await count(),0);assert.equal(await logs(),0);
  const responses=await Promise.all([send(csv,alice,preview.token),send(csv,alice,preview.token)]);
  assert.deepEqual(responses.map(r=>r.status).sort(),[201,409]);
  const rows=await db.testCase.findMany({where:{projectId},orderBy:{number:'asc'},include:{steps:{orderBy:{position:'asc'}},requirements:true}});
  assert.deepEqual(rows.map(c=>[c.number,c.status,c.priority,c.steps.length]),[[1,'Draft','High',2],[2,'Draft','Medium',0]]);
  assert.equal(rows[0].title,'One, "quoted"');assert.equal(rows[0].description,'Multi\nline');assert.equal(rows[0].preconditions,'Start\nhere');
  assert.equal(rows[0].requirements.length,2);assert.equal(rows[0].suiteId,suite.id);
  assert.deepEqual(rows[0].steps.map(s=>s.expected),['-10 °C','Time < 2 s']);
  assert.equal(await db.testExecution.count({where:{projectId}}),0);assert.equal(await logs(),1);
  assert.equal((await inspect(csv)).warnings.length,2);
  await add('QA Tester');
  const single=header+'c,Three,,,,,,,,';
  assert.equal((await send(single,bob,(await inspect(single,bob)).token)).status,201);
  assert.equal(await count(),3);
  assert.equal((await data<Row[]>('/search?q='+project.code+'-TC-3','GET',undefined,bob)).length,1);
  const copy=await save('/cases',{projectId,title:'Copy',sourceCaseId:rows[0].id,steps:rows[0].steps.map(({action,expected})=>({action,expected}))});
  assert.equal(copy.number,4);assert.notEqual(copy.steps[0].id,rows[0].steps[0].id);
 });
 await t.test('solo owner approval and bounded request replay protection',async()=>{
  const project=await save('/projects',{title:'Review controls'});
  const headers={Origin:process.env.FRONTEND_ORIGIN!,Cookie:alice,'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()};
  const create=()=>fetch(base+'/cases',{method:'POST',headers,body:JSON.stringify({projectId:project.id,title:'Same'})});
  assert.deepEqual((await Promise.all([create(),create()])).map(r=>r.status).sort(),[201,409]);
  headers['Idempotency-Key']=crypto.randomUUID();assert.equal((await create()).status,201);
  const d=await save('/defects',{projectId:project.id,title:'Review'});
  const path='/defects/'+d.id+'/status';
  await data(path,'PATCH',{status:'In Progress'},alice);
  await data(path,'PATCH',{status:'Resolved',resolution:'Not a Bug',resolutionNotes:'Expected result'},alice);
  await data(path,'PATCH',{status:'Closed'},alice);
  await data(path,'PATCH',{status:'Reopened',reopeningReason:'New evidence'},alice);
  await data(path,'PATCH',{status:'In Progress'},alice);
  await data(path,'PATCH',{status:'Resolved',resolution:'Not a Bug',resolutionNotes:'Expected result'},alice);
  await save('/projects/'+project.id+'/members',{email:'bob@example.test',role:'QA Tester'});
  assert.equal((await req(path,'PATCH',{status:'Closed'},alice)).status,403);
  await data(path,'PATCH',{status:'Closed'},bob);
 });
 await t.test('logout invalidates session cookie',async()=>{const res=await req('/auth/logout','POST',undefined,alice);assert.equal(res.status,200);assert.match(res.headers.get('set-cookie')!,/Expires=Thu, 01 Jan 1970/i);assert.equal((await req('/search?q=login','GET',undefined,alice)).status,401);assert.equal((await req('/auth/me','GET',undefined,alice)).status,401)});
 await t.test('expired sessions and login rate limiting',async()=>{
  await db.session.updateMany({data:{expiresAt:new Date(0)}});assert.equal((await req('/auth/me','GET',undefined,bob)).status,401);
  let status=0;for(let i=0;i<25&&status!==429;i++)status=(await req('/auth/login','POST',{email:'bad',password:'short'})).status;assert.equal(status,429);
 });
 }finally{await new Promise<void>((resolve,reject)=>server.close(e=>e?reject(e):resolve()));await db.$disconnect();await rm(dir,{recursive:true,force:true})}
});

