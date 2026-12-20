import {identify,matches,display} from '../src/services/references';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createLocalAdapter,STORAGE_KEY} from './fixtures/localAdapter';
import {coverageSummary,resultFor,latestExecutions,metrics,traceability,reportCsv} from '../src/services/metrics';
import type {Outcome,RecordItem,StoragePort} from '../src/types/domain';
function fixture(){
 const values=new Map<string,string>(); let fail=false;
 const storage:StoragePort={getItem:k=>values.get(k)??null,setItem:(k,v)=>{if(fail)throw Error('Quota');values.set(k,v)}};
 const a=createLocalAdapter(storage);
 const p=a.save({kind:'projects',value:{title:'Release',status:'Active'}});
 const r=a.save({kind:'requirements',value:{title:'Checkout',projectId:p.id}});
 const s=a.save({kind:'suites',value:{title:'Smoke',projectId:p.id}});
 const c=a.save({kind:'cases',value:{title:'Purchase',projectId:p.id,suiteId:s.id,requirementIds:[r.id],status:'Ready',steps:[{id:'one',action:'Pay',expected:'Receipt'}]}});
 const run=(outcome:Outcome,tc:RecordItem=c)=>a.run({caseId:tc.id,results:tc.steps.map(step=>({...step,outcome,actual:'Observed '+outcome})),notes:'Evidence',...(outcome==='Fail'?{defect:{title:'Missing receipt',description:'Payment fails',priority:'High'}}:{})});
 return {a,p,r,s,c,run,storage,values,setFail:()=>{fail=true}};
}
test('full workflow: create, fail with linked defect, retest, RTM, metrics and refresh',()=>{
 const {a,p,r,c,run,storage}=fixture();
 const first=run('Fail'); let w=a.read();
 assert.equal(w.records.defects[0].executionId,first);assert.equal(w.records.defects[0].caseId,c.id);
 assert.equal(traceability(w,p.id).find(x=>x.requirement.id===r.id)?.status,'Failed');
 assert.equal(metrics(w,p.id).openDefects,1);
 const original=w.executions[0];
 const edited=a.save({kind:'cases',value:{...c,title:'Purchase revised',steps:[{...c.steps[0],action:'Pay again'}]}});
 run('Pass',edited);w=createLocalAdapter(storage).read();
 assert.deepEqual(w.executions.find(e=>e.id===first),original);
 assert.equal(traceability(w,p.id)[0].status,'Passed');
 assert.deepEqual(metrics(w,p.id),{needsRetest:0,cases:1,executions:2,passed:1,failed:1,openDefects:1,passRate:50,covered:1});
 a.save({kind:'defects',value:{...w.records.defects[0],status:'Closed'}});
 assert.equal(metrics(a.read(),p.id).openDefects,0);assert.equal(traceability(a.read(),p.id)[0].defects.length,0);
 assert.equal(a.read().executions.length,2);
});
test('CRUD validates required values and protects relationships and history',()=>{
 const {a,p,r,s,c,run}=fixture();
 assert.throws(()=>a.save({kind:'projects',value:{title:'  '}}),/title/);
 assert.throws(()=>a.save({kind:'cases',value:{...c,projectId:'p-mobile'}}),/suite/);
 assert.throws(()=>a.save({kind:'cases',value:{...c,suiteId:'',projectId:'p-mobile'}}),/Requirements/);
 for(const [kind,id] of [['projects',p.id],['requirements',r.id],['suites',s.id]] as const)assert.throws(()=>a.remove(kind,id));
 assert.throws(()=>a.save({kind:'requirements',value:{...r,projectId:'p-mobile'}}),/Unlink/);
 run('Pass');assert.throws(()=>a.remove('cases',c.id),/history/);
 const disposable=a.save({kind:'projects',value:{title:'Disposable'}});
 a.save({kind:'projects',value:{...disposable,title:'Renamed'}});assert.equal(a.read().records.projects[0].title,'Renamed');
 a.remove('projects',disposable.id);assert.ok(!a.read().records.projects.some(x=>x.id===disposable.id));
});
test('a case linked to a manual defect cannot move to a different project',()=>{
 const {a,c}=fixture();a.save({kind:'defects',value:{title:'Manual defect',projectId:c.projectId,caseId:c.id}});
 assert.throws(()=>a.save({kind:'cases',value:{...c,projectId:'p-mobile',suiteId:'',requirementIds:[]}}),/history/);
});
test('stale execution definitions are rejected without rewriting observed evidence',()=>{
 const {a,c,run}=fixture();a.save({kind:'cases',value:{...c,steps:[{...c.steps[0],expected:'Changed expectation'}]}});
 assert.throws(()=>run('Pass'),/changed/);assert.equal(a.read().executions.length,0);
});
test('incomplete results and invalid defect submissions leave storage unchanged',()=>{
 const {a,c,values}=fixture();const before=values.get(STORAGE_KEY);
 assert.throws(()=>a.run({caseId:c.id,results:[],notes:''}),/every/);
 assert.throws(()=>a.run({caseId:c.id,results:c.steps.map(s=>({...s,outcome:'Pass',actual:''})),notes:'',defect:{title:'Bug',description:'',priority:'High'}}),/failed/);
 assert.equal(values.get(STORAGE_KEY),before);
});
test('storage failure is atomic across execution, defect and activity',()=>{
 const {a,run,values,setFail}=fixture();const before=values.get(STORAGE_KEY);setFail();
 assert.throws(()=>run('Fail'),/not saved/);assert.equal(values.get(STORAGE_KEY),before);assert.equal(a.read().executions.length,0);
});
test('corrupt saved data is not silently overwritten',()=>{
 const {a,values}=fixture();values.set(STORAGE_KEY,'invalid');assert.throws(()=>a.read(),/could not be read/);assert.equal(values.get(STORAGE_KEY),'invalid');
});
test('coverage distinguishes missing runs, blocked, skip and absent cases',()=>{
 const {a,p,c,run}=fixture();assert.equal(traceability(a.read(),p.id)[0].status,'Not Run');
 run('Blocked');assert.equal(traceability(a.read(),p.id)[0].status,'Blocked');
 run('Skip');assert.equal(traceability(a.read(),p.id)[0].status,'Incomplete');
 a.save({kind:'cases',value:{...c,requirementIds:[]}});assert.equal(traceability(a.read(),p.id)[0].status,'Uncovered');
});

