import {imports} from './caseImport.js';
import {search} from './search.js';
import {ai} from './ai.js';
import {rawImages,parseImages,serveImage} from './evidence.js';
import {plans} from './plans.js';
import {Prisma} from '@prisma/client';
import {addMember,removeMember,advance} from './team.js';
import {Router} from 'express';
import {z} from 'zod';
import {db} from '../lib/db.js';
import {authenticate} from '../middleware/auth.js';
import {kindSchema,filters} from './validation.js';
import {listRecords,findRecord,recordShape,saveRecord,deleteRecord,execute,listExecutions,getExecution} from './workspaceService.js';
export const workspace=Router();
workspace.use(authenticate);
// Suppress retries of the same create intent. Distinct submissions may have identical content.
const submissions=new Map<string,number>();
workspace.post(['/projects','/requirements','/suites','/cases','/defects','/plans','/executions'],(req,res,next)=>{
 const key=req.get('Idempotency-Key');
 if(!key)return next();
 const id=res.locals.user.id+':'+req.path+':'+z.uuid().parse(key);
 const now=Date.now();
 for(const [k,expires] of submissions)if(expires<=now)submissions.delete(k);
 if(submissions.has(id))return res.status(409).json({error:{message:'Already submitted. Check the saved records.'}});
 if(submissions.size>=5000)return res.status(503).json({error:{message:'Please try again later.'}});
 submissions.set(id,now+300000);
 res.once('finish',()=>{if(res.statusCode>=400)submissions.delete(id)});
 next();
});
workspace.use('/case-import',imports);
workspace.use('/ai',ai);
workspace.get('/attachments/:id',serveImage);
workspace.post(['/executions','/defects'],rawImages,parseImages);
workspace.put('/defects/:id',rawImages,parseImages);
workspace.use('/plans',plans);
const id=z.string().min(1).max(100);
workspace.post('/projects/:id/members',async(req,res)=>res.status(201).json({data:await addMember(res.locals.user.id,id.parse(req.params.id),req.body)}));
workspace.delete('/projects/:id/members/:userId',async(req,res)=>{
 await removeMember(res.locals.user.id,id.parse(req.params.id),id.parse(req.params.userId));
 res.json({data:null});
});
workspace.patch('/defects/:id/status',async(req,res)=>{
 await advance(res.locals.user.id,id.parse(req.params.id),req.body,req.get("If-Match"));
 res.json({data:null});
});
const activityFilters=z.object({
 projectId:id.optional(),module:z.enum(['projects','team','requirements','suites','cases','plans','executions','defects']).optional(),
 from:z.iso.datetime().optional(),until:z.iso.datetime().optional(),q:z.string().trim().max(80).default(''),
 page:z.coerce.number().int().min(1).max(1000000).default(1)
}).strict().refine(f=>!f.from||!f.until||Date.parse(f.from)<Date.parse(f.until));
workspace.get('/search',async(req,res)=>{res.set('Cache-Control','no-store').json(await search(res.locals.user.id,req.query))});
workspace.get('/activity',async(req,res)=>{
 const {id:userId,name:actor}=res.locals.user;
 const {projectId,module,from,until,q,page}=activityFilters.parse(req.query);
 const size=20;
 // Scope before search and paging. Developers see only their own status actions
 // on currently assigned defects, without related defect or execution references.
 const entries=await db.$queryRaw<Array<{id:string;createdAt:Date;message:string}>>(Prisma.sql`
  WITH feed AS (
   SELECT a.rowid AS sequence,a.id,a.createdAt,a.projectId,p.code,a.module,a.recordId,a.reference,
    CASE WHEN a.module IS NULL THEN 'Previous activity (details unavailable)'
         WHEN m.role='Developer' THEN substr(a.message,1,instr(a.message || ' of ',' of ')-1)
         ELSE a.message END AS message
   FROM Activity a JOIN Project p ON p.id=a.projectId
   LEFT JOIN ProjectMember m ON m.projectId=p.id AND m.userId=a.userId
   LEFT JOIN Defect d ON a.module='defects' AND d.id=a.recordId AND d.projectId=p.id
   WHERE a.userId=${userId} AND (p.ownerId=a.userId OR m.role='QA Tester'
    OR (m.role='Developer' AND d.assigneeId=a.userId AND instr(a.message,a.reference || ' · ')=1
     AND (instr(a.message,' → In Progress')>0 OR instr(a.message,' → Resolved')>0)))
   ${projectId?Prisma.sql`AND p.id=${projectId}`:Prisma.empty}
   ${module?Prisma.sql`AND a.module=${module}`:Prisma.empty}
   ${from?Prisma.sql`AND a.createdAt>=${new Date(from)}`:Prisma.empty}
   ${until?Prisma.sql`AND a.createdAt<${new Date(until)}`:Prisma.empty}
  )
  SELECT id,createdAt,projectId,code,module,recordId,reference,message FROM feed
  ${q?Prisma.sql`WHERE instr(lower(message),lower(${q}))>0`:Prisma.empty}
  ORDER BY createdAt DESC,sequence DESC LIMIT ${size+1} OFFSET ${(page-1)*size}
 `);
 res.json({data:entries.slice(0,size).map(row=>({...row,actor})),hasMore:entries.length>size});
});
workspace.post('/executions',async(req,res)=>res.status(201).json({data:await execute(res.locals.user.id,req.body,res.locals.images,res.locals.user.name)}));
workspace.get('/executions',async(req,res)=>res.json({data:await listExecutions(res.locals.user.id,filters.parse(req.query))}));
workspace.get('/executions/:id',async(req,res)=>res.json({data:await getExecution(res.locals.user.id,id.parse(req.params.id))}));
workspace.get('/:kind',async(req,res)=>res.json({data:await listRecords(res.locals.user.id,kindSchema.parse(req.params.kind),filters.parse(req.query))}));
workspace.get('/:kind/:id',async(req,res)=>res.json({data:recordShape(await findRecord(db,res.locals.user.id,kindSchema.parse(req.params.kind),id.parse(req.params.id)),res.locals.user.id)}));
workspace.post('/:kind',async(req,res)=>res.status(201).json({data:await saveRecord(res.locals.user.id,kindSchema.parse(req.params.kind),req.body,undefined,res.locals.images)}));
workspace.put('/:kind/:id',async(req,res)=>res.json({data:await saveRecord(res.locals.user.id,kindSchema.parse(req.params.kind),req.body,id.parse(req.params.id),res.locals.images,req.get("If-Match"))}));
workspace.delete('/:kind/:id',async(req,res)=>{await deleteRecord(res.locals.user.id,kindSchema.parse(req.params.kind),id.parse(req.params.id),req.get("If-Match"));res.json({data:null})});
