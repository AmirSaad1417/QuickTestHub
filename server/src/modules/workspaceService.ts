import {logActivity,allocate,projectCode,reference,searchNumber} from './references.js';
import {Evidence} from './evidence.js';
import {visible,readableDefect,access,teamInclude,teamInfo} from './team.js';
import {Prisma,type Defect} from '@prisma/client';
import {randomUUID} from 'node:crypto';
import {db} from '../lib/db.js';
import {HttpError} from '../middleware/errors.js';
import {sameDesign,checkVersion,input,statuses,runInput,type Kind} from './validation.js';
type Tx=Prisma.TransactionClient;
const caseInclude={requirements:{select:{id:true}},steps:{orderBy:{position:'asc' as const}}};
const executionInclude={attachments:true,results:{orderBy:{position:'asc' as const}}};
type SavedCase=Prisma.TestCaseGetPayload<{include:typeof caseInclude}>;
const isCase=(row:object):row is SavedCase=>'steps' in row&&'requirements' in row;
const isDefect=(row:object):row is Defect=>'executionId' in row&&'caseId' in row;
function defectInclude(userId:string){
 return {attachments:true,project:{select:{members:{where:{userId,role:'Developer'},select:{role:true}}}}} as const;
}
export async function findRecord(tx:Tx,userId:string,kind:Kind,id:string){
 const scope={id,project:visible(userId)};
 const row=kind==='projects'?await tx.project.findFirst({where:{id,...visible(userId)},include:teamInclude}):kind==='requirements'?await tx.requirement.findFirst({where:scope}):kind==='suites'?await tx.testSuite.findFirst({where:scope}):kind==='cases'?await tx.testCase.findFirst({where:scope,include:caseInclude}):await tx.defect.findFirst({where:{id,...readableDefect(userId)},include:defectInclude(userId)});
 if(!row)throw new HttpError(404,'Record not found');return row;
}
type Shape={severity?:string|null;reproduction?:string|null;environment?:string|null;expectedBehavior?:string|null;actualBehavior?:string|null;preconditions?:string|null;code?:string;number?:number;assigneeId?:string|null;id:string;title:string;description:string;status:string;priority:string;createdAt:Date;updatedAt:Date;projectId?:string;suiteId?:string|null;caseId?:string|null;executionId?:string|null;requirements?:{id:string}[];steps?:{id:string;action:string;expected:string}[]};
function basicShape(row:Shape){
 return {preconditions:row.preconditions??undefined,code:row.code,number:row.number,...('attachments' in row?{...row}:{}),assigneeId:row.assigneeId??'',id:row.id,title:row.title,description:row.description,status:row.status,priority:row.priority,projectId:row.projectId??'',suiteId:row.suiteId??'',caseId:row.caseId??'',executionId:row.executionId??'',requirementIds:row.requirements?.map(r=>r.id)??[],steps:row.steps?.map(s=>({id:s.id,action:s.action,expected:s.expected}))??[],email:'',role:'',createdAt:row.createdAt.toISOString(),updatedAt:row.updatedAt.toISOString()};
}
export function recordShape(row:Shape | Prisma.ProjectGetPayload<{include:typeof teamInclude}>,userId:string){
 if('project' in row&&'attachments' in row){
  const {project,...record}=row as typeof row&{project:{members:unknown[]};history?:string|null;duplicateOfId?:string|null};
  if(project.members.length){
   record.duplicateOfId=null;
   if(record.history)record.history=JSON.stringify(JSON.parse(record.history),(key,value)=>key==='duplicateOfId'?undefined:value);
  }
  return basicShape(record);
 }
 return 'members' in row?{...basicShape(row),...teamInfo(row,userId)}:basicShape(row);
}
export async function listRecords(userId:string,kind:Kind,filter:{projectId?:string;caseId?:string;status?:string;q?:string}){
 if(filter.projectId)await access(db,userId,filter.projectId);
 const q=filter.q?.trim(),ref=searchNumber(kind,q);
 const base={...(filter.status?{status:filter.status}:{}),...(q&&!ref?{OR:[{title:{contains:q}},{description:{contains:q}}]}:{})};
 const where={...base,project:{...visible(userId),code:ref?.code},number:ref?.number,...(filter.projectId?{projectId:filter.projectId}:{})};
 const orderBy={createdAt:'desc' as const};
 const rows=kind==='projects'?await db.project.findMany({where:{AND:[visible(userId),{status:filter.status,...(q?{OR:[{title:{contains:q}},{description:{contains:q}},{code:q.toUpperCase()}]}:{})}],...(filter.projectId?{id:filter.projectId}:{})},include:teamInclude,orderBy}):kind==='requirements'?await db.requirement.findMany({where,orderBy}):kind==='suites'?await db.testSuite.findMany({where,orderBy}):kind==='cases'?await db.testCase.findMany({where:{...where,...(filter.caseId?{id:filter.caseId}:{})},include:caseInclude,orderBy}):await db.defect.findMany({include:defectInclude(userId),where:{...where,AND:[readableDefect(userId)],...(filter.caseId?{caseId:filter.caseId}:{})},orderBy});
 return rows.map(row=>recordShape(row,userId));
}
async function logRecord(tx:Tx,userId:string,kind:Kind,row:Shape,previous?:Shape,source?:number,deleted=false,evidence?:Evidence){
 const projectId=row.projectId??row.id;
 const code=row.code??(await tx.project.findUniqueOrThrow({where:{id:projectId},select:{code:true}})).code;
 const ref=kind==='projects'?code:reference(kind,row.number!,code);
 const changes:string[]=[];
 if(previous){
  if(row.title!==previous.title)changes.push('renamed');
  for(const key of ['status','priority','severity'] as const){
   if(row[key]!==previous[key])changes.push(key+' '+(previous[key]||'Unspecified')+' → '+(row[key]||'Unspecified'));
  }
  if(row.assigneeId!==previous.assigneeId){
   const names=await tx.user.findMany({where:{id:{in:[previous.assigneeId||'',row.assigneeId||'']}},select:{id:true,name:true}});
   const name=(id?:string|null)=>names.find(u=>u.id===id)?.name||'Unassigned';
   changes.push('assignment '+name(previous.assigneeId)+' → '+name(row.assigneeId));
  }
  for(const key of ['description','preconditions','reproduction','expectedBehavior','actualBehavior','environment','caseId'] as const){
   if((previous[key]||'')!==(row[key]||''))changes.push(key==='caseId'?'case link':key.replace('Behavior',' behavior'));
  }
  if(row.suiteId!==previous.suiteId){
   const suites=await tx.testSuite.findMany({where:{projectId,id:{in:[row.suiteId||'',previous.suiteId||'']}}});
   const suite=(id?:string|null)=>{const s=suites.find(s=>s.id===id);return s?reference('suites',s.number,code):'No suite'};
   changes.push(suite(previous.suiteId)+' → '+suite(row.suiteId));
  }
  const instructions=(r:Shape)=>JSON.stringify(r.steps?.map(s=>[s.action,s.expected]));
  if(instructions(previous)!==instructions(row))changes.push('test steps');
 }
 if(kind==='cases'&&!deleted){
  const before=new Set(previous?.requirements?.map(r=>r.id)),after=new Set(row.requirements?.map(r=>r.id));
  const ids=[...new Set([...before,...after])].filter(id=>before.has(id)!==after.has(id));
  if(ids.length){
   const requirements=await tx.requirement.findMany({where:{projectId,id:{in:ids}},select:{id:true,number:true}});
   changes.push(requirements.map(r=>(after.has(r.id)?'linked ':'unlinked ')+reference('requirements',r.number,code)).join(', '));
  }
 }
 if(evidence?.created.length)changes.push('screenshots added '+evidence.created.length);
 if(evidence?.removed.length)changes.push('screenshots removed '+evidence.removed.length);
 if(previous&&!changes.length)return;
 const action=deleted?'Deleted '+ref:source?'Duplicated '+reference('cases',source,code)+' as '+ref:
  previous?'Updated '+ref:kind==='defects'?'Reported '+ref:'Created '+ref;
 await logActivity(tx,userId,deleted&&kind==='projects'?null:projectId,kind,row.id,ref,action+(changes.length?' · '+changes.join(', '):''));
}
export async function saveRecord(userId:string,kind:Kind,body:unknown,id?:string,files?:File[],tag?:string){
 const evidence=new Evidence(files);
 const v=input.parse(body);
 if(v.sourceCaseId&&(kind!=='cases'||id||v.status&&v.status!=='Draft'||v.steps?.some(s=>s.id)||v.executionId||v.caseId))
  throw new HttpError(400,'A duplicate must be a new Draft with new steps.');
 if(v.status!==undefined&&!statuses[kind].some(s=>s===v.status))throw new HttpError(400,'Invalid status');
 return evidence.transaction(async tx=>{
 const previous=id?await findRecord(tx,userId,kind,id):undefined;
 const projectId=v.projectId??(previous&&'projectId' in previous?previous.projectId:undefined);
 if(kind!=='projects'){if(!projectId)throw new HttpError(400,'Project required');await access(tx,userId,projectId,'edit')}
 if(kind==='projects'&&id)await access(tx,userId,id,'owner');
 if(kind!=='defects'&&v.assigneeId!==undefined)throw new HttpError(400,'Only defects can be assigned');
 if(previous)checkVersion(tag,previous.updatedAt);
 const common={title:v.title,description:v.description??previous?.description??'',priority:v.priority??previous?.priority??'Medium',status:v.status??previous?.status??statuses[kind][0]};
 if(previous&&'projectId' in previous&&previous.projectId!==projectId)throw new HttpError(409,'Project cannot change. Create a new record in the target project.');
 let saved,sourceNumber:number|undefined;
 if(kind==='projects')saved=id?await tx.project.update({where:{id},data:common}):await tx.project.create({data:{...common,code:await projectCode(tx,v.title),ownerId:userId}});
 else if(kind==='requirements')saved=id?await tx.requirement.update({where:{id},data:common}):await tx.requirement.create({data:{number:await allocate(tx,projectId!,kind),...common,projectId:projectId!}});
 else if(kind==='suites')saved=id?await tx.testSuite.update({where:{id},data:common}):await tx.testSuite.create({data:{number:await allocate(tx,projectId!,kind),...common,projectId:projectId!}});
 else if(kind==='cases'){
 if(v.sourceCaseId){
  const source=await tx.testCase.findFirst({where:{id:v.sourceCaseId,projectId},select:{number:true}});
  if(!source)throw new HttpError(404,'Source test case is unavailable in this project.');
  sourceNumber=source.number;
  common.status='Draft';
 }
 const preconditions=v.preconditions===undefined?undefined:v.preconditions||null;
 const old=previous&&isCase(previous)?previous:undefined;
 const suiteId=v.suiteId===undefined?old?.suiteId??null:v.suiteId||null;
 const requirementIds=v.requirementIds??old?.requirements.map(r=>r.id)??[];
 if(new Set(requirementIds).size!==requirementIds.length)throw new HttpError(400,'Duplicate requirements');
 if(suiteId&&!await tx.testSuite.findFirst({where:{id:suiteId,projectId}}))throw new HttpError(400,'Suite must belong to this project');
 if(requirementIds.length&&await tx.requirement.count({where:{id:{in:requirementIds},projectId}})!==requirementIds.length)throw new HttpError(400,'Requirements must belong to this project');
 const steps=v.steps??old?.steps??[];
 if(common.status==='Ready'&&!steps.length)throw new HttpError(400,'Ready cases need steps');
 const stepIds=steps.map(s=>s.id??randomUUID());
 if(new Set(stepIds).size!==stepIds.length)throw new HttpError(400,'Duplicate step IDs');
 if(stepIds.length&&await tx.testStep.count({where:{id:{in:stepIds},...(id?{caseId:{not:id}}:{})}}))throw new HttpError(400,'Step belongs to another case');
 const links=requirementIds.map(id=>({id}));
 const orderedSteps={create:steps.map((s,i)=>({id:stepIds[i],position:i,action:s.action,expected:s.expected}))};
 if(id){
  if(v.steps)await tx.testStep.deleteMany({where:{caseId:id}});
  saved=await tx.testCase.update({where:{id},data:{...common,preconditions,suiteId,requirements:v.requirementIds?{set:links}:undefined,steps:v.steps?orderedSteps:undefined},include:caseInclude});
 }else saved=await tx.testCase.create({data:{number:await allocate(tx,projectId!,kind),...common,preconditions,projectId:projectId!,suiteId,requirements:{connect:links},steps:orderedSteps},include:caseInclude});
 }else{
 const old=previous&&isDefect(previous)?previous:null;
 const caseId=v.caseId===undefined?old?.caseId??null:v.caseId||null,executionId=v.executionId===undefined?old?.executionId??null:v.executionId||null;
 if(v.status!==undefined&&v.status!==(old?.status??'Open'))throw new HttpError(409,'Use defect status actions to change status');
 if(old&&(executionId!==old.executionId||caseId!==old.caseId)){
  const protectedLink=old.executionId||old.status!=='Open'||old.resolvedAt||old.verificationExecutionId||old.history;
  if(protectedLink||old.caseId&&executionId)throw new HttpError(409,'Historical defect links cannot change');
 }
 if(caseId&&!await tx.testCase.findFirst({where:{id:caseId,projectId}}))throw new HttpError(400,'Case must belong to this project');
 if(executionId&&!await tx.testExecution.findFirst({where:{id:executionId,projectId,caseId:caseId??'',status:'Fail'}}))throw new HttpError(400,'Defect must reference a failed execution of this case');
 const assigneeId=v.assigneeId===undefined?old?.assigneeId??null:v.assigneeId||null;
 if(assigneeId&&!await tx.projectMember.findFirst({where:{projectId,userId:assigneeId,role:'Developer'}}))throw new HttpError(400,'Choose a developer from this project');
 const data={...common,caseId,executionId,assigneeId,severity:v.severity,reproduction:v.reproduction,expectedBehavior:v.expectedBehavior,actualBehavior:v.actualBehavior,environment:v.environment};saved=id?await tx.defect.update({where:{id},data}):await tx.defect.create({data:{number:await allocate(tx,projectId!,kind),...data,projectId:projectId!}});
 }
 if(kind==='defects'){
  await evidence.save(tx,{defectId:saved.id},v.removeImages);
  saved=await tx.defect.findUniqueOrThrow({where:{id:saved.id},include:{attachments:true}});
 }
 await logRecord(tx,userId,kind,saved,previous,sourceNumber,false,evidence);return recordShape(kind==='projects'?await findRecord(tx,userId,kind,saved.id):saved,userId);
 });
}
export async function deleteRecord(userId:string,kind:Kind,id:string,tag?:string){const evidence=new Evidence();return evidence.transaction(async tx=>{
 const row=await findRecord(tx,userId,kind,id);
 await access(tx,userId,'projectId' in row?row.projectId:id,kind==='projects'?'owner':'edit');
 checkVersion(tag,row.updatedAt);
 if(kind==='projects')await tx.project.delete({where:{id}});
 else if(kind==='requirements'){if(await tx.testCase.count({where:{requirements:{some:{id}}}}))throw new HttpError(409,'Unlink test cases first');await tx.requirement.delete({where:{id}})}
 else if(kind==='suites')await tx.testSuite.delete({where:{id}});
 else if(kind==='cases')await tx.testCase.delete({where:{id}});
 else {
  const references=await tx.$queryRaw<{id:string}[]>`
   SELECT id FROM Defect WHERE duplicateOfId=${id}
    OR EXISTS (SELECT 1 FROM json_each(COALESCE(history,'[]')) cycle
      WHERE json_extract(cycle.value,'$.duplicateOfId')=${id}) LIMIT 1`;
  if(references.length)throw new HttpError(409,'This original defect is referenced by a duplicate or its history.');
  const deleted=await tx.defect.delete({where:{id},include:{attachments:true}});
  evidence.removed.push(...deleted.attachments.map(a=>a.id));
 }
 await logRecord(tx,userId,kind,row,undefined,undefined,true);
 })}
