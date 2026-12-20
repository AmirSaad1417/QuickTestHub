import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {MemoryRouter} from 'react-router-dom';
import {DataTable} from '../src/components/DataTable';
import {caseOrder} from '../src/services/references';
import {Steps} from '../src/features/Utilities';
import {Segments} from '../src/features/Quality';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {quality,decisions,suites} from '../src/services/quality';
import type {Workspace,Execution,RecordItem} from '../src/types/domain';

const step={action:'Check',expected:'OK',id:'1'};
function fixture(size:number){
 const cases=Array.from({length:size},(_,i)=>({id:String(i),status:'Ready',projectId:'p',suiteId:'suite',steps:[step],requirementIds:[]}));
 return {records:{cases,projects:[{id:'p',role:'Owner'}],requirements:[],defects:[],suites:[]},executions:[],profile:{id:'user'}} as unknown as Workspace;
}
function run(i:number,status='Pass',day=1){
 return {id:'run'+i,projectId:'p',createdAt:'2026-01-0'+day+'T00:00:00Z',caseId:String(i),status,requirementIds:[String(i)],results:[step]} as Execution;
}
test('current distribution reconciles across attempts, revisions and Drafts',()=>{
 const w=fixture(101);
 w.records.cases[100].status='Deprecated';
 w.records.cases[85].status='Draft';
 for(let i=0;i<101;i++){
  if(i>=85&&i<95)continue;
  w.executions.push(run(i,i<65?'Pass':i<75?'Fail':i<80?'Blocked':'Skip',i===0?1:2));
  if(i>=95)w.records.cases[i].preconditions='Changed';
 }
 w.executions.push(run(0,'Pass',3));
 const q=quality(w);
 assert.deepEqual(q.counts,[65,10,5,5,10,5]);assert.equal(q.total,100);assert.equal(q.executed,90);
 assert.deepEqual(q.trend.map(p=>p.count),[1,90]);assert.deepEqual(suites(w).get('suite'),q.counts);
 assert.deepEqual(quality(w,'other').trend,[]);
});
test('requirement percentages aggregate based on record counts',()=>{
 const w=fixture(8);
 for(let i=0;i<10;i++){
  w.records.requirements.push({projectId:'p',id:String(i)} as RecordItem);
  if(i<8)w.records.cases[i].requirementIds=[String(i)];
  if(i<6)w.executions.push(run(i,i<2?'Pass':'Fail'));
 }
 assert.deepEqual(quality(w).coverage.map(c=>c.text),['80%','60%','20%']);
 w.records.requirements.push({id:'extra',projectId:'p2',number:1} as RecordItem);
 assert.equal(quality(w).coverage[0].text,'73%');assert.equal(quality(w,'p').coverage[0].text,'80%');
});
test('closed decisions, evidence, awaiting review, reopenings and assigned scope',()=>{
 const w=fixture(12);
 for(let i=0;i<12;i++){
  w.executions.push(run(i,'Pass',2));
  w.records.defects.push({id:'d'+i,projectId:'p',status:i===0?'Reopened':i===1?'Resolved':'Open',severity:i<2?'Critical':i<7?'High':i<10?'Medium':'Low'} as RecordItem);
 }
 for(let i=0;i<20;i++)w.records.defects.push({id:'c'+i,projectId:'p',caseId:String(i),status:'Closed',resolution:i<12?'Fixed':i<15?'Duplicate':i<17?'Not a Bug':i<19?'Cannot Reproduce':"Won't Fix",verificationExecutionId:'run'+i,resolvedAt:'2026-01-01',verifiedAt:'2026-01-03'} as RecordItem);
 const d=decisions(w);
 assert.deepEqual(d.severity,[2,5,3,2,0]);assert.deepEqual(d.resolutions,[12,3,2,2,1,0]);
 assert.equal(d.verified,12);assert.equal(d.awaiting,1);assert.equal(d.reopened,1);
 w.executions.pop();assert.equal(decisions(w).verified,11);
 w.records.defects.push({id:'legacy',projectId:'p',status:'Closed'} as RecordItem);
 assert.equal(decisions(w).resolutions[5],1);
 w.records.projects[0].role='Developer';w.records.defects[0].assigneeId='user';
 assert.equal(decisions(w).open.length,1);assert.equal(decisions(w).closed.length,0);
});
test('empty, one case and uniform outcomes',()=>{
 const w=fixture(1);
 assert.equal(quality(w).coverage[0].text,'—');assert.equal(quality(fixture(0)).total,0);
 for(const status of ['Pass','Fail']){
  w.executions=[run(0,status)];
  assert.equal(quality(w).counts[status==='Pass'?0:1],1);assert.equal(quality(w).trend.length,1);
 }
});

test('case summaries and filtered table counts use singular only for one',()=>{
 const data=[{title:'Login'},{title:'Logout'}];
 for(const [query,count] of [['missing',0],['login',1],['log',2]] as const){
  const table=createElement(DataTable<{title:string}>,{data,columns:[{accessorKey:'title'}],label:'test cases',singular:'test case'});
  const markup=renderToStaticMarkup(createElement(MemoryRouter,{initialEntries:['/?q='+query]},table));
  const noun=count===1?'case':'cases';
  assert.ok(markup.includes('>'+count+' test '+noun+'<'));
  if(count)assert.ok(renderToStaticMarkup(createElement(Segments,{counts:[count]})).includes('>'+count+' '+noun+'<'));
 }
});

test('case order uses project codes and permanent numbers, including gaps and four digits',()=>{
 const projects=[{id:'a',code:'ZZ'},{id:'b',code:'AA'}] as RecordItem[];
 const rows=[1000,10,999,9,100,99].map(number=>({projectId:'a',number} as RecordItem));
 rows.push({projectId:'b',number:10} as RecordItem);
 assert.deepEqual(rows.sort(caseOrder(projects)).map(c=>c.projectId+c.number),['b10','a9','a10','a99','a100','a999','a1000']);
});

test('step groups keep equal titles independent, paginate whole cases and count all filtered steps',()=>{
 const w=fixture(6);
 w.records.cases.forEach((c,i)=>{
  c.title='Same title';c.number=6-i;c.ref='P-TC-00'+c.number;c.shortRef='TC-00'+c.number;
  if(i===4)c.steps=[];
  if(i===5)c.steps=Array.from({length:200},(_,k)=>({...step,id:String(k),action:'Action '+(k+1)}));
 });
 const render=(q:string)=>renderToStaticMarkup(createElement(MemoryRouter,{initialEntries:['/?q='+q]},createElement(Steps,{w})));
 const all=render('');
 assert.match(all,/6 test cases · 204 steps · 1 case without steps/);
 assert.equal((all.match(/<h2 /g)??[]).length,5);
 assert.match(all,/Action 200/);
 assert.match(all,/No test steps added/);
 assert.doesNotMatch(all,/P-TC-006/);
 assert.match(render('Action%20200'),/1 test case · 200 steps/);
 assert.match(render('tc-6'),/1 test case · 1 step/);
 assert.match(render('unknown'),/0 test cases · 0 steps/);
});
