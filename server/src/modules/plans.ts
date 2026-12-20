import type {Prisma} from '@prisma/client';
import {logActivity,allocate,searchNumber,reference} from './references.js';
import {checkVersion,sameDesign} from './validation.js';
import {Router} from 'express';
import {z} from 'zod';
import {db,writeRecord} from '../lib/db.js';
import {HttpError} from '../middleware/errors.js';
import {access,visible} from './team.js';

const text=z.string().trim().max(5000).default('');
const date=z.iso.date().nullable().default(null);
const plan=z.object({
 projectId:z.string().min(1),title:z.string().trim().min(1).max(160),
 objectives:text,scope:text,exclusions:text,strategy:text,entryCriteria:text,exitCriteria:text,risks:text,
 startDate:date,endDate:date,status:z.enum(['Draft','Active']).default('Draft'),
 suiteIds:z.array(z.string().min(1)).default([])
}).strict();
const include={suites:{select:{id:true}}};
function shape<T extends {suites:{id:string}[]}>({suites,...rest}:T){
 return {...rest,suiteIds:suites.map(s=>s.id)};
}
async function logPlan(tx:Prisma.TransactionClient,userId:string,row:{projectId:string;id:string;number:number},action:string){
 const {code}=await tx.project.findUniqueOrThrow({where:{id:row.projectId},select:{code:true}});
 const ref=reference('plans',row.number,code);
 await logActivity(tx,userId,row.projectId,'plans',row.id,ref,ref+' · '+action);
}
function save(userId:string,body:unknown,id?:string,tag?:string){
 const {suiteIds,...data}=plan.parse(body);
 return writeRecord(async tx=>{
  const {projectId,startDate,endDate}=data;
  await access(tx,userId,projectId,'edit');
  const changes:string[]=[];
  if(id){
   const old=await tx.qAPlan.findFirst({where:{id,projectId},include});
   if(!old)throw new HttpError(404,'Plan not found');
   checkVersion(tag,old.revision);
   if(old.status!==data.status)changes.push(old.status+' → '+data.status);
   if(old.startDate!==startDate||old.endDate!==endDate)changes.push('Schedule '+(startDate||'—')+' – '+(endDate||'—'));
   const selected=new Set(suiteIds);
   if(old.suites.length!==selected.size||old.suites.some(s=>!selected.has(s.id)))changes.push('Suites updated');
   if(old.title!==data.title)changes.push('Renamed');
   if((['objectives','scope','strategy','entryCriteria','exitCriteria','risks','exclusions'] as const).some(k=>old[k]!==data[k]))changes.push('Test approach updated');
   if(old.status==='Completed')throw new HttpError(409,'Completed plans are read-only');
  }
  if(startDate&&endDate&&startDate>endDate)throw new HttpError(400,'End date must be on or after start date.');
  if(await tx.testSuite.count({where:{projectId,id:{in:suiteIds}}})!==suiteIds.length)
   throw new HttpError(400,'Select distinct suites from this project.');
  if(data.status==='Active'){
   if(!startDate||!endDate||!data.objectives||!data.scope||!data.strategy||!data.exitCriteria)
    throw new HttpError(400,'Active plans need dates, objectives, scope, strategy and exit criteria.');
  }
  const links=suiteIds.map(id=>({id}));
  const saved=shape(id?await tx.qAPlan.update({where:{id},data:{...data,revision:{increment:1},suites:{set:links}},include})
   :await tx.qAPlan.create({data:{number:await allocate(tx,projectId,"plans"),...data,suites:{connect:links}},include}));
  if(!id||changes.length)await logPlan(tx,userId,saved,id?changes.join(' · '):'Created · '+data.status);
  return saved;
 });
}
function planRead(userId:string){
 return {...include,project:{select:{members:{where:{userId,role:'Developer'},select:{role:true}}}}} as const;
}
function publicPlan<T extends {project:{members:unknown[]};suites:{id:string}[];completion:Prisma.JsonValue}>(row:T){
 const {project,...plan}=row;
 const snapshot=plan.completion;
 if(project.members.length&&snapshot&&typeof snapshot==='object'&&!Array.isArray(snapshot))
  return shape({...plan,completion:{...snapshot,defects:[]}});
 return shape(plan);
}
export const plans=Router();
plans.get('/',async(_req,res)=>{
 const q=z.string().max(160).optional().parse(_req.query.q)?.trim(),ref=searchNumber('plans',q);
 const projectId=z.string().optional().parse(_req.query.projectId);
 const rows=await db.qAPlan.findMany({where:{project:{...visible(res.locals.user.id),code:ref?.code},projectId,number:ref?.number,title:q&&!ref?{contains:q}:undefined},include:planRead(res.locals.user.id),orderBy:{title:'asc'}});
 res.json({data:rows.map(publicPlan)});
});
plans.get('/:id',async(req,res)=>{
 const row=await db.qAPlan.findFirst({where:{id:req.params.id,project:visible(res.locals.user.id)},include:planRead(res.locals.user.id)});
 if(!row)throw new HttpError(404,'Plan not found');
 res.json({data:publicPlan(row)});
});
plans.post('/',async(req,res)=>res.status(201).json({data:await save(res.locals.user.id,req.body)}));
plans.put('/:id',async(req,res)=>res.json({data:await save(res.locals.user.id,req.body,req.params.id,req.get('If-Match'))}));
// Freeze only the inputs to the completion summary. Execution details stay in their original records.
async function snapshot(tx:Prisma.TransactionClient,id:string,projectId:string,start:string,end:string){
 const {code}=await tx.project.findUniqueOrThrow({where:{id:projectId},select:{code:true}});
 const fields={id:true,title:true,number:true} as const;
 const suites=await tx.testSuite.findMany({where:{projectId,plans:{some:{id}}},select:fields,orderBy:{number:'asc'}});
 const instruction={action:true,expected:true} as const;
 const cases=await tx.testCase.findMany({
  where:{projectId,suiteId:{in:suites.map(s=>s.id)}},orderBy:{number:'asc'},
  select:{...fields,suiteId:true,status:true,preconditions:true,steps:{orderBy:{position:'asc'},select:instruction},
   executions:{where:{projectId,createdAt:{gte:new Date(start+'T00:00:00Z'),lte:new Date(end+'T23:59:59.999Z')}},
    orderBy:[{createdAt:'desc'},{id:'desc'}],take:1,
    select:{id:true,number:true,caseTitle:true,status:true,createdAt:true,preconditions:true,results:{orderBy:{position:'asc'},select:instruction}}}}
 });
 const defects=await tx.defect.findMany({where:{projectId,caseId:{in:cases.map(c=>c.id)}},
  select:{...fields,status:true,severity:true,priority:true},orderBy:{number:'asc'}});
 function refs(kind:'suites'|'cases'|'executions'|'defects',number:number){
  return {ref:reference(kind,number,code),shortRef:reference(kind,number)};
 }
 return {
  completedAt:new Date().toISOString(),
  suites:suites.map(({number,...s})=>({...s,...refs('suites',number)})),
  cases:cases.map(c=>({id:c.id,title:c.title,status:c.status,suiteId:c.suiteId,...refs('cases',c.number)})),
  executions:cases.flatMap(c=>{
   const e=c.executions[0];
   return e?[{id:e.id,caseId:c.id,caseTitle:e.caseTitle,status:e.status,createdAt:e.createdAt.toISOString(),
    ...refs('executions',e.number),needsRetest:!sameDesign(c,e)}]:[];
  }),
  defects:defects.map(({number,...d})=>({...d,...refs('defects',number)}))
 };
}
function finish(userId:string,id:string,remove:boolean,tag?:string){
 return writeRecord(async tx=>{
  const existing=await tx.qAPlan.findFirst({where:{id,project:visible(userId)}});
  if(!existing)throw new HttpError(404,'Plan not found');
  await access(tx,userId,existing.projectId,'edit');
  checkVersion(tag,existing.revision);
  if(remove){await logPlan(tx,userId,existing,'Deleted');await tx.qAPlan.delete({where:{id}});return null}
  if(existing.status!=='Active')throw new HttpError(409,'Only active plans can be completed.');
  if(!existing.startDate||!existing.endDate)throw new HttpError(409,'Set the plan dates before completion.');
  await logPlan(tx,userId,existing,'Active → Completed');
  const completion=await snapshot(tx,id,existing.projectId,existing.startDate,existing.endDate);
  return shape(await tx.qAPlan.update({where:{id},data:{status:'Completed',completion,revision:{increment:1}},include}));
 });
}
plans.post('/:id/complete',async(req,res)=>{
 z.object({confirm:z.literal(true)}).strict().parse(req.body);
 res.json({data:await finish(res.locals.user.id,req.params.id,false,req.get('If-Match'))});
});
plans.delete('/:id',async(req,res)=>res.json({data:await finish(res.locals.user.id,req.params.id,true,req.get('If-Match'))}));