export function executionShape(e:Prisma.TestExecutionGetPayload<{include:typeof executionInclude}>){return {buildVersion:e.buildVersion??undefined,environment:e.environment??undefined,browserDevice:e.browserDevice??undefined,testerName:e.testerName??undefined,number:e.number,attachments:e.attachments,id:e.id,caseId:e.caseId,projectId:e.projectId,caseTitle:e.caseTitle,preconditions:e.preconditions??undefined,requirementIds:e.requirementIds,status:e.status,notes:e.notes,createdAt:e.createdAt.toISOString(),results:e.results.map(r=>({id:r.stepId,action:r.action,expected:r.expected,outcome:r.outcome,actual:r.actual}))}}
export async function execute(userId:string,body:unknown,files?:File[],testerName?:string){const evidence=new Evidence(files);const v=runInput.parse(body);return evidence.transaction(async tx=>{
 const tc=await tx.testCase.findFirst({where:{id:v.caseId,project:visible(userId)},include:{...caseInclude,project:{select:{code:true}}}});if(!tc)throw new HttpError(404,'Case not found');
 await access(tx,userId,tc.projectId,'edit');
 // Older clients do not send the displayed preconditions, so require an exact version for them.
 const changed=v.caseUpdatedAt!==tc.updatedAt.toISOString();
 if((changed&&v.presentedPreconditions===undefined)||
    !sameDesign(tc,{results:v.results,preconditions:v.presentedPreconditions??tc.preconditions})||
    tc.steps.some((step,i)=>step.id!==v.results[i].id))
  throw new HttpError(409,'This test case has changed. Reload it and start a new run.');
 const status=v.results.some(r=>r.outcome==='Fail')?'Fail':v.results.some(r=>r.outcome==='Blocked')?'Blocked':v.results.some(r=>r.outcome==='Skip')?'Skip':'Pass';
 if(v.defect&&status!=='Fail')throw new HttpError(400,'Defects require a failed execution');
 const execution=await tx.testExecution.create({data:{buildVersion:v.buildVersion,environment:v.environment,browserDevice:v.browserDevice,testerName,number:await allocate(tx,tc.projectId,"executions"),createdAt:new Date(),caseId:tc.id,projectId:tc.projectId,caseTitle:tc.title,preconditions:tc.preconditions,requirementIds:tc.requirements.map(r=>r.id),notes:v.notes,status,results:{create:v.results.map((r,position)=>({stepId:r.id,position,action:r.action,expected:r.expected,outcome:r.outcome,actual:r.actual}))}},include:executionInclude});
 await evidence.save(tx,{executionId:execution.id});
 const context=[v.buildVersion&&'Build: '+v.buildVersion,v.environment&&'Environment: '+v.environment,v.browserDevice&&'Browser / Device: '+v.browserDevice].filter(Boolean).join(' · ');
 const bug=v.defect?await tx.defect.create({data:{number:await allocate(tx,tc.projectId,"defects"),...v.defect,environment:v.defect.environment??(context||undefined),projectId:tc.projectId,caseId:tc.id,executionId:execution.id,status:'Open'}}):null;
 const ref=reference('executions',execution.number,tc.project.code);
 const caseRef=reference('cases',tc.number,tc.project.code);
 const outcome={Pass:'Passed',Fail:'Failed',Skip:'Skipped',Blocked:'Blocked'}[status];
 await logActivity(tx,userId,tc.projectId,'executions',execution.id,ref,
  'Executed '+caseRef+' as '+ref+' · '+outcome+(evidence.created.length?' · Screenshots added '+evidence.created.length:''));
 if(bug){
  const bugRef=reference('defects',bug.number,tc.project.code);
  await logActivity(tx,userId,tc.projectId,'defects',bug.id,bugRef,'Reported '+bugRef+' from '+ref);
 }
 return executionShape(files?.length?{...execution,attachments:await tx.attachment.findMany({where:{executionId:execution.id}})}:execution);
 })}
export async function listExecutions(userId:string,filter:{projectId?:string;caseId?:string;status?:string;q?:string}){
 if(filter.projectId)await access(db,userId,filter.projectId);
 const ref=searchNumber('executions',filter.q);
 return (await db.testExecution.findMany({where:{project:{...visible(userId),code:ref?.code},number:ref?.number,...(filter.projectId?{projectId:filter.projectId}:{}),...(filter.caseId?{caseId:filter.caseId}:{}),...(filter.status?{status:filter.status}:{}),...(filter.q&&!ref?{caseTitle:{contains:filter.q.trim()}}:{})},include:executionInclude,orderBy:[{createdAt:'desc'},{id:'desc'}]})).map(executionShape);
}
export async function getExecution(userId:string,id:string){const e=await db.testExecution.findFirst({where:{id,project:visible(userId)},include:executionInclude});if(!e)throw new HttpError(404,'Execution not found');return executionShape(e)}

