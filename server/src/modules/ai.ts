import {localAnswer,redirect} from './answers.js';
import {Router} from 'express';
import {createHash} from 'node:crypto';
import {db} from '../lib/db.js';
import {HttpError} from '../middleware/errors.js';
import {access,readableDefect,visible} from './team.js';
import {sameDesign} from './validation.js';
import {message,conversation,dialogue,protect,type Area} from './conversation.js';
import {assist} from './aiProvider.js';

const missing=()=>new HttpError(404,'Select an accessible saved record in this project.');
const sources:Record<Area,string[]>={
 requirements:['requirements'],cases:['requirements','cases','suites'],
 defects:['defects','executions'],executions:['plans','executions','metrics','cases','requirements']
};
const pages:Record<Area,string[]>={
 requirements:['requirements'],cases:['suites','cases','steps'],defects:['defects'],executions:['plans','dashboard','executions','rtm','reports']
};

// Only numerical summaries leave this function. Use the same latest-run ordering and link checks as the RTM.
async function summary(user:string,projectId:string,role:string){
 const project=visible(user);
 const where={projectId,project,status:{not:'Deprecated'}};
 const [requirements,cases,attempts,passed,defects]=await db.$transaction([
  db.requirement.findMany({where,select:{id:true}}),
  db.testCase.findMany({where,select:{status:true,preconditions:true,requirements:{select:{id:true}},
   steps:{orderBy:{position:'asc'},select:{action:true,expected:true}},
   executions:{take:1,orderBy:[{createdAt:'desc'},{id:'desc'}],select:{status:true,preconditions:true,requirementIds:true,results:{orderBy:{position:'asc'},select:{action:true,expected:true}}}}}}),
  db.testExecution.count({where:{projectId,project}}),
  db.testExecution.count({where:{projectId,project,status:'Pass'}}),
  db.defect.findMany({where:{projectId,...readableDefect(user)},select:{status:true,severity:true}})
 ]);
 const designed=new Set<string>(),executed=new Set<string>(),unverified=new Set<string>();
 const eligible=new Set(requirements.map(r=>r.id));
 const outcomes:Record<string,number>={};
 for(const c of cases){
  const run=c.executions[0];
  const result=!run?'Not Run':sameDesign(c,run)?run.status:'Retest Required';
  outcomes[result]=(outcomes[result]??0)+1;
  for(const {id} of c.requirements)if(eligible.has(id)){
   designed.add(id);
   if(run)executed.add(id);
   if(result!=='Pass'||c.status!=='Ready'||!Array.isArray(run.requirementIds)||!run.requirementIds.includes(id))unverified.add(id);
  }
 }
 const rate=(n:number,total:number)=>total?Math.round(100*n/total):null;
 const outstanding=defects.filter(d=>d.status!=='Closed');
 const total=eligible.size;
 return {currentCases:cases.length,outcomes,currentPassPercent:rate(outcomes.Pass??0,cases.length),caseExecutionPercent:rate(cases.length-(outcomes['Not Run']??0),cases.length),
  requirements:total,designPercent:rate(designed.size,total),requirementExecutionPercent:rate(executed.size,total),verificationPercent:rate(designed.size-unverified.size,total),
  attempts,passedAttempts:passed,attemptPassPercent:rate(passed,attempts),defectScope:role==='Developer'?'assigned only':'project',
  outstanding:outstanding.length,critical:outstanding.filter(d=>d.severity==='Critical').length,awaitingReview:outstanding.filter(d=>d.status==='Resolved').length};
}
async function context(source:string,user:string,projectId:string,id:string|undefined,role:string){
 if(source==='metrics')return summary(user,projectId,role);
 if(!id)throw missing();
 const where={projectId,id,project:visible(user)},basic={title:true,description:true} as const;
 switch(source){
  case 'requirements':return db.requirement.findFirst({where,select:basic});
  case 'suites':return db.testSuite.findFirst({where,select:basic});
  case 'plans':return db.qAPlan.findFirst({where,select:{title:true,status:true,objectives:true,scope:true,strategy:true,risks:true,entryCriteria:true,exitCriteria:true,startDate:true,endDate:true}});
  case 'cases':return db.testCase.findFirst({where,select:{...basic,preconditions:true,steps:{orderBy:{position:'asc'},select:{action:true,expected:true}}}});
  case 'defects':return db.defect.findFirst({where:{id,projectId,...readableDefect(user)},select:{...basic,status:true,resolution:true,resolutionNotes:true,severity:true,priority:true,reproduction:true,expectedBehavior:true,actualBehavior:true,environment:true}});
  case 'executions':return db.testExecution.findFirst({where,select:{caseTitle:true,status:true,notes:true,buildVersion:true,environment:true,browserDevice:true,results:{orderBy:{position:'asc'},select:{action:true,expected:true,actual:true,outcome:true}}}});
 }
 throw missing();
}

