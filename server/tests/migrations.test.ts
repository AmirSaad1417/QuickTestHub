import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cp,mkdtemp,mkdir,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';

test('additive migrations preserve legacy records and execution evidence',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'qth-upgrade-'));
 const schema=join(dir,'schema.prisma'),migrations=join(dir,'migrations'),file=join(dir,'legacy.db');
 const env={...process.env,DATABASE_URL:'file:'+file.replaceAll('\\','/')};
 const migrate=()=>execFileSync(process.execPath,[resolve('node_modules/prisma/build/index.js'),'migrate','deploy','--schema',schema],{env,stdio:'pipe'});
 let db:DatabaseSync|undefined;
 try{
  await mkdir(migrations);
  await writeFile(schema,await readFile('prisma/schema.prisma','utf8'));
  await cp('prisma/migrations/202611090001_init',join(migrations,'202611090001_init'),{recursive:true});
  await cp('prisma/migrations/migration_lock.toml',join(migrations,'migration_lock.toml'));
  new DatabaseSync(file).close();
  migrate();
  db=new DatabaseSync(file);db.exec('PRAGMA foreign_keys=ON');
  const insert=(table:string,row:Record<string,string>)=>{
   const keys=Object.keys(row);
   db!.prepare(`INSERT INTO "${table}" (${keys.map(k=>'"'+k+'"').join(',')}) VALUES (${keys.map(()=>'?').join(',')})`).run(...Object.values(row));
  };
  const date='2026-11-09T00:00:00.000Z';
  insert('User',{id:'owner',name:'Synthetic owner',email:'owner@example.test',passwordHash:'synthetic-only',updatedAt:date});
  insert('Project',{id:'project',ownerId:'owner',title:'Legacy project',updatedAt:date});
  insert('Requirement',{id:'requirement',projectId:'project',title:'Legacy requirement',updatedAt:date});
  insert('TestCase',{id:'case',projectId:'project',title:'Legacy case',updatedAt:date});
  insert('TestStep',{id:'step',caseId:'case',position:'0',action:'Submit',expected:'Accepted'});
  insert('TestExecution',{id:'run',caseId:'case',projectId:'project',caseTitle:'Original title',requirementIds:'["requirement"]',status:'Fail',createdAt:date});
  insert('ExecutionStepResult',{id:'result',executionId:'run',stepId:'step',position:'0',action:'Original action',expected:'Accepted',actual:'Rejected',outcome:'Fail'});
  insert('Defect',{id:'defect',projectId:'project',caseId:'case',executionId:'run',title:'Legacy issue',status:'Resolved',updatedAt:date});
  insert('Project',{id:'second',ownerId:'owner',title:'Legacy plan',updatedAt:date});
  for(const [id,projectId,createdAt] of [['z','project',date],['a','project',date],['independent','second',date],['early','project','2020-01-01T00:00:00.000Z']]){
   insert('TestSuite',{id,projectId,title:'Suite',updatedAt:date,createdAt});
  }
  const tables=['User','Project','Requirement','TestSuite','TestCase','TestStep','TestExecution','ExecutionStepResult','Defect'];
  const before=tables.map(table=>({table,rows:db!.prepare(`SELECT * FROM "${table}"`).all()}));
  db.close();db=undefined;
  for(const name of ['202612150001_project_team','202612150002_qa_plans','202612150003_evidence','202612150004_defect_lifecycle','202612170001_activity_scope_plan_revision']){
   await cp(join('prisma/migrations',name),join(migrations,name),{recursive:true});
  }
  migrate();
  db=new DatabaseSync(file);
  insert('QAPlan',{id:'plan',projectId:'project',title:'Legacy plan',status:'Completed',objectives:'Review',scope:'UI',exclusions:'',strategy:'Manual',entryCriteria:'',exitCriteria:'',risks:''});
  insert('_QAPlanToTestSuite',{A:'plan',B:'a'});
  insert('Attachment',{id:'image',executionId:'run',name:'sample.png',mime:'image/png',size:'3'});
  for(const table of ['QAPlan','_QAPlanToTestSuite','Attachment'])before.push({table,rows:db.prepare('SELECT * FROM "'+table+'"').all()});
  db.close();db=undefined;
  await cp('prisma/migrations',migrations,{recursive:true});
  migrate();
  db=new DatabaseSync(file,{readOnly:true});
  for(const {table,rows} of before){
   const columns=Object.keys(rows[0]).map(key=>'"'+key+'"').join(',');
   assert.deepEqual(db.prepare(`SELECT ${columns} FROM "${table}"`).all(),rows,table+' must retain legacy values');
  }
  assert.deepEqual(db.prepare('SELECT code FROM Project ORDER BY code').all().map(r=>r.code),['LP','LP2']);
  assert.deepEqual(db.prepare('SELECT number FROM TestSuite ORDER BY id').all().map(r=>r.number),[2,1,1,3]);
  assert.equal(db.prepare("SELECT value FROM RecordSequence WHERE projectId='project' AND kind='TS'").get()!.value,3);
  assert.equal(db.prepare('SELECT severity, verifiedAt, verificationExecutionId FROM Defect').get()!.severity,null);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  assert.equal(Object.values(db.prepare('PRAGMA integrity_check').get()!)[0],'ok');
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM _prisma_migrations WHERE finished_at IS NOT NULL').get()!.count,14);
  assert.equal(db.prepare('SELECT resolution FROM Defect').get()!.resolution,null);
  assert.equal(db.prepare('SELECT count(*) n FROM TestExecution WHERE buildVersion IS NOT NULL OR environment IS NOT NULL OR browserDevice IS NOT NULL').get()!.n,0);
  assert.equal(db.prepare('SELECT completion FROM QAPlan').get()!.completion,null);
  assert.equal(db.prepare('SELECT testerName FROM TestExecution').get()!.testerName,null);
  for(const table of ['TestCase','TestExecution']){
   assert.equal(db.prepare('SELECT count(*) n FROM '+table+' WHERE preconditions IS NOT NULL').get()!.n,0);
  }
 }finally{db?.close();await rm(dir,{recursive:true,force:true});}
});
