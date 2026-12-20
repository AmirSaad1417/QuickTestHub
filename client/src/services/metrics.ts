import type {Execution,Workspace,RecordItem} from '../types/domain';
export const unresolved=(d:{status:string})=>!['Closed','Resolved'].includes(d.status);
export function latestExecutions(executions:Execution[]) {
 const latest=new Map<string,Execution>();
 for(const execution of executions){
  const previous=latest.get(execution.caseId);
  if(!previous||execution.createdAt>previous.createdAt||execution.createdAt===previous.createdAt&&execution.id>previous.id)latest.set(execution.caseId,execution);
 }
 return latest;
}
export const outcomeLabels={Pass:'Passed',Fail:'Failed',Blocked:'Blocked',Skip:'Skipped'} as const;
export const retest='Retest Required';
const lines=(s?:string)=>(s??'').replace(/\r\n?/g,'\n');
export function resultFor(tc:RecordItem,run?:Execution){
 if(!run||run.projectId!==tc.projectId||run.caseId!==tc.id)return 'Not Run';
 if(!run.results?.length||run.results.length!==tc.steps.length||lines(run.preconditions)!==lines(tc.preconditions))return retest;
 return tc.steps.every((s,i)=>lines(s.action)===lines(run.results[i].action)&&lines(s.expected)===lines(run.results[i].expected))
  ?outcomeLabels[run.status]:retest;
}
export function metrics(w:Workspace,projectId='') {
 const cases=w.records.cases.filter(c=>!projectId||c.projectId===projectId);
 const executions=w.executions.filter(e=>!projectId||e.projectId===projectId);
 const defects=w.records.defects.filter(d=>(!projectId||d.projectId===projectId)&&unresolved(d));
 const executed=latestExecutions(executions);
 const needsRetest=cases.filter(c=>resultFor(c,executed.get(c.id))===retest).length;
 const passed=executions.filter(e=>e.status==='Pass').length;
 return {needsRetest,cases:cases.length,executions:executions.length,passed,failed:executions.filter(e=>e.status==='Fail').length,openDefects:defects.length,passRate:executions.length?Math.round(passed/executions.length*100):0,covered:cases.filter(c=>executed.has(c.id)).length};
}
export const testStatuses=['Uncovered','Failed','Blocked','Retest Required','Not Run','Passed','Incomplete'] as const;
export function traceability(w:Workspace,projectId='',historical=false) {
 const inScope=(r:RecordItem)=>r.status!=='Deprecated'&&(!projectId||r.projectId===projectId);
 const requirements=w.records.requirements.filter(inScope);
 const casesById=new Map(w.records.cases.filter(inScope).map(c=>[c.id,c]));
 const linked=new Map<string,RecordItem[]>();
 const attempts=new Map<string,Execution[]>();
 const bugs=new Map<string,RecordItem[]>();
 for(const c of casesById.values()){
  for(const id of new Set(c.requirementIds)){
   if(!linked.has(id))linked.set(id,[]);
   linked.get(id)!.push(c);
  }
 }
 const runs=w.executions.filter(e=>casesById.get(e.caseId)?.projectId===e.projectId);
 const byCase=latestExecutions(runs);
 const runCase=new Map<string,string>();
 for(const e of runs){
  runCase.set(e.id,e.caseId);
  if(!attempts.has(e.caseId))attempts.set(e.caseId,[]);
  attempts.get(e.caseId)!.push(e);
 }
 for(const d of w.records.defects){
  const id=d.caseId||runCase.get(d.executionId);
  if(!id||casesById.get(id)?.projectId!==d.projectId)continue;
  if(!bugs.has(id))bugs.set(id,[]);
  bugs.get(id)!.push(d);
 }
 const designs=new Map([...casesById.values()].map(c=>[c.id,resultFor(c,byCase.get(c.id))]));
 return requirements.map(requirement=>{
  const cases=(linked.get(requirement.id)??[]).filter(c=>c.projectId===requirement.projectId);
  const latest=cases.map(c=>byCase.get(c.id));
  const history=cases.map(c=>attempts.get(c.id)??[]);
  const results=cases.map((c,i)=>{
   const e=latest[i];
   return historical&&e?outcomeLabels[e.status]:designs.get(c.id)!;
  });
  const recorded=latest.map(e=>!!e?.requirementIds?.includes(requirement.id));
  const count=(name:string)=>results.filter(value=>value===name).length;
  const executed=latest.filter(Boolean).length;
  const ready=cases.filter(c=>c.status==='Ready').length;
  const passed=cases.filter((c,i)=>results[i]==='Passed'&&(historical||c.status==='Ready'&&recorded[i])).length;
  const failed=count('Failed'),blocked=count('Blocked'),retests=count(retest);
  const status=!cases.length?'Uncovered':failed?'Failed':blocked?'Blocked':retests?retest:
   !executed?'Not Run':passed===cases.length?'Passed':'Incomplete';
  const caseDefects=cases.map(c=>bugs.get(c.id)??[]);
  const linkedDefects=[...new Map(caseDefects.flat().map(d=>[d.id,d])).values()];
  return {requirement,cases,latest,history,results,recorded,status,linkedDefects,caseDefects,
   defects:linkedDefects.filter(d=>d.status!=='Closed'),executed,ready,passed,failed,blocked,retests,
   draft:cases.filter(c=>c.status==='Draft').length,skipped:count('Skipped'),notRun:cases.length-executed};
 });
}
export type TraceRow=ReturnType<typeof traceability>[number];
export function coverageSummary(rows:TraceRow[]){
 const total=rows.length;
 const metric=(label:string,value:number)=>({label,value,text:total?Math.round(100*value/total)+'%':'—'});
 return [
  metric('Design coverage',rows.filter(r=>r.cases.length).length),
  metric('Execution coverage',rows.filter(r=>r.executed).length),
  metric('Verification rate',rows.filter(r=>r.status==='Passed').length)
 ];
}
export function reportCsv(w:Workspace,projectId='') {
 const cell=(value:string)=>'"'+(/^\s*[=+@-]/.test(value)||/^[\t\r\n]/.test(value)?"'"+value:value).replaceAll('"','""')+'"';
 const projects=new Map(w.records.projects.map(p=>[p.id,p]));
 const cases=new Map(w.records.cases.map(c=>[c.id,c.ref]));
 const requirements=new Map(w.records.requirements.map(r=>[r.id,r.ref]));
 const defects=new Map<string,string[]>();
 for(const d of w.records.defects){
  if(!d.ref)continue;
  for(const id of [d.executionId,d.verificationExecutionId]){
   if(id)defects.set(id,[...(defects.get(id)??[]),d.ref]);
  }
 }
 const rows=[['QuickTestHub report','Project','Case','Result','Recorded','Project code','Case ID','Execution ID','Requirement IDs','Defect IDs','Preconditions','Build / Version','Environment','Browser / Device'],
 ...w.executions.filter(e=>!projectId||e.projectId===projectId).map(e=>{
  const p=projects.get(e.projectId);
  return ['QuickTestHub',p?.title??'',e.caseTitle,e.status,e.createdAt,p?.code??'',cases.get(e.caseId)??'',e.ref??'',
   e.requirementIds.map(id=>requirements.get(id)).filter(Boolean).join(', '),defects.get(e.id)?.join(', ')??'',e.preconditions??'',e.buildVersion??'',e.environment??'',e.browserDevice??''];
 })];
 return rows.map(row=>row.map(cell).join(',')).join('\r\n');
}


