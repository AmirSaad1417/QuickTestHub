import {latestExecutions,unresolved,resultFor,outcomeLabels,retest} from './metrics';
import type {Plan,Workspace,PlanCompletion} from '../types/domain';

export const day=(date:string)=>Date.parse(date+'T00:00:00Z')/86400000;
export const calendar=(n:number)=>new Date(n*86400000).toISOString().slice(0,10);
export const span=(start:string,end:string)=>day(end)-day(start)+1;
export const overdue=(p:Plan,today:string)=>!!p.startDate&&!!p.endDate&&p.endDate<today&&p.status!=='Completed';

export function progress(p:Plan,w:Workspace){
 const scheduled=!!p.startDate&&!!p.endDate;
 const completed=p.status==='Completed';
 const snapshot=completed?p.completion:null;
 const unavailable=completed&&!snapshot;
 const suiteIds=new Set(p.suiteIds);
 const suites=completed?snapshot?.suites??[]:w.records.suites.filter(s=>s.projectId===p.projectId&&suiteIds.has(s.id));
 const live=completed?[]:w.records.cases.filter(c=>c.projectId===p.projectId&&suiteIds.has(c.suiteId));
 const cases=snapshot?.cases??live;
 const ids=new Set(cases.map(c=>c.id));
 const latest=new Map<string,Omit<PlanCompletion['executions'][number],'needsRetest'>>();
 const results=new Map<string,string>();
 if(snapshot){
  for(const e of snapshot.executions){
   latest.set(e.caseId,e);
   results.set(e.caseId,e.needsRetest?retest:outcomeLabels[e.status]);
  }
 }else if(!completed&&p.startDate&&p.endDate){
  const from=p.startDate,to=p.endDate;
  const runs=latestExecutions(w.executions.filter(e=>e.projectId===p.projectId&&ids.has(e.caseId)&&
   e.createdAt.slice(0,10)>=from&&e.createdAt.slice(0,10)<=to));
  for(const c of live){
   const run=runs.get(c.id);
   if(run)latest.set(c.id,run);
   results.set(c.id,resultFor(c,run));
  }
 }
 const counts={Pass:0,Fail:0,Blocked:0,Skip:0};
 for(const e of latest.values())counts[e.status]++;
 const linked=completed?snapshot?.defects??[]:w.records.defects.filter(d=>d.projectId===p.projectId&&ids.has(d.caseId));
 const defects=linked.filter(unresolved);
 const applicable=[...results.values()];
 return {cases,suites,latest,results,counts,defects,linked,scheduled,unavailable,
  ready:cases.filter(c=>c.status==='Ready').length,
  needsRetest:applicable.filter(x=>x===retest).length,
  verified:applicable.filter(x=>x==='Passed').length,
  coverage:scheduled&&cases.length?Math.round(100*latest.size/cases.length):null,
  passRate:latest.size?Math.round(100*counts.Pass/latest.size):null};
}
