import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initial,records} from '../src/components/assistantState';
import type {Workspace} from '../src/types/domain';

const w={profile:{id:'me'},records:{
 projects:[{id:'p',role:'Owner'},{id:'d',role:'Developer'}],
 requirements:[{id:'r',projectId:'p'}],cases:[],suites:[],
 defects:[{id:'a',projectId:'d',assigneeId:'me'},{id:'b',projectId:'d',assigneeId:'other'}]
},plans:[{id:'q',projectId:'p'}],executions:[]} as unknown as Workspace;

test('initial page routing never guesses between projects',()=>{
 for(const page of ['dashboard','rtm','reports','plans','executions'])assert.equal(initial(w,page,'','').area,'executions');
 for(const page of ['cases','steps','suites'])assert.equal(initial(w,page,'','').area,'cases');
 assert.equal(initial(w,'defects','','').area,'defects');
 const s=initial(w,'requirements','','');
 assert.equal(s.area,'requirements');
 assert.equal(s.projectId,'');
 assert.equal(initial(w,'requirements','p','').source,'');
});
test('manual changes drop automatic context and developers only see assigned defects',()=>{
 assert.equal(initial(w,'plans','','q').source,'plans');
 assert.equal(initial(w,'requirements','','r').projectId,'p');
 const changed=initial(w,'requirements','p','r','cases');
 assert.equal(changed.projectId,'');
 assert.equal(changed.id,'');
 assert.deepEqual(records(w,'defects','d').map(x=>x.id),['a']);
 assert.equal(initial(w,'requirements','d','').projectId,'');
});