import {Prisma} from '@prisma/client';
import {z} from 'zod';
import {db} from '../lib/db.js';
import {reference,searchNumber} from './references.js';

const input=z.object({
 q:z.string().trim().min(1).max(160),projectId:z.uuid().optional(),
 page:z.coerce.number().int().min(1).max(1000000).default(1)
}).strict();
type Module='projects'|'requirements'|'suites'|'cases'|'plans'|'executions'|'defects';
type Hit={kind:Module;id:string;projectId:string;code:string;title:string;status:string;num:bigint|null;score:bigint};

export async function search(userId:string,query:unknown){
 const {q,projectId,page}=input.parse(query);
 const parsed=searchNumber('cases',q);
 const sql=Prisma.sql,size=25;
 // Each branch returns one row per record. Exact references never match incidental text.
 function rank(kind:Module,title:Prisma.Sql,secondary=sql`NULL`,related=Prisma.empty){
  if(parsed){
   const n=searchNumber(kind,q)?.number;
   return sql`CASE WHEN ${n?sql`r.number=${n}`:sql`0`} THEN 0 ${related} END`;
  }
  return sql`CASE
   ${kind==='projects'?sql`WHEN lower(p.code)=lower(${q}) THEN 0`:Prisma.empty}
   WHEN lower(${title})=lower(${q}) THEN 1
   WHEN instr(lower(${title}),lower(${q}))=1 THEN 2
   WHEN instr(lower(${title}),lower(${q}))>0 THEN 3
   WHEN instr(lower(${secondary}),lower(${q}))>0 THEN 4 END`;
 }
 const tc=searchNumber('cases',q)?.number,req=searchNumber('requirements',q)?.number;
 const suite=searchNumber('suites',q)?.number,ex=searchNumber('executions',q)?.number;
 const linkedCase=tc?sql`WHEN EXISTS(SELECT 1 FROM TestCase c WHERE c.id=r.caseId AND c.projectId=p.id AND c.number=${tc}) THEN 5`:Prisma.empty;
 const caseLinks=req?sql`WHEN EXISTS(SELECT 1 FROM "_RequirementToTestCase" l JOIN Requirement a ON a.id=l.A WHERE l.B=r.id AND a.projectId=p.id AND a.number=${req}) THEN 5`
  :suite?sql`WHEN EXISTS(SELECT 1 FROM TestSuite s WHERE s.id=r.suiteId AND s.projectId=p.id AND s.number=${suite}) THEN 5`:Prisma.empty;
 const defectLinks=ex?sql`WHEN EXISTS(SELECT 1 FROM TestExecution e WHERE e.id IN (r.executionId,r.verificationExecutionId) AND e.projectId=p.id AND e.number=${ex}) THEN 5`:linkedCase;
 const rows=await db.$queryRaw<Hit[]>(sql`
  WITH scope AS (
   SELECT p.id,p.code,p.title,p.status,m.role FROM Project p
   LEFT JOIN ProjectMember m ON m.projectId=p.id AND m.userId=${userId}
   WHERE (p.ownerId=${userId} OR m.role IN ('QA Tester','Developer'))
   ${projectId?sql`AND p.id=${projectId}`:Prisma.empty}
   ${parsed?.code?sql`AND p.code=${parsed.code}`:Prisma.empty}
  ), hits(kind,id,projectId,code,title,status,num,score) AS (
   SELECT 'projects',p.id,p.id,p.code,p.title,p.status,NULL,${rank('projects',sql`p.title`,sql`p.code`)} FROM scope p
   UNION ALL SELECT 'requirements',r.id,p.id,p.code,r.title,r.status,r.number,${rank('requirements',sql`r.title`,sql`r.description`)}
    FROM scope p JOIN Requirement r ON r.projectId=p.id
   UNION ALL SELECT 'suites',r.id,p.id,p.code,r.title,r.status,r.number,${rank('suites',sql`r.title`,sql`r.description`)}
    FROM scope p JOIN TestSuite r ON r.projectId=p.id
   UNION ALL SELECT 'cases',r.id,p.id,p.code,r.title,r.status,r.number,${rank('cases',sql`r.title`,sql`r.description`,caseLinks)}
    FROM scope p JOIN TestCase r ON r.projectId=p.id
   UNION ALL SELECT 'plans',r.id,p.id,p.code,r.title,r.status,r.number,${rank('plans',sql`r.title`,sql`r.objectives||char(10)||r.scope`)}
    FROM scope p JOIN QAPlan r ON r.projectId=p.id
   UNION ALL SELECT 'executions',r.id,p.id,p.code,r.caseTitle,r.status,r.number,
    ${rank('executions',sql`r.caseTitle`,sql`coalesce(r.buildVersion,'')||char(10)||coalesce(r.environment,'')||char(10)||coalesce(r.browserDevice,'')||char(10)||r.status`,linkedCase)}
    FROM scope p JOIN TestExecution r ON r.projectId=p.id
   UNION ALL SELECT 'defects',r.id,p.id,p.code,r.title,r.status,r.number,
    ${rank('defects',sql`r.title`,sql`r.description||char(10)||coalesce(r.resolution,'')`,defectLinks)}
    FROM scope p JOIN Defect r ON r.projectId=p.id WHERE p.role IS NOT 'Developer' OR r.assigneeId=${userId}
  )
  SELECT * FROM hits WHERE score IS NOT NULL ORDER BY score,kind,code,num,id LIMIT ${size+1} OFFSET ${(page-1)*size}
 `);
 return {account:userId,hasMore:rows.length>size,data:rows.slice(0,size).map(({kind,id,projectId,code,title,status,num})=>({
  kind,id,projectId,title,status,ref:kind==='projects'?code:reference(kind,Number(num),code)
 }))};
}
