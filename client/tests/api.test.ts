import {test} from 'node:test';
import assert from 'node:assert/strict';
import {configureStore} from '@reduxjs/toolkit';
import {duplicateCase,workspaceApi,writableRecord,errorMessage} from '../src/services/api';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {MemoryRouter} from 'react-router-dom';
import {Executions} from '../src/features/Executions';
import {createSeed,blankRecord} from './fixtures/seed';
test('duplicate drafts allow only design fields and submit steps without stored or temporary keys',()=>{
 const source={...blankRecord('source','Login (Copy)','project'),number:9,preconditions:'Active\nLogged out',ref:'P-TC-009',status:'Ready',suiteId:'suite',executionId:'run',requirementIds:['r1','r2'],steps:[{id:'old',action:'Enter',expected:'Accepted'}]};
 const copy=duplicateCase(source);
 assert.deepEqual(Object.keys(copy).sort(),['description','preconditions','priority','projectId','requirementIds','status','steps','suiteId','title']);
 assert.equal(copy.preconditions,source.preconditions);
 assert.equal(copy.title,'Login (Copy)');assert.equal(copy.status,'Draft');
 assert.notEqual(copy.steps[0].id,'old');
 const payload=writableRecord({kind:'cases',sourceCaseId:source.id,value:copy});
 assert.ok('steps' in payload);assert.deepEqual(payload.steps,[{action:'Enter',expected:'Accepted'}]);
 copy.steps[0].action='Changed';copy.requirementIds.pop();
 assert.equal(source.steps[0].action,'Enter');assert.deepEqual(source.requirementIds,['r1','r2']);
 assert.equal(duplicateCase({...source,title:'A'.repeat(160)}).title,'A'.repeat(153)+' (Copy)');
});
test('API writes only documented fields and preserves ordered steps',()=>{
 const row={...blankRecord('case','Title','project'),suiteId:'suite',requirementIds:['req'],steps:[{id:'b',action:'Second',expected:'B'},{id:'a',action:'First',expected:'A'}]};
 const payload=writableRecord({kind:'cases',value:row});assert.ok(!('id' in payload));assert.ok(!('createdAt' in payload));assert.ok(!('email' in payload));assert.ok('steps' in payload);if('steps' in payload)assert.deepEqual(payload.steps,row.steps);
 assert.deepEqual(Object.keys(writableRecord({kind:'projects',value:row})).sort(),['description','priority','status','title']);
});
test('credentialed API boundary handles sessions, real records and unsuccessful requests',async()=>{
 const NativeRequest=globalThis.Request,originalFetch=globalThis.fetch;
 globalThis.Request=class extends NativeRequest{constructor(input:RequestInfo|URL,init?:RequestInit){super(typeof input==='string'&&input.startsWith('/')?'http://api.test'+input:input,init)}};
 let mode='ok';const calls:{path:string;credentials:string;body:string}[]=[];
 globalThis.fetch=async(input)=>{const req=input as Request,path=new URL(req.url).pathname;calls.push({path,credentials:req.credentials,body:req.method==='GET'?'':await req.text()});
  if(mode==='offline')throw Error('offline');
  if(mode==='expired')return Response.json({error:{message:'Session expired'}},{status:401});
  if(mode==='writeFail'&&req.method!=='GET')return Response.json({error:{message:'Record not found'}},{status:404});
  if(mode==='partial'&&path.endsWith('/cases'))return Response.json({error:{message:'Database unavailable'}},{status:500});
  return Response.json({data:path.endsWith('/auth/me')?{id:'owner-a',name:'Alice',email:'alice@example.test'}:path.endsWith('/projects')?[blankRecord('real-project','Saved project')]:[]});
 };
 const store=configureStore({reducer:{[workspaceApi.reducerPath]:workspaceApi.reducer},middleware:get=>get().concat(workspaceApi.middleware)});
 try{
  const user=await store.dispatch(workspaceApi.endpoints.me.initiate(undefined,{subscribe:false})).unwrap();assert.equal(user?.id,'owner-a');
  const w=await store.dispatch(workspaceApi.endpoints.workspace.initiate('owner-a',{subscribe:false})).unwrap();assert.equal(w.records.projects[0].id,'real-project');assert.equal(w.records.cases.length,0);assert.equal(w.profile.name,'Alice');assert.ok(calls.every(c=>c.credentials==='include'));
  assert.deepEqual(w.unavailable,[]);
  assert.equal(calls.filter(c=>c.path==='/api/activity').length,0);
  await store.dispatch(workspaceApi.endpoints.activityPage.initiate({account:user.id,params:'page=1'},{subscribe:false})).unwrap();
  assert.equal(calls.filter(c=>c.path==='/api/activity').length,1);
  const subscription=store.dispatch(workspaceApi.endpoints.workspace.initiate('owner-a'));await subscription.unwrap();const reads=calls.filter(c=>c.path==='/api/projects'&&!c.body).length;
  mode='writeFail';await assert.rejects(store.dispatch(workspaceApi.endpoints.save.initiate({kind:'projects',value:{...blankRecord('missing','Edit')}})).unwrap(),e=>errorMessage(e)==='Record not found');
  assert.equal(calls.filter(c=>c.path==='/api/projects'&&!c.body).length,reads,'Rejected saves must not reload and unmount the unsaved form');subscription.unsubscribe();
  await assert.rejects(store.dispatch(workspaceApi.endpoints.workspace.initiate('owner-b',{subscribe:false})).unwrap(),e=>errorMessage(e).includes('Account changed'));
  assert.equal(workspaceApi.endpoints.workspace.select('owner-b')(store.getState()).data,undefined);
  mode='partial';
  const partial=await store.dispatch(workspaceApi.endpoints.workspace.initiate('owner-a',{subscribe:false,forceRefetch:true})).unwrap();
  assert.deepEqual(partial.unavailable,['cases']);assert.equal(partial.records.projects.length,1);
  await assert.rejects(store.dispatch(workspaceApi.endpoints.workspace.initiate('owner-b',{subscribe:false,forceRefetch:true})).unwrap());
  mode='ok';
  const recovered=await store.dispatch(workspaceApi.endpoints.workspace.initiate('owner-a',{subscribe:false,forceRefetch:true})).unwrap();
  assert.deepEqual(recovered.unavailable,[]);
  assert.equal(calls.filter(c=>c.path==='/api/activity').length,1);
  mode='offline';await assert.rejects(store.dispatch(workspaceApi.endpoints.me.initiate(undefined,{subscribe:false,forceRefetch:true})).unwrap(),e=>errorMessage(e).includes('Cannot reach'));
  mode='expired';assert.equal(await store.dispatch(workspaceApi.endpoints.me.initiate(undefined,{subscribe:false,forceRefetch:true})).unwrap(),null);
  store.dispatch(workspaceApi.util.resetApiState());assert.equal(workspaceApi.endpoints.workspace.select('owner-a')(store.getState()).data,undefined);
 }finally{store.dispatch(workspaceApi.util.resetApiState());globalThis.fetch=originalFetch;globalThis.Request=NativeRequest}
});

test('execution deep links require steps, including for Draft cases',()=>{
 const w=createSeed(),project=w.records.projects[0];
 project.role='Owner';
 const draft=blankRecord('draft','Empty draft',project.id,'Draft');
 w.records.cases=[draft];
 const render=()=>renderToStaticMarkup(createElement(MemoryRouter,{initialEntries:['/app/executions?case=draft']},createElement(Executions,{w})));
 const empty=render();
 assert.match(empty,/<option[^>]*disabled[^>]*>[^<]*Add test steps before execution./);
 assert.match(empty,/<button[^>]*disabled[^>]*>[^<]*<svg[^]*?Run test/);
 draft.steps=[{id:'step',action:'Open',expected:'Visible'}];
 const valid=render();
 assert.doesNotMatch(valid,/Add test steps before execution/);
 assert.match(valid,/<button(?![^>]*disabled)[^>]*><svg[^]*?Run test/);
});
