import {createHmac,randomBytes} from 'node:crypto';
import {parse} from 'csv-parse/sync';
import {Router,raw} from 'express';
import type {Prisma} from '@prisma/client';
import {z} from 'zod';
import {db,writeRecord} from '../lib/db.js';
import {HttpError} from '../middleware/errors.js';
import {input,step} from './validation.js';
import {access} from './team.js';
import {allocate,logActivity,reference,searchNumber} from './references.js';

const columns=['Case Key','Title','Description','Preconditions','Priority','Suite','Requirements','Step','Action','Expected Result'];
const secret=randomBytes(32);
type Instruction={position:number;action:string;expected:string};
type Group={row:number;title:string;description:string;preconditions:string;priority:string;suite:number;requirements:number[];steps:Instruction[];blank:boolean;invalid:boolean};

function read(file:Buffer,code:string){
 if(!Buffer.isBuffer(file)||!file.length)throw new HttpError(400,'Select a non-empty CSV file.');
 const groups=new Map<string,Group>(),errors:string[]=[];
 let indexes:number[]=[],record=0,rows=0,totalSteps=0;
 try{
  const text=new TextDecoder('utf-8',{fatal:true}).decode(file);
  if(/[\p{Cc}]/u.test(text.replace(/[\r\n\t]/g,'')))throw new HttpError(400,'Use a UTF-8 CSV file without binary data.');
  parse(text,{record_delimiter:['\r\n','\n','\r'],trim:true,skip_empty_lines:false,relax_column_count:true,on_record:(values:string[])=>{
   record++;
   const fields=values.map(v=>v.trim());
   if(record===1){
    indexes=columns.map(name=>fields.findIndex(x=>x.toLowerCase()===name.toLowerCase()));
    if(fields.length!==columns.length||indexes.includes(-1))throw new HttpError(400,'Use all ten template headers exactly once, without extra columns.');
    return null;
   }
   if(fields.every(v=>!v))return null;
   if(++rows>2000)throw new HttpError(400,'Maximum 2,000 data rows per import.');
   const [key,title,description,preconditions,priority,suite,requirements,num,action,expected]=indexes.map(i=>fields[i]??'');
   const first=!groups.has(key)||!key;
   const g:Group=groups.get(key)??{row:record,title,description,preconditions,priority:'Medium',suite:0,requirements:[],steps:[],blank:false,invalid:false};
   groups.set(key||'\0'+record,g);
   if(groups.size>200)throw new HttpError(400,'Maximum 200 cases per import.');
   function fail(message:string){g.invalid=true;errors.push('Row '+record+' — '+message)}
   if(fields.length!==columns.length)fail('Expected ten columns.');
   if(!key||key.length>80)fail('Case Key is required (maximum 80 characters).');
   if(first&&!title)fail('Title is required.');
   if(first&&!input.pick({title:true,description:true,preconditions:true}).safeParse({title,description,preconditions}).success&&title)
    fail('Check title (160 characters), description and preconditions (20,000 each).');
   const normalized=['Low','Medium','High','Critical'].find(p=>p.toLowerCase()===priority.toLowerCase());
   if(priority&&!normalized)fail('Invalid priority.');
   if(first&&normalized)g.priority=normalized;
   if(!first&&((title&&title!==g.title)||(description&&description!==g.description)||(preconditions&&preconditions!==g.preconditions)||(priority&&normalized!==g.priority)))
    fail('Conflicting case details. Repeat the first row or leave them blank.');
   function number(kind:'suites'|'requirements',value:string){
    const ref=searchNumber(kind,value);
    if(!ref?.number||(ref.code&&ref.code!==code)){
     fail(kind==='suites'?'Suite unavailable in this project.':'Requirement unavailable in this project.');return 0;
    }
    return ref.number;
   }
   if(suite){
    const n=number('suites',suite);
    if(first)g.suite=n;else if(n!==g.suite)fail('Conflicting suite.');
   }
   if(requirements){
    const parts=requirements.split(';');
    if(parts.length>200)fail('Use up to 200 requirement references.');
    else{
     const ids=[...new Set(parts.map(v=>number('requirements',v)))].sort((a,b)=>a-b);
     if(first)g.requirements=ids;else if(ids.join()!==g.requirements.join())fail('Conflicting requirements.');
    }
   }
   if(num||action||expected){
    totalSteps++;
    if(!/^[1-9]\d{0,3}$/.test(num)||Number(num)>200)fail('Step must be a whole number from 1 to 200.');
    else if(g.steps.some(s=>s.position===Number(num)-1))fail('Duplicate step '+num+'.');
    if(!step.safeParse({action,expected}).success)fail('Action and expected result are required (maximum 5,000 characters each).');
    g.steps.push({position:Number(num)-1,action,expected});
   }else g.blank=true;
   if(g.blank&&g.steps.length)fail('Do not mix blank and populated steps.');
   return null;
  }});
 }catch(e){
  if(e instanceof HttpError)throw e;
  throw new HttpError(400,'Check UTF-8 encoding and CSV quoting near row '+(record+1)+'.');
 }
 if(!groups.size)throw new HttpError(400,'Include at least one test case.');
 return {cases:[...groups.values()],errors,totalSteps};
}

