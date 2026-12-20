import {PrismaClient,type Prisma} from '@prisma/client';
import {HttpError} from '../middleware/errors.js';
export const db=new PrismaClient();

// SQLite admits one writer. Queue record transactions before they compete for
// connections, with a bounded wait and no retries of evidence filesystem writes.
let writer=Promise.resolve();
export function writeRecord<T>(fn:(tx:Prisma.TransactionClient)=>Promise<T>){
 const deadline=Date.now()+10000;
 const run=writer.then(()=>{
  if(Date.now()>deadline)throw new HttpError(503,'Workspace busy. Retry the operation.');
  return db.$transaction(fn,{maxWait:10000,timeout:30000});
 });
 writer=run.then(()=>{},()=>{});
 return run;
}
