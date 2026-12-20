import express,{type RequestHandler} from 'express';
import {randomUUID} from 'node:crypto';
import {resolve,join} from 'node:path';
import {mkdir,writeFile,rm,readFile} from 'node:fs/promises';
import sharp from 'sharp';
import {z} from 'zod';
import type {Prisma} from '@prisma/client';
import {db,writeRecord} from '../lib/db.js';
import {HttpError} from '../middleware/errors.js';
import {visible,readableDefect} from './team.js';

const root=resolve(process.env.EVIDENCE_DIR||'storage/evidence');
const limit=5*1024*1024;
export const rawImages=express.raw({type:'multipart/form-data',limit:'26mb',inflate:false});
export const parseImages:RequestHandler=async(req,res,next)=>{
 if(!req.is('multipart/form-data'))return next();
 try{
  const form=await new Response(req.body,{headers:{'Content-Type':req.headers['content-type']!}}).formData();
  req.body=JSON.parse(String(form.get('payload')));
  const files=form.getAll('images');
  if(files.length>5)throw new HttpError(400,'Maximum five screenshots.');
  for(const file of files)if(typeof file==='string'||!file.size||file.size>limit)throw new HttpError(400,'Each screenshot must be between 1 byte and 5 MB.');
  res.locals.images=files;
 }catch(e){throw e instanceof HttpError?e:new HttpError(400,'Invalid screenshot submission.')}
 next();
};
const path=(id:string)=>join(root,z.uuid().parse(id));
export async function discard(ids:string[]){
 for(const id of ids)await rm(path(id),{force:true}).catch(()=>console.error('Evidence cleanup failed'));
}
export class Evidence {
 created:string[]=[];
 removed:string[]=[];
 constructor(private files:File[]=[]){}
 async transaction<T>(fn:(tx:Prisma.TransactionClient)=>Promise<T>){
  let result:T;
  try{result=await writeRecord(fn)}
  catch(e){await discard(this.created);throw e}
  await discard(this.removed);
  return result;
 }
 async save(tx:Prisma.TransactionClient,parent:{executionId:string}|{defectId:string},remove:string[]=[]){
  if(!this.files.length&&!remove.length)return;
  const previous=await tx.attachment.findMany({where:parent});
  if(remove.some(id=>!previous.some(a=>a.id===id))||new Set(remove).size!==remove.length)throw new HttpError(409,'Screenshot no longer available.');
  if(previous.length-remove.length+this.files.length>5)throw new HttpError(400,'Maximum five screenshots per record.');
  if(remove.length){
   await tx.attachment.deleteMany({where:{...parent,id:{in:remove}}});
   this.removed.push(...remove);
  }
  await mkdir(root,{recursive:true});
  for(const file of this.files){
   const input=Buffer.from(await file.arrayBuffer());
   let bytes:Buffer,format:string;
   try{
    const image=sharp(input,{limitInputPixels:25000000,failOn:'warning'});
    const signature=input.subarray(0,4).toString('hex');
    if(!['89504e47','52494646'].includes(signature)&&!signature.startsWith('ffd8ff'))throw Error();
    const meta=await image.metadata();
    format=meta.format;
    if(!['png','jpeg','webp'].includes(format)||(meta.pages??1)>1)throw Error();
    bytes=await image.autoOrient().toBuffer();
   }catch{throw new HttpError(400,'Use a valid static PNG, JPEG or WebP image up to 25 megapixels.')}
   if(bytes.length>limit)throw new HttpError(400,'Processed screenshot exceeds 5 MB. Reduce its dimensions.');
   const id=randomUUID();
   const stem=file.name.replace(/\.[^.]*$/,'').replace(/[^a-zA-Z0-9 _-]/g,'_').slice(0,80).trim()||'Screenshot';
   this.created.push(id);
   await writeFile(path(id),bytes,{flag:'wx',mode:0o600});
   await tx.attachment.create({data:{...parent,id,name:stem+'.'+format,mime:'image/'+format,size:bytes.length}});
  }
 }
}
export const serveImage:RequestHandler=async(req,res)=>{
 const project=visible(res.locals.user.id);
 const row=await db.attachment.findFirst({where:{id:z.uuid().parse(req.params.id),OR:[{execution:{project}},{defect:readableDefect(res.locals.user.id)}]}});
 if(!row)throw new HttpError(404,'Screenshot unavailable');
 const bytes=await readFile(path(row.id)).catch(()=>{throw new HttpError(404,'Screenshot file unavailable')});
 res.setHeader('Content-Disposition',(req.query.download==='1'?'attachment':'inline')+'; filename="'+row.name+'"');
 res.type(row.mime).send(bytes);
};
