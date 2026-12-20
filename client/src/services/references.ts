import type {RecordItem,Workspace} from '../types/domain';

// Project codes are stable. Compare the stored case numbers within each project.
export function caseOrder(projects:RecordItem[]){
 const codes=new Map(projects.map(p=>[p.id,p.code??p.id]));
 return (a:RecordItem,b:RecordItem)=>
  (codes.get(a.projectId)??a.projectId).localeCompare(codes.get(b.projectId)??b.projectId)||
  (a.number??0)-(b.number??0);
}

const prefixes={requirements:'REQ',suites:'TS',cases:'TC',plans:'QP',executions:'EX',defects:'BUG'};
export type Identified={ref?:string;shortRef?:string};
export function display(row:Identified|undefined,scoped=false){
 return (scoped?row?.shortRef:row?.ref)??'';
}
export function label(row:Identified&{title:string},scoped=false){
 const id=display(row,scoped);
 return id?id+' — '+row.title:row.title;
}
export function referenceQuery(q:string){
 const match=/^(?:([A-Z0-9]+)-)?(REQ|TS|TC|QP|EX|BUG)-0*(\d+)$/.exec(q.trim().toUpperCase());
 return match?(match[1]?match[1]+'-':'')+match[2]+'-'+match[3].padStart(3,'0'):null;
}
export function matches(row:Identified&{title?:string;description?:string;caseTitle?:string},q:string){
 const id=referenceQuery(q);
 if(id)return row.ref===id||row.shortRef===id;
 return [row.ref,row.title,row.description,row.caseTitle].some(value=>value?.toLowerCase().includes(q.trim().toLowerCase()));
}

// Build labels once per workspace response. Keep raw titles for forms and snapshots.
export function identify(w:Workspace){
 const projects=w.records.projects.map(p=>({...p,ref:p.code,shortRef:p.code}));
 const codes=new Map(projects.map(p=>[p.id,p.code]));
 function rows<T extends {number?:number;projectId:string}>(items:T[],kind:keyof typeof prefixes){
  return items.map(r=>{
   const code=codes.get(r.projectId);
   const shortRef=r.number?prefixes[kind]+'-'+String(r.number).padStart(3,'0'):undefined;
   return {...r,shortRef,ref:code&&shortRef?code+'-'+shortRef:undefined};
  });
 }
 const {requirements,suites,cases,defects}=w.records;
 return {...w,records:{projects,requirements:rows(requirements,'requirements'),suites:rows(suites,'suites'),cases:rows(cases,'cases'),defects:rows(defects,'defects')},plans:rows(w.plans??[],'plans'),executions:rows(w.executions,'executions')};
}
