import {coverageSummary,latestExecutions,resultFor,traceability} from './metrics';
import {resolutions,type Workspace,type RecordItem} from '../types/domain';

export const outcomes=['Passed','Failed','Blocked','Skipped','Not Run','Retest Required'] as const;
export const colors=['#15803d','#c83434','#ba6007','#64748b','#cbd5df','#7651b6'];
export const severity=['Critical','High','Medium','Low','Unknown'];
export const resolutionNames=[...resolutions,'Not recorded'];

export function visibleQuality(w:Workspace,project=''){
 const restricted=new Set(w.records.projects.filter(p=>(!project||p.id===project)&&p.role==='Developer').map(p=>p.id));
 const defects=w.records.defects.filter(d=>(!project||d.projectId===project)&&(!restricted.has(d.projectId)||!!w.profile.id&&d.assigneeId===w.profile.id));
 return {restricted:restricted.size>0,workspace:{...w,records:{...w.records,defects}}};
}
export function decisions(w:Workspace,project=''){
 const {workspace,restricted}=visibleQuality(w,project);
 const defects=workspace.records.defects;
 const closed=defects.filter(d=>d.status==='Closed'),open=defects.filter(d=>d.status!=='Closed');
 const runs=new Map(w.executions.map(e=>[e.id,e]));
 const fixes=closed.filter(d=>{
  if(d.resolution!=='Fixed'||!d.verifiedAt)return false;
  if(!d.caseId)return !!d.verificationNotes?.trim();
  const run=runs.get(d.verificationExecutionId??'');
  return run?.caseId===d.caseId&&run.projectId===d.projectId&&run.status==='Pass'&&!!d.resolvedAt&&run.createdAt>d.resolvedAt&&run.createdAt<=d.verifiedAt;
 });
 return {restricted,closed,open,verified:fixes.length,awaiting:open.filter(d=>d.status==='Resolved').length,
  reopened:open.filter(d=>d.status==='Reopened').length,
  severity:severity.map(s=>open.filter(d=>(d.severity||'Unknown')===s).length),
  resolutions:resolutionNames.map(s=>closed.filter(d=>(d.resolution||'Not recorded')===s).length)};
}
export function distribution(cases:RecordItem[],latest:ReturnType<typeof latestExecutions>){
 const counts=outcomes.map(()=>0);
 for(const c of cases)counts[outcomes.indexOf(resultFor(c,latest.get(c.id)))]++;
 return counts;
}
export function suites(w:Workspace){
 const latest=latestExecutions(w.executions),groups=new Map<string,RecordItem[]>();
 for(const c of w.records.cases)if(c.suiteId&&c.status!=='Deprecated'){
  if(!groups.has(c.suiteId))groups.set(c.suiteId,[]);
  groups.get(c.suiteId)!.push(c);
 }
 return new Map([...groups].map(([id,cases])=>[id,distribution(cases,latest)]));
}
export function quality(w:Workspace,project=''){
 const cases=w.records.cases.filter(c=>c.status!=='Deprecated'&&(!project||c.projectId===project));
 const ids=new Map(cases.map(c=>[c.id,c.projectId]));
 const runs=w.executions.filter(e=>ids.get(e.caseId)===e.projectId);
 const first=new Map<string,string>();
 for(const e of runs){
  const date=e.createdAt.slice(0,10);
  if(!first.has(e.caseId)||date<first.get(e.caseId)!)first.set(e.caseId,date);
 }
 const days=new Map<string,number>();
 for(const day of first.values())days.set(day,(days.get(day)??0)+1);
 let total=0;
 const points=[...days.keys()].sort().map(date=>({date,time:Date.parse(date),count:total+=days.get(date)!}));
 const trend=points.filter((_,i)=>i===points.length-1||i%Math.ceil(points.length/90)===0);
 const counts=distribution(cases,latestExecutions(runs));
 const rows=traceability({...w,records:{...w.records,defects:[]}},project);
 const coverage=coverageSummary(rows),bugs=decisions(w,project);
 const url=(page:string,filters:Record<string,string>={})=>'/app/'+page+'?'+new URLSearchParams({project,...filters});
 const result=(value:string)=>url('cases',{status:'Current',result:value});
 const outstanding=(value='')=>url('defects',{status:'Outstanding',severity:value,quality:'1'});
 const concerns=[
  {label:'Critical defects',n:bugs.severity[0],to:outstanding('Critical')},
  {label:'Failed cases',n:counts[1],to:result('Failed')},
  {label:'Blocked cases',n:counts[2],to:result('Blocked')},
  {label:'Retest required',n:counts[5],to:result('Retest Required')},
  {label:'Uncovered requirements',n:rows.length-coverage[0].value,to:url('rtm',{status:'Uncovered'})},
  {label:'Awaiting review',n:bugs.awaiting,to:url('defects',{status:'Resolved',quality:'1'})},
  {label:'Not run',n:counts[4],to:result('Not Run')}
 ].filter(c=>c.n);
 return {trend,counts,coverage,bugs,concerns,url,result,outstanding,total:cases.length,executed:first.size,requirements:rows.length};
}
