import {HttpError} from '../middleware/errors.js';
import {z} from 'zod';
export const kindSchema=z.enum(['projects','requirements','suites','cases','defects']);
export type Kind=z.infer<typeof kindSchema>;
export const statuses={projects:['Planning','Active','Completed','Archived'],requirements:['Draft','Active','Approved','Deprecated'],suites:['Draft','Active','Archived'],cases:['Draft','Ready','Deprecated'],defects:['Open','In Progress','Resolved','Closed','Reopened']} as const;
export const step=z.object({id:z.string().min(1).max(100).optional(),action:z.string().trim().min(1).max(5000),expected:z.string().trim().min(1).max(5000)}).strict();
export const input=z.object({preconditions:z.string().trim().max(20000).nullable().optional(),sourceCaseId:z.uuid().optional(),severity:z.enum(['Critical','High','Medium','Low']).nullable().optional(),reproduction:z.string().trim().max(20000).optional(),expectedBehavior:z.string().trim().max(20000).optional(),actualBehavior:z.string().trim().max(20000).optional(),environment:z.string().trim().max(20000).optional(),removeImages:z.array(z.uuid()).max(5).optional(),assigneeId:z.string().max(100).nullable().optional(),title:z.string().trim().min(1).max(160),description:z.string().max(20000).optional(),status:z.string().max(40).optional(),priority:z.enum(['Low','Medium','High','Critical']).optional(),projectId:z.string().min(1).max(100).optional(),suiteId:z.string().max(100).nullable().optional(),requirementIds:z.array(z.string().min(1).max(100)).max(200).optional(),steps:z.array(step).max(200).optional(),caseId:z.string().max(100).nullable().optional(),executionId:z.string().max(100).nullable().optional()}).strict();
export const outcome=z.enum(['Pass','Fail','Blocked','Skip']);
const contextText=z.string().trim().max(160).regex(/^[^\r\n\u2028\u2029]*$/,'Use a single line.').transform(value=>value||undefined);
export const runInput=z.object({
 buildVersion:contextText.optional(),browserDevice:contextText.optional(),
 environment:contextText.refine(v=>v?.toLowerCase()!=='other','Enter a custom environment.').optional(),
 presentedPreconditions:z.string().max(20000).optional(),caseUpdatedAt:z.iso.datetime(),caseId:z.string().min(1),notes:z.string().max(20000).default(''),results:z.array(step.extend({id:z.string().min(1),outcome,actual:z.string().max(10000).default('')})).min(1).max(200),defect:z.object({environment:z.string().trim().max(5000).optional(),severity:z.enum(['Critical','High','Medium','Low']).optional(),title:z.string().trim().min(1).max(160),description:z.string().max(20000).default(''),priority:z.enum(['Low','Medium','High','Critical']).default('Medium')}).strict().optional()}).strict();
export const filters=z.object({projectId:z.string().optional(),caseId:z.string().optional(),status:z.string().optional(),q:z.string().max(160).optional()}).strict();

type Instruction={action:string;expected:string};
export function sameDesign(tc:{steps:Instruction[];preconditions:string|null},run:{results:Instruction[];preconditions?:string|null}){
 const lines=(s?:string|null)=>(s??'').replace(/\r\n?/g,'\n');
 return tc.steps.length>0&&tc.steps.length===run.results.length&&lines(tc.preconditions)===lines(run.preconditions)
  &&tc.steps.every((step,i)=>lines(step.action)===lines(run.results[i].action)&&lines(step.expected)===lines(run.results[i].expected));
}
export function checkVersion(tag:string|undefined, current:Date|number){
 const version=current instanceof Date?current.toISOString():String(current);
 if(tag!=='"'+version+'"')throw new HttpError(409,"This record has changed or is out of date. Refresh and try again.");
}
