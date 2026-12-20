import {createContext} from 'react';
export const AssistantTarget=createContext<(node:HTMLSpanElement|null)=>void>(()=>{});
import type {Workspace} from '../types/domain';
export const modules={requirements:'Requirements',cases:'Test Cases',defects:'Defects',executions:'QA Analysis'};
export type Area=keyof typeof modules;
export const pages:Record<string,Area>={requirements:'requirements',cases:'cases',steps:'cases',suites:'cases',defects:'defects',plans:'executions',executions:'executions',dashboard:'executions',rtm:'executions',reports:'executions'};
export type Selection={area:Area;projectId:string;source:string;id:string;module?:string;role?:string};
export function records(w:Workspace,area:Area,projectId:string){
 const p=w.records.projects.find(p=>p.id===projectId);
 if(!p)return [];
 const developer=p.role==='Developer';
 const options:{id:string;source:string;title:string}[]=[];
 function add(source:string,items:{id:string;projectId:string;ref?:string;title?:string;caseTitle?:string}[]){
  for(const r of items)if(r.projectId===projectId)options.push({source,id:r.id,title:[r.ref,r.title??r.caseTitle].filter(Boolean).join(' — ')});
 }
 if(!developer&&area!=='defects')add('requirements',w.records.requirements);
 if(!developer&&area==='cases')add('suites',w.records.suites);
 if(!developer&&(area==='cases'||area==='executions'))add('cases',w.records.cases);
 if(area==='defects')add('defects',w.records.defects.filter(d=>!developer||d.assigneeId===w.profile.id));
 if(area==='defects'||area==='executions')add('executions',w.executions);
 if(area==='executions'){
  if(!developer)add('plans',w.plans??[]);
  options.unshift({source:'metrics',id:'',title:developer?'Project metrics · assigned defects only':'Current project metrics'});
 }
 return options;
}
export function initial(w:Workspace,page:string,project:string,detail:string,manual?:Area):Selection{
 const area=manual??pages[page]??'requirements';
 const record=page==='plans'?w.plans?.find(p=>p.id===detail):page==='executions'?w.executions.find(e=>e.id===detail):
  page==='requirements'||page==='cases'||page==='defects'||page==='suites'?w.records[page].find(r=>r.id===detail):undefined;
 const p=manual?undefined:w.records.projects.find(p=>p.id===(record?.projectId||project))??(w.records.projects.length===1?w.records.projects[0]:undefined);
 const allowed=p?.role!=='Developer'||area==='executions'||area==='defects';
 const projectId=allowed?p?.id??'':'';
 const item=record&&records(w,area,projectId).find(r=>r.id===record.id&&r.source===page);
 return {area,module:pages[page]===area?page:undefined,projectId,role:projectId?p?.role:undefined,source:item?.source??'',id:item?.id??''};
}
