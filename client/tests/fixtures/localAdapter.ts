import { z } from 'zod';
import { blankRecord,createSeed } from './seed';
import type {Kind,RecordItem,Workspace,SaveInput,RunInput,StoragePort} from '../../src/types/domain';

export const STORAGE_KEY='quicktesthub.preview.v1';
const step=z.object({id:z.string(),action:z.string(),expected:z.string()});
const record=z.object({id:z.string(),title:z.string(),description:z.string(),status:z.string(),priority:z.string(),projectId:z.string(),suiteId:z.string(),requirementIds:z.array(z.string()),steps:z.array(step),email:z.string(),role:z.string(),createdAt:z.string(),updatedAt:z.string(),executionId:z.string(),caseId:z.string()});
const activity=z.object({id:z.string(),message:z.string(),createdAt:z.string()});
const schema=z.object({version:z.literal(1),records:z.object({projects:z.array(record),requirements:z.array(record),suites:z.array(record),cases:z.array(record),defects:z.array(record)}),executions:z.array(z.object({id:z.string(),caseId:z.string(),projectId:z.string(),caseTitle:z.string(),requirementIds:z.array(z.string()),status:z.enum(['Pass','Fail','Blocked','Skip']),results:z.array(step.extend({outcome:z.enum(['Pass','Fail','Blocked','Skip']),actual:z.string()})),notes:z.string(),createdAt:z.string()})),activity:z.array(activity),notifications:z.array(activity.extend({read:z.boolean()})),profile:z.object({name:z.string(),email:z.string(),role:z.string()})});
export interface WorkspaceAdapter {
 read():Workspace; save(input:SaveInput):RecordItem; remove(kind:Kind,id:string):void;
 run(input:RunInput):string;
}
export function createLocalAdapter(storage:StoragePort):WorkspaceAdapter {
 let clock=0;
 const id=()=>crypto.randomUUID(), now=()=>new Date(clock=Math.max(Date.now(),clock+1)).toISOString();
 const persist=(w:Workspace)=>{try{storage.setItem(STORAGE_KEY,JSON.stringify(w));}catch{throw new Error('Browser storage is unavailable or full. Your change was not saved.');}};
 const read=():Workspace=>{
  let raw:string|null;try{raw=storage.getItem(STORAGE_KEY);}catch{throw new Error('Browser storage is blocked. Allow local storage to use preview mode.');}
  if(!raw){const initial=createSeed();persist(initial);return initial;}
  try{return schema.parse(JSON.parse(raw));}catch{throw new Error('The saved preview data could not be read. Export your browser data before resetting the sample workspace.');}
 };
 const log=(w:Workspace,message:string)=>{w.activity.unshift({id:id(),message,createdAt:now()});w.activity=w.activity.slice(0,200);};
 const requireProject=(w:Workspace,projectId:string)=>{if(!w.records.projects.some(p=>p.id===projectId))throw new Error('Choose an existing project.');};
 return {
 read,
 save({kind,value}){
  const w=read(),previous=value.id?w.records[kind].find(r=>r.id===value.id):undefined;
  if(value.id&&!previous)throw new Error('This record no longer exists. Refresh and try again.');
  const row:RecordItem={...blankRecord(id(),''),...previous,...value,updatedAt:now()};
  row.title=row.title.trim();if(!row.title)throw new Error('A title is required.');
  if(!previous)row.createdAt=now();
  if(['requirements','suites','cases','defects'].includes(kind))requireProject(w,row.projectId);
  if(kind==='cases'){
   if(row.suiteId&&!w.records.suites.some(s=>s.id===row.suiteId&&s.projectId===row.projectId))throw new Error('The suite must belong to the selected project.');
   if(row.requirementIds.some(r=>!w.records.requirements.some(req=>req.id===r&&req.projectId===row.projectId)))throw new Error('Requirements must belong to the selected project.');
   if(row.steps.some(s=>!s.action.trim()||!s.expected.trim())||new Set(row.steps.map(s=>s.id)).size!==row.steps.length)throw new Error('Each step needs a unique identity, action and expected result.');
   if(row.status==='Ready'&&!row.steps.length)throw new Error('Ready test cases need at least one step.');
   if(previous&&previous.projectId!==row.projectId&&(w.executions.some(e=>e.caseId===row.id)||w.records.defects.some(d=>d.caseId===row.id)))throw new Error('A case with execution or defect history cannot move projects.');
  }
  if(['requirements','suites'].includes(kind)&&previous&&previous.projectId!==row.projectId&&w.records.cases.some(c=>kind==='suites'?c.suiteId===row.id:c.requirementIds.includes(row.id)))throw new Error('Unlink the test cases before moving this record to another project.');
  if(kind==='defects'){
   if(row.caseId&&!w.records.cases.some(c=>c.id===row.caseId&&c.projectId===row.projectId))throw new Error('Choose a test case from this project.');
   if(row.executionId&&!w.executions.some(e=>e.id===row.executionId&&e.caseId===row.caseId&&e.projectId===row.projectId))throw new Error('The execution must match this defect’s test case.');
  }
  w.records[kind]=previous?w.records[kind].map(r=>r.id===row.id?row:r):[row,...w.records[kind]];
  log(w,(previous?'Updated ':'Created ')+kind.slice(0,-1)+': '+row.title);persist(w);return row;
 },
 remove(kind,key){
  const w=read();const item=w.records[kind].find(r=>r.id===key);if(!item)throw new Error('The record no longer exists.');
  if(kind==='projects'&&(['requirements','suites','cases','defects'] as Kind[]).some(k=>w.records[k].some(r=>r.projectId===key)))throw new Error('This project has related records. Remove or move them first.');
  if(kind==='requirements'&&w.records.cases.some(c=>c.requirementIds.includes(key)))throw new Error('Unlink this requirement from its test cases first.');
  if(kind==='suites'&&w.records.cases.some(c=>c.suiteId===key))throw new Error('Move or unlink the suite’s test cases first.');
  if(kind==='cases'&&(w.executions.some(e=>e.caseId===key)||w.records.defects.some(d=>d.caseId===key)))throw new Error('This case has execution or defect history and cannot be deleted.');
  w.records[kind]=w.records[kind].filter(r=>r.id!==key);log(w,'Deleted '+kind.slice(0,-1)+': '+item.title);persist(w);
 },
 run(input){
  const w=read(),tc=w.records.cases.find(c=>c.id===input.caseId);
  if(!tc||!tc.steps.length)throw new Error('Choose a test case with defined steps.');
  if(input.results.length!==tc.steps.length||tc.steps.some(s=>input.results.filter(r=>r.id===s.id).length!==1)||input.results.some(r=>!['Pass','Fail','Blocked','Skip'].includes(r.outcome)))throw new Error('Record one result for every current step.');
  if(tc.steps.some((s,i)=>input.results[i]?.id!==s.id||input.results[i]?.action!==s.action||input.results[i]?.expected!==s.expected))throw new Error('The test steps changed during this run. Close and restart the run to use the current definition.');
  const results=tc.steps.map(s=>({...s,outcome:input.results.find(r=>r.id===s.id)!.outcome,actual:input.results.find(r=>r.id===s.id)!.actual}));
  const status=results.some(r=>r.outcome==='Fail')?'Fail':results.some(r=>r.outcome==='Blocked')?'Blocked':results.some(r=>r.outcome==='Skip')?'Skip':'Pass';
  if(input.defect&&(!input.defect.title.trim()||status!=='Fail'))throw new Error('A defect needs a title and a failed result.');
  const execution={id:id(),caseId:tc.id,projectId:tc.projectId,caseTitle:tc.title,requirementIds:[...tc.requirementIds],status,results,notes:input.notes,createdAt:now()} as Workspace['executions'][number];
  w.executions.unshift(execution);
  if(input.defect){
   w.records.defects.unshift({...blankRecord(id(),input.defect.title.trim(),tc.projectId,'Open'),description:input.defect.description,priority:input.defect.priority,executionId:execution.id,caseId:tc.id,createdAt:now(),updatedAt:now()});

  }
  log(w,'Executed '+tc.title+' — '+status);persist(w);return execution.id;
 },
 };
}
