import type {Prisma} from '@prisma/client';
import type {Kind} from './validation.js';

const prefixes={requirements:'REQ',suites:'TS',cases:'TC',plans:'QP',executions:'EX',defects:'BUG'};
type KindWithNumber=keyof typeof prefixes;
export function reference(kind:KindWithNumber,n:number,code?:string){
 return (code?code+'-':'')+prefixes[kind]+'-'+String(n).padStart(3,'0');
}

// Called inside the same SQLite write transaction as the insert.
export async function allocate(tx:Prisma.TransactionClient,projectId:string,type:KindWithNumber){
 const kind=prefixes[type];
 const counter=await tx.recordSequence.upsert({
  where:{projectId_kind:{projectId,kind}},create:{projectId,kind,value:1},
  update:{value:{increment:1}},select:{value:true}
 });
 return counter.value;
}

export async function projectCode(tx:Prisma.TransactionClient,title:string){
 const words=title.match(/[a-zA-Z0-9]+/g)??[];
 const base=words.length>1?words.slice(0,6).map(w=>w[0]).join('').toUpperCase():words[0]?.slice(0,4).toUpperCase()||'PRJ';
 const used=new Set((await tx.project.findMany({where:{code:{startsWith:base}},select:{code:true}})).map(p=>p.code));
 let code=base;
 for(let suffix=2;used.has(code);suffix++)code=base+suffix;
 return code;
}

export function searchNumber(kind:Kind|'executions'|'plans',query?:string){
 const match=/^(?:([A-Z0-9]+)-)?(REQ|TS|TC|EX|BUG|QP)-(\d+)$/.exec(query?.trim().toUpperCase()??'');
 if(!match||kind==='projects')return;
 const n=Number(match[3]);
 return {code:match[1],number:match[2]===prefixes[kind]&&n<=2147483647?n:0};
}

export function logActivity(tx:Prisma.TransactionClient,userId:string,projectId:string|null,module:string,recordId:string,reference:string,message:string){
 return tx.activity.create({data:{userId,projectId,module,recordId,reference,message}});
}