test('CSV uses saved attempts, project scope, quote escaping and formula protection',()=>{
 const {a,p,c,run}=fixture();run('Fail');
 const edited=a.save({kind:'cases',value:{...c,title:'  =SUM(1,2) "quoted"'}});run('Pass',edited);
 const csv=reportCsv(a.read(),p.id);
 assert.equal(csv.split('\r\n').length,3);assert.ok(csv.includes('"Fail"'));assert.ok(csv.includes('"Pass"'));
 assert.ok(csv.includes('"\'=SUM(1,2) ""quoted"""'));assert.equal(reportCsv(a.read(),'p-mobile').split('\r\n').length,1);
});


test('shared and owned projects use independent coverage, metrics and export scope',()=>{
 const {a,p,run}=fixture();run('Fail');run('Pass');
 const w=a.read();
 const other=w.records.projects.find(r=>r.id!==p.id)!;
 other.role='Developer';p.role='Owner';
 const tc={...w.records.cases[0],id:'other-case',title:'Other case',projectId:other.id,requirementIds:['other-req']};
 w.records.requirements.push({...w.records.requirements[0],id:'other-req',projectId:other.id});
 w.records.cases.push(tc);
 w.executions.push({...w.executions[0],id:'other-run',status:'Blocked',projectId:other.id,caseId:tc.id,caseTitle:tc.title});
 assert.equal(metrics(w,p.id).passRate,50);
 assert.equal(metrics(w,other.id).executions,1);
 assert.equal(traceability(w,other.id)[0].status,'Blocked');
 assert.equal(traceability(w,p.id).length,1);
 assert.match(reportCsv(w,other.id),/Other case/);
 assert.doesNotMatch(reportCsv(w,p.id),/Other case/);
});

