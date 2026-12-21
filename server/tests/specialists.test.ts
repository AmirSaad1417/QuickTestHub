import {test} from 'node:test';
import assert from 'node:assert/strict';
import {localAnswer,redirect,boundaries} from '../src/modules/answers.js';
import {conversation,dialogue,scope} from '../src/modules/conversation.js';

test('direct deliverables respect all twelve cross-specialty pairs and source references',()=>{
 const examples={
  requirements:['Derive a requirement from this test case.','Requirements'],
  cases:['Generate test cases from this requirement.','Test Cases'],
  defects:['Generate a defect report from this failed execution.','Defects'],
  executions:['Analyze the release impact of these defects.','QA Analysis']
 };
 for(const area of scope.options)for(const [target,[question,label]] of Object.entries(examples)){
  assert.equal(redirect(area,question),target===area?undefined:'Please use the '+label+' Assistant for this request.');
 }
 assert.equal(redirect('cases','Review the expected result of this test case.'),undefined);
 assert.equal(redirect('defects','Review the requirement',true),undefined);
 assert.match(redirect('defects','Generate test cases from this defect',true)!,/Test Cases/);
 for(const q of ['Write requirements and generate tests','Do not write requirements','Explain how tests relate to requirements','Review this test case and derive a requirement'])assert.equal(redirect('defects',q),undefined);
});
test('ambiguity, generation, evidence and fact preservation remain explicit prompt contracts',()=>{
 for(const area of scope.options){
  const q='List exactly 3 suggestions. Observed in 4 of 7 attempts.';
  const task=dialogue(area,q,{},conversation('qa',area).state);
  for(const text of ['frequency','requested counts','without verdicts','labeled proposals','placeholders','evidence only','never invent facts'])assert(task.system.toLowerCase().includes(text));
  assert.equal(JSON.parse(task.data).request,q);
 }
});
test('integer BVA preserves outside and inside neighbors and deduplicates',()=>{
 assert.deepEqual(boundaries(-4,3,3),[-5,-4,-3,2,3,4]);
 assert.deepEqual(boundaries(4,5,3),[3,4,5,6]);
 assert.deepEqual(boundaries(0,3,2),[-1,0,3,4]);
 assert.equal(boundaries(9,4,2),undefined);
 assert.match(localAnswer('cases','Three-value BVA for an inclusive integer range of 8 to 16')!,/7, 8, 9, 15, 16, 17/);
});
test('rates have separate denominators and reject contradictory totals',()=>{
 const answer=(q:string)=>localAnswer('executions',q)??'';
 assert.match(answer('100 execution attempts: 70 Passed 15 Failed 10 Blocked 5 Skipped'),/70%.*\n.*82.35%/);
 assert.match(answer('10 initial test cases. 6 initially passed. 4 initially failed. All four failed cases were retested. 3 retests passed. 1 retest failed.'),/60%.*\n.*90%.*\n.*64.29%/);
 assert.match(answer('80 eligible test cases. 50 distinct cases executed. 10 of those cases subsequently retested.'),/62.5%/);
 assert.match(answer('3 requirements, 2 verified'),/66.67%/);
 assert.match(answer('0 eligible cases, 0 distinct cases executed'),/unavailable/);
 assert.match(answer('3 attempts, 1 passed, 1 failed, 1 blocked, 1 skipped'),/Inconsistent/);
 assert.match(answer('6 eligible cases, 2 distinct cases executed, 3 retested'),/Inconsistent/);
 assert.match(answer('20 attempts, 2 blocked, 6 failed and 12 passed'),/60%/);
 assert.match(answer('8 attempts, 2 blocked, 1 skipped'),/missing/);
 assert.match(answer('12 attempts, 3 failed'),/25%/);
 assert.equal(answer('10 cases. Some retested.'),'');
 assert.match(answer('Requirement: less than 3 seconds. Actual: 3000 ms.'),/^FAIL/);
});