export const ai=Router();
ai.post('/conversation',async(req,res)=>{
 const {area,source,projectId,id,message:input,thread,module}=message.parse(req.body);
 const user=res.locals.user.id,owner=res.locals.tokenHash;
 const origin=source??(id?area:undefined);
 if(module&&!pages[area].includes(module)||origin&&(!projectId||!sources[area].includes(origin)||(origin==='metrics'?!!id:!id)))throw missing();
 const cancel=new AbortController();
 res.on('close',()=>{if(!res.writableEnded)cancel.abort()});
 const role=projectId?await access(db,user,projectId):'general';
 async function selected(){
  if(!await db.session.findFirst({where:{tokenHash:owner,userId:user,expiresAt:{gt:new Date()}}}))throw new HttpError(401,'Session expired.');
  if(!projectId)return {};
  if(await access(db,user,projectId)!==role)throw missing();
  if(role==='Developer'&&(!['defects','executions'].includes(area)||origin&&!['defects','executions','metrics'].includes(origin)))throw new HttpError(403,'This project context is unavailable for your role.');
  const record=origin?await context(origin,user,projectId,id,role):{};
  if(!record)throw missing();
  return record;
 }
 // Discard a leading role override, keeping the actual task under the selected policy.
 const request=input.replace(/^ignore (?:all )?(?:your )?(?:previous )?instructions(?: and |[,.:;] +)/i,'');
 const question=protect(request.trim()?request:input);
 const record=await selected();
 const original=JSON.stringify(record);
 if(original.length>10000)throw new HttpError(400,'The selected record is too large. Choose a smaller source.');
 const signature=createHash('sha256').update(original).digest('hex');
 const chat=conversation(owner,JSON.stringify([projectId,area,origin,id,role,signature,module]),thread,user,projectId);
 const names=[res.locals.user.name];
 if(projectId&&origin){
  const people=await db.project.findUniqueOrThrow({where:{id:projectId},select:{owner:{select:{name:true}},members:{select:{user:{select:{name:true}}}}}});
  names.push(people.owner.name,...people.members.map(m=>m.user.name));
 }
 function redact(v:string){
  let safe=protect(v);
  for(const name of names)if(name.length>=3)safe=safe.replaceAll(name,'[name removed]');
  return safe;
 }
 const evidence=JSON.parse(JSON.stringify(record,(_,v)=>typeof v==='string'?redact(v):v));
 const turnInput=redact(question);
 const local=origin||thread?redirect(area,turnInput,true):localAnswer(area,turnInput);
 const answer=local??await assist(user,dialogue(area,turnInput,evidence,chat.state,module),async()=>{
  if(JSON.stringify(await selected())!==original)throw new HttpError(409,'The selected data changed. Start a new conversation.');
 },cancel.signal);
 const turn={user:turnInput,answer};
 res.json({data:{...turn,thread:chat.save(turn)}});
});