import {progress,span,day,overdue} from '../src/services/planning';
import type {Plan} from '../src/types/domain';
test('plan dates include both UTC boundaries, latest per case, no invented progress',()=>{
 const {a,p,s,run}=fixture();run('Fail');run('Pass');
 const w=a.read();
 const plan:Plan={id:'plan',title:'Release',projectId:p.id,suiteIds:[s.id,s.id],status:'Active',objectives:'',scope:'',strategy:'',entryCriteria:'',exitCriteria:'',risks:'',exclusions:'',startDate:'2026-01-31',endDate:'2026-02-01'};
 const [pass,fail]=w.executions;
 w.executions=[{...fail,createdAt:'2026-02-02T00:00:00.000Z'},{...pass,createdAt:'2026-02-01T23:59:59.999Z'},{...fail,createdAt:'2026-01-31T00:00:00.000Z'}];
 assert.equal(progress(plan,w).counts.Pass,1);
 assert.equal(progress({...plan,endDate:plan.startDate},w).passRate,0);
 assert.equal(progress({...plan,endDate:null},w).coverage,null);
 assert.equal(progress({...plan,suiteIds:[]},w).coverage,null);
 assert.equal(progress({...plan,startDate:'2026-02-03',endDate:'2026-02-04'},w).coverage,0);
 w.records.cases.push({...w.records.cases[0],id:'untested'});
 assert.equal(progress(plan,w).coverage,50);assert.equal(progress(plan,w).passRate,100);
 assert.equal(span('2026-01-31','2026-01-31'),1);assert.equal(span('2026-01-31','2026-02-01'),2);
 assert.equal(day('2026-02-01')-day('2026-01-31'),1);
 assert.ok(overdue(plan,'2026-02-02'));assert.ok(!overdue({...plan,status:'Completed'},'2026-02-02'));
});

test('traceability uses latest case evidence even with unsorted attempts and multiple links',()=>{
 const {a,p,r,run}=fixture();run('Fail');run('Pass');
 const w=a.read();
 const [pass,fail]=w.executions;
 w.executions=[{...fail,createdAt:'2026-01-01T00:00:00Z'},{...pass,createdAt:'2026-01-02T00:00:00Z'}];
 w.records.requirements.push({...r,id:'second'});
 w.records.cases.find(c=>c.projectId===p.id)!.requirementIds.push('second');
 assert.deepEqual(traceability(w,p.id).map(row=>row.status),['Passed','Incomplete']);
 assert.equal(traceability(w,p.id)[1].recorded[0],false);
 assert.equal(metrics(w,p.id).covered,1);
});