async function validate(tx:Prisma.TransactionClient,projectId:string,file:Buffer,session:string){
 const {code}=await tx.project.findUniqueOrThrow({where:{id:projectId},select:{code:true}});
 const {cases,errors,totalSteps}=read(file,code);
 const select={number:true,id:true};
 const suites=await tx.testSuite.findMany({where:{projectId,number:{in:cases.map(g=>g.suite)}},select});
 const numbers=[...new Set(cases.flatMap(g=>g.requirements))];
 const requirements=new Map<number,string>();
 for(let i=0;i<numbers.length;i+=500){
  const rows=await tx.requirement.findMany({where:{projectId,number:{in:numbers.slice(i,i+500)}},select});
  for(const r of rows)requirements.set(r.number,r.id);
 }
 const existing=await tx.testCase.findMany({where:{projectId,title:{in:cases.map(g=>g.title)}},select:{title:true},distinct:['title']});
 const seen=new Set(existing.map(r=>r.title));
 const warnings:string[]=[];
 const data=cases.map(g=>{
  function fail(msg:string){g.invalid=true;errors.push('Row '+g.row+' — '+msg)}
  g.steps.sort((a,b)=>a.position-b.position);
  if(g.steps.some((s,i)=>s.position!==i))fail('Number steps consecutively starting at 1.');
  const suiteId=suites.find(s=>s.number===g.suite)?.id;
  if(g.suite&&!suiteId)fail('Suite unavailable in this project.');
  const links=g.requirements.map(n=>({id:requirements.get(n)!}));
  if(links.some(l=>!l.id))fail('Requirement unavailable in this project.');
  if(g.title&&seen.has(g.title))warnings.push('Row '+g.row+' — Repeated title. Import creates a separate case.');
  seen.add(g.title);
  return {projectId,title:g.title,description:g.description,preconditions:g.preconditions||null,priority:g.priority,status:'Draft',suiteId,
   requirements:{connect:links},steps:{create:g.steps}};
 });
 const sequence=await tx.recordSequence.findUnique({where:{projectId_kind:{projectId,kind:'TC'}}});
 // Bind confirmation to the exact bytes, session, resolved links, warnings and current allocation.
 const token=errors.length?undefined:createHmac('sha256',secret).update(file).update(JSON.stringify([session,projectId,sequence?.value,data,warnings])).digest('hex');
 return {code,data,preview:{token,totalSteps,errors,warnings,cases:cases.map(g=>({title:g.title,steps:g.steps.length,invalid:g.invalid,row:g.row}))}};
}

export const imports=Router();
imports.post('/:projectId/:action',raw({type:'text/csv',limit:'2mb',inflate:false}),async(req,res)=>{
 const projectId=z.uuid().parse(req.params.projectId),action=z.enum(['preview','confirm']).parse(req.params.action);
 const actor=res.locals.user.id,session=res.locals.tokenHash;
 if(!req.is('text/csv'))throw new HttpError(400,'Choose a CSV file.');
 if(action==='preview'){
  await access(db,actor,projectId,'edit');
  const {preview}=await validate(db,projectId,req.body,session);
  res.json(preview);return;
 }
 const result=await writeRecord(async tx=>{
  await access(tx,actor,projectId,'edit');
  const {code,data,preview}=await validate(tx,projectId,req.body,session);
  if(!preview.token||req.get('If-Match')!==JSON.stringify(preview.token))
   throw new HttpError(409,'Preview changed or already used. Check the case list before selecting the file again.');
  const refs:string[]=[];
  for(const row of data){
   const number=await allocate(tx,projectId,'cases');
   await tx.testCase.create({data:{...row,number},select:{id:true}});
   refs.push(reference('cases',number,code));
  }
  await logActivity(tx,actor,projectId,'cases',projectId,refs[0],'Imported '+refs.length+' test case'+(refs.length===1?'':'s')+' with '+preview.totalSteps+' step'+(preview.totalSteps===1?'':'s')+' · '+refs[0]+(refs.length>1?' – '+refs.at(-1):''));
  return {refs};
 });
 res.status(201).json(result);
});
