import {forgetProject} from './conversation.js';
import {reference,logActivity} from './references.js';
import {checkVersion,sameDesign} from './validation.js';
import type {Prisma,Defect} from '@prisma/client';
import {z} from 'zod';
import {db,writeRecord} from '../lib/db.js';
import {HttpError} from '../middleware/errors.js';

export const visible = (userId:string) => ({OR:[{ownerId:userId},{members:{some:{userId}}}]});
export function readableDefect(userId:string):Prisma.DefectWhereInput{
 return {OR:[{project:{ownerId:userId}},{project:{members:{some:{userId,role:'QA Tester'}}}},
  {assigneeId:userId,project:{members:{some:{userId,role:'Developer'}}}}]};
}
const person={select:{id:true,name:true,email:true}};
export const teamInclude={owner:person,members:{include:{user:person}}};
type Project=Prisma.ProjectGetPayload<{include:typeof teamInclude}>;
export function teamInfo(project:Project,userId:string){
 const members=[{...project.owner,role:'Owner'},...project.members.map(m=>({...m.user,role:m.role}))];
 const role=members.find(m=>m.id===userId)?.role;
 if(!role)throw new HttpError(404,'Project not found');
 return {role,members};
}
export async function access(tx:Prisma.TransactionClient,userId:string,id:string,action:'read'|'edit'|'owner'='read'){
 const project=await tx.project.findFirst({where:{id,...visible(userId)},select:{ownerId:true,members:{where:{userId},select:{role:true}}}});
 if(!project)throw new HttpError(404,'Project not found');
 const role=project.ownerId===userId?'Owner':project.members[0]?.role;
 if(role!=='Owner' && !(role==='QA Tester' && action!=='owner') && !(role==='Developer' && action==='read'))
   throw new HttpError(403,'Your project role does not allow this action');
 return role;
}
async function memberEvent(tx:Prisma.TransactionClient,actor:string,projectId:string,message:string){
 const {code}=await tx.project.findUniqueOrThrow({where:{id:projectId},select:{code:true}});
 await logActivity(tx,actor,projectId,'team',projectId,code,message+' · '+code);
}
const invite=z.object({email:z.string().trim().toLowerCase().pipe(z.email().max(254)),role:z.enum(['QA Tester','Developer'])}).strict();
export function addMember(actor:string,projectId:string,body:unknown){
 return db.$transaction(async tx=>{
  await access(tx,actor,projectId,'owner');
  const {email,role}=invite.parse(body);
  const user=await tx.user.findUnique({where:{email},select:{id:true,name:true}});
  if(!user)throw new HttpError(404,'No registered account matches that email');
  if(user.id===actor)throw new HttpError(409,'The owner already belongs to this project');
  if(await tx.projectMember.findUnique({where:{projectId_userId:{projectId,userId:user.id}}}))throw new HttpError(409,'Already a project member');
  await memberEvent(tx,actor,projectId,'Added '+user.name+' as '+role);
  return tx.projectMember.create({data:{projectId,userId:user.id,role}});
 });
}
export async function removeMember(actor:string,projectId:string,userId:string){
 await db.$transaction(async tx=>{
  await access(tx,actor,projectId,'owner');
  if(actor===userId)throw new HttpError(409,'The owner cannot be removed');
  const released=await tx.defect.updateMany({where:{projectId,assigneeId:userId},data:{assigneeId:null}});
  const removed=await tx.projectMember.delete({where:{projectId_userId:{projectId,userId}},include:{user:{select:{name:true}}}});
  await memberEvent(tx,actor,projectId,'Removed '+removed.user.name+' ('+removed.role+')'+(released.count?' · Unassigned defects '+released.count:''));

 });
 forgetProject(userId,projectId);
}
export function advance(userId:string,id:string,body:unknown,tag?:string){
 return writeRecord(async tx=>{
  const defect=await tx.defect.findFirst({where:{id,project:visible(userId)},include:{project:{select:{code:true}}}});
  if(!defect)throw new HttpError(404,'Defect not found');
  const role=await access(tx,userId,defect.projectId);
  const developer=role==='Developer';
  const note=z.string().trim().min(5).max(5000).refine(v=>/\p{L}.*\p{L}/u.test(v),'Enter a meaningful explanation');
  const {status}=z.object({status:z.string()}).parse(body);
  if(developer&&(defect.assigneeId!==userId||!['In Progress','Resolved'].includes(status)))throw new HttpError(403,'Only assigned work can be started or resolved');
  checkVersion(tag,defect.updatedAt);
  const transitions:Record<string,string[]>={Open:['In Progress'],'In Progress':['Resolved','Open'],Resolved:['Closed','Reopened'],Closed:['Reopened'],Reopened:['In Progress','Open']};
  if(!transitions[defect.status]?.includes(status))throw new HttpError(409,'Invalid status transition. Refresh the defect.');
  const actor=await tx.user.findUniqueOrThrow({where:{id:userId},select:{name:true}});
  const now=new Date();
  const data:Partial<Defect>={status};
  if(status==='Resolved'){
   const {resolution,resolutionNotes,duplicateOfId}=z.object({
    status:z.string(),resolution:z.enum(['Fixed','Duplicate','Not a Bug','Cannot Reproduce',"Won't Fix"]),
    resolutionNotes:note,duplicateOfId:z.uuid().optional()
   }).strict().parse(body);
   if(resolution==='Duplicate'){
    if(!duplicateOfId)throw new HttpError(400,'Select the original defect.');
    if(duplicateOfId===id)throw new HttpError(400,'A defect cannot reference itself.');
    const target=await tx.defect.findFirst({where:{id:duplicateOfId,projectId:defect.projectId,...readableDefect(userId)},select:{duplicateOfId:true}});
    if(!target)throw new HttpError(400,'Select an original defect in this project.');
    if(target.duplicateOfId||await tx.defect.count({where:{duplicateOfId:id}}))
     throw new HttpError(409,'Duplicate chains are not allowed. Link directly to the original defect.');
   }else if(duplicateOfId)throw new HttpError(400,'Only duplicates can reference an original defect.');
   if(role==='Owner'){
    const members=await tx.projectMember.findMany({where:{projectId:defect.projectId},select:{role:true}});
    if(members.length&&(resolution==="Won't Fix"||!members.some(m=>m.role==='QA Tester')))
     throw new HttpError(409,'You are the only eligible reviewer. A QA tester or the assigned developer must propose this resolution.');
   }
   Object.assign(data,{resolution,duplicateOfId:duplicateOfId??null,resolvedById:userId,resolvedBy:actor.name,resolutionNotes,resolvedAt:now,verificationExecutionId:null,verifiedAt:null,verificationNotes:null});
  }else if(status==='Closed'){
   const {verificationExecutionId,verificationNotes}=z.object({status:z.string(),verificationExecutionId:z.uuid().optional(),verificationNotes:z.string().trim().max(5000).optional()}).strict().parse(body);
   if(!defect.resolution)throw new HttpError(409,'Reopen this defect and record a resolution before closing.');
   if(!defect.resolvedById)throw new HttpError(409,'Reopen this legacy decision and record a new proposal before review.');
   if(defect.resolvedById===userId&&(role!=='Owner'||await tx.projectMember.count({where:{projectId:defect.projectId}})))
    throw new HttpError(403,'Another authorized reviewer must approve your proposal.');
   if(defect.resolution==="Won't Fix"&&role!=='Owner')throw new HttpError(403,'Only the project owner can approve this resolution.');
   if(defect.resolution!=='Fixed'){
    if(verificationExecutionId)throw new HttpError(400,'Only a fix can use a verification execution.');
   }else if(defect.caseId){
    const latest=await tx.testExecution.findFirst({where:{projectId:defect.projectId,caseId:defect.caseId,createdAt:{gt:defect.resolvedAt??defect.updatedAt}},orderBy:[{createdAt:'desc'},{id:'desc'}],
     include:{results:{orderBy:{position:'asc'}},testCase:{include:{steps:{orderBy:{position:'asc'}}}}}});
    if(!latest||latest.status!=='Pass'||latest.id!==verificationExecutionId)throw new HttpError(409,'Retest this case after resolution. The latest attempt must pass.');
    if(!sameDesign(latest.testCase,latest))throw new HttpError(409,'Test instructions changed. Run the current case again before closing.');
    data.verificationExecutionId=latest.id;
   }else{
    if(verificationExecutionId)throw new HttpError(400,'Standalone defects require manual verification');
    note.parse(verificationNotes);
   }
   data.verificationNotes=verificationNotes||null;
   data.reviewedBy=actor.name;
   data.verifiedAt=now;
  }else if(status==='Reopened'){
   const {reopeningReason}=z.object({status:z.string(),reopeningReason:note}).strict().parse(body);
   const {resolution,duplicateOfId,resolvedBy,reviewedBy,resolutionNotes,resolvedAt,verificationNotes,verifiedAt,verificationExecutionId}=defect;
   data.history=JSON.stringify([...JSON.parse(defect.history??'[]'),{resolution,duplicateOfId,resolvedBy,reviewedBy,reopenedBy:actor.name,resolutionNotes,resolvedAt,verificationNotes,verifiedAt,verificationExecutionId,reopeningReason,reopenedAt:now}]);
   data.reopeningReason=reopeningReason;
   Object.assign(data,{resolution:null,duplicateOfId:null,resolvedById:null,resolvedBy:null,reviewedBy:null,resolutionNotes:null,resolvedAt:null,verificationNotes:null,verifiedAt:null,verificationExecutionId:null});
  }else z.object({status:z.string()}).strict().parse(body);
  await tx.defect.update({where:{id},data});
  const ref=reference('defects',defect.number,defect.project.code);
  let message=defect.status+' → '+status;
  if(status==='Resolved'){
   message+=' as '+data.resolution;
   if(data.duplicateOfId){
    const target=await tx.defect.findUniqueOrThrow({where:{id:data.duplicateOfId},select:{number:true}});
    message+=' of '+reference('defects',target.number,defect.project.code);
   }
  }
  if(status==='Closed'){
   message+=' · Approved '+defect.resolution;
   if(data.verificationExecutionId){
    const run=await tx.testExecution.findUniqueOrThrow({where:{id:data.verificationExecutionId},select:{number:true}});
    message+=' · Retest '+reference('executions',run.number,defect.project.code);
   }
  }
  if(status==='Reopened'&&defect.resolution)message+=' · '+defect.resolution;
  await logActivity(tx,userId,defect.projectId,'defects',id,ref,ref+' · '+message);
 });
}