test('equal-time attempts use the same deterministic order as defect verification',()=>{
 const {a,p,s,run}=fixture();run('Pass');run('Fail');
 const w=a.read(),timestamp='2026-12-16T00:00:00.000Z';
 const runs=w.executions.map(e=>({...e,id:e.status==='Pass'?'a':'z',createdAt:timestamp}));
 const plan:Plan={id:'plan',title:'Release',projectId:p.id,suiteIds:[s.id],status:'Active',objectives:'',scope:'',strategy:'',entryCriteria:'',exitCriteria:'',risks:'',exclusions:'',startDate:'2026-12-16',endDate:'2026-12-16'};
 for(const executions of [runs,[...runs].reverse()]){
  w.executions=executions;
  assert.equal(latestExecutions(executions).get(runs[0].caseId)?.id,'z');
  assert.equal(traceability(w,p.id)[0].status,'Failed');
  assert.equal(progress(plan,w).counts.Fail,1);
 }
});
test('empty, legacy and frozen plans separate recorded results from applicable passes',()=>{
 const {a,p,s,c}=fixture(),w=a.read();
 const plan={status:'Active',startDate:'2026-12-01',endDate:'2026-12-01',suiteIds:[],projectId:p.id} as unknown as Plan;
 assert.equal(progress(plan,w).coverage,null);
 assert.equal(progress(plan,w).passRate,null);
 plan.suiteIds=[s.id];assert.equal(progress(plan,w).coverage,0);
 plan.status='Completed';assert.ok(progress(plan,w).unavailable);
 assert.equal(progress(plan,w).cases.length,0);
 const cases=['Pass','Fail','Skip','Blocked','Pass'].map((_,i)=>({...c,id:String(i)}));
 plan.completion={completedAt:'2026-12-01T12:00:00Z',cases,suites:[s],defects:[],
  executions:(['Pass','Fail','Skip','Blocked','Pass'] as const).map((status,i)=>({caseId:String(i),id:String(i),status,caseTitle:'Frozen',createdAt:'2026-12-01T10:00:00Z',needsRetest:i===0}))};
 const m=progress(plan,w);
 assert.equal(m.cases.length,5);assert.equal(m.coverage,100);assert.equal(m.passRate,40);
 assert.deepEqual(m.counts,{Pass:2,Fail:1,Skip:1,Blocked:1});
 assert.equal(m.verified,1);assert.equal(m.needsRetest,1);
 assert.equal(span(plan.startDate!,plan.endDate!),1);
});
test('current results compare ordered instructions and preserve literal constraints',()=>{
 const {a,run}=fixture();run('Pass');
 const w=a.read(),tc=w.records.cases[0],e=w.executions[0];
 assert.equal(resultFor(tc),'Not Run');
 for(const [status,label] of [['Pass','Passed'],['Fail','Failed'],['Skip','Skipped'],['Blocked','Blocked']] as const)
  assert.equal(resultFor(tc,{...e,status}),label);
 assert.equal(resultFor(tc,{...e,projectId:'foreign'}),'Not Run');
 Object.assign(tc,{priority:'Low',description:'note',suiteId:'new',title:'Edited',status:'Deprecated',requirementIds:[]});
 tc.steps=tc.steps.map(s=>({...s,id:'new-id'}));
 assert.equal(resultFor(tc,e),'Passed');
 const step={...tc.steps[0],action:'Open',expected:'x < 1.5 s; y == 2'};
 const design={...tc,steps:[step,...tc.steps],preconditions:'A\nB'};
 const snapshot={...e,preconditions:'A\r\nB',results:[{...e.results[0],...step},...e.results]};
 assert.equal(resultFor(design,snapshot),'Passed');
 for(const expected of ['x < 15 s; y == 2','x <= 1.5 s; y == 2','x < 1.5 s; y != 2','x < 1.5 ms; y == 2','x < 1.5 s y == 2']){
  assert.equal(resultFor({...design,steps:[{...step,expected},...tc.steps]},snapshot),'Retest Required');
 }
 for(const change of [{steps:tc.steps},{steps:[...design.steps,step]},{steps:[...design.steps].reverse()},{steps:[{...step,action:'Close'},...tc.steps]},{preconditions:''},{preconditions:'AB'}])
  assert.equal(resultFor({...design,...change},snapshot),'Retest Required');
 assert.equal(resultFor(tc,{...e,results:[]}),'Retest Required');
});
test('current RTM and plan distinguish changed instructions from recorded passes',()=>{
 const {a,run}=fixture();run('Pass');
 const w=a.read(),tc=w.records.cases[0],e=w.executions[0];
 tc.preconditions='New setup';
 assert.equal(traceability(w)[0].status,'Retest Required');
 assert.equal(traceability(w,'',true)[0].status,'Passed');
 assert.equal(metrics(w).needsRetest,1);assert.equal(metrics(w).passRate,100);
 const date=e.createdAt.slice(0,10);
 const plan=progress({suiteIds:[tc.suiteId],projectId:tc.projectId,startDate:date,endDate:date} as Plan,w);
 assert.equal(plan.results.get(tc.id),'Retest Required');assert.equal(plan.counts.Pass,1);
});
test('execution CSV appends optional context safely without affecting revision or results',()=>{
 const {a,run}=fixture();run('Pass');
 const w=a.read(),e=w.executions[0];
 assert.ok(reportCsv(w).endsWith(',"","",""'));
 Object.assign(e,{buildVersion:'=1+2',environment:'Demo, "A"',browserDevice:'Chrome / Windows'});
 assert.ok(reportCsv(w).endsWith(',"\'=1+2","Demo, ""A""","Chrome / Windows"'));
 assert.equal(resultFor(w.records.cases[0],e),'Passed');
});
test('execution CSV escapes multiline preconditions without substituting current case text',()=>{
 const {a,run}=fixture();run('Pass');
 const w=a.read();w.records.cases[0].preconditions='Later edit';
 assert.ok(!reportCsv(w).includes('Later edit'));
 w.executions[0].preconditions='=1+1\n"Signed out"';
 assert.ok(reportCsv(w).includes('\'=1+1\n""Signed out""'));
});
test('short and qualified searches preserve exact numbers, scopes and CSV links',()=>{
 const {a,run}=fixture();run('Fail');
 const data=a.read();data.records.projects[0].code='UMS';
 for(const records of [data.records.requirements,data.records.cases,data.records.defects,data.executions])records[0].number=1;
 const w=identify(data),tc=w.records.cases[0];
 assert.equal(display(tc,true),'TC-001');
 for(const q of ['TC-1',' tc-001 ','ums-tc-001','Purchase'])assert.ok(matches(tc,q));
 for(const q of ['TC-010','TC-100','HMS-TC-001'])assert.ok(!matches(tc,q));
 assert.equal(matches({...tc,ref:'UMS-TC-010',shortRef:'TC-010'},'TC-1'),false);
 const csv=reportCsv(w);
 for(const id of ['UMS-TC-001','UMS-REQ-001','UMS-EX-001','UMS-BUG-001'])assert.ok(csv.includes(id));
});

test('ten requirements have independent 80/60/20 coverage and unique current links',()=>{
 const {a,p,c,r,run}=fixture();run('Pass');
 const w=a.read(),pass=w.executions[0];
 const reqs=Array.from({length:10},(_,i)=>({...r,id:'R'+(i+1)}));
 w.records.requirements=[...reqs,{...r,id:'old',status:'Deprecated'}];
 const cases=reqs.map((req,i)=>({...c,id:'C'+i,requirementIds:[req.id,req.id],status:i===7?'Draft':i===9?'Deprecated':'Ready'}));
 cases[4].preconditions='Revised';
 w.records.cases=[...cases.filter((_,i)=>i!==8),{...cases[5],id:'extra'}];
 w.executions=cases.slice(0,6).map((tc,i)=>({...pass,id:'E'+i,caseId:tc.id,requirementIds:tc.requirementIds,status:i===2?'Fail':i===3?'Blocked':'Pass'}));
 w.executions.push({...w.executions[0],id:'early',createdAt:'2000-01-01T00:00:00Z',status:'Fail'});
 const defect={...c,caseId:'C0',executionId:'early',status:'Resolved'};
 w.records.defects=[defect,defect,{...defect,id:'closed',status:'Closed'},{...defect,id:'other',projectId:'foreign'},{...defect,id:'manual',caseId:'',executionId:''}];
 const rows=traceability(w,p.id);
 assert.deepEqual(rows.map(row=>row.status),['Passed','Passed','Failed','Blocked','Retest Required','Incomplete','Not Run','Not Run','Uncovered','Uncovered']);
 assert.deepEqual(coverageSummary(rows).map(m=>[m.value,m.text]),[[8,'80%'],[6,'60%'],[2,'20%']]);
 assert.equal(rows[0].cases.length,1);assert.equal(rows[0].defects.length,1);assert.equal(rows[0].linkedDefects.length,2);
 assert.equal(rows[0].history[0].length,2);assert.equal(rows[7].draft,1);
 assert.deepEqual(coverageSummary([]).map(m=>m.text),['—','—','—']);
 assert.deepEqual(coverageSummary(rows.slice(-2)).map(m=>m.text),['0%','0%','0%']);
 assert.equal(coverageSummary(rows.slice(0,3))[2].text,'67%');
});
test('mixed results preserve secondary states and prevent Draft verification',()=>{
 const {a,c,p,run}=fixture();run('Pass');
 const w=a.read(),e=w.executions[0];
 for(const [status,expected] of [['Fail','Failed'],['Blocked','Blocked'],['Skip','Incomplete']] as const){
  w.records.cases=[c,{...c,id:'two'}];
  w.executions=[e,{...e,id:'second',caseId:'two',status}];
  assert.equal(traceability(w,p.id)[0].status,expected);
  w.records.cases.push({...c,id:'stale',preconditions:'Different'});
  w.executions.push({...e,id:'third',caseId:'stale'});
  const row=traceability(w,p.id)[0];
  assert.equal(row.status,status==='Skip'?'Retest Required':expected);assert.equal(row.retests,1);
  assert.equal(row.passed,1);
 }
 w.records.cases=[{...c,status:'Draft'}];assert.equal(traceability(w,p.id)[0].status,'Incomplete');
 w.records.cases=[{...c,projectId:'foreign'}];assert.equal(traceability(w,p.id)[0].status,'Uncovered');
});
