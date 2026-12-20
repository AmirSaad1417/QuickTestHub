import type {Identified} from '../services/references';
export interface Attachment {id:string;name:string;mime:string;size:number}
export interface Member {id:string;name:string;email:string;role:'Owner'|'QA Tester'|'Developer'}
export const canTest=(p?:RecordItem)=>p?.role==='Owner'||p?.role==='QA Tester';
export const kinds=['projects','requirements','suites','cases','defects'] as const;
export type Kind=typeof kinds[number];
export type Outcome='Pass'|'Fail'|'Blocked'|'Skip';
export interface Step { id:string; action:string; expected:string }
export const resolutions=['Fixed','Duplicate','Not a Bug','Cannot Reproduce',"Won't Fix"] as const;
export type Resolution=typeof resolutions[number];
export interface Cycle {
 resolution?:Resolution;duplicateOfId?:string;resolvedBy?:string;resolvedById?:string|null;reviewedBy?:string;reopenedBy?:string;
 resolutionNotes?:string; resolvedAt?:string; verificationNotes?:string; verifiedAt?:string;
 verificationExecutionId?:string; reopeningReason?:string; reopenedAt?:string;
}
export interface RecordItem extends Cycle,Identified {
 preconditions?:string;
 code?:string; number?:number;
 severity?:string; reproduction?:string; expectedBehavior?:string; actualBehavior?:string; environment?:string; history?:string;

 attachments?:Attachment[];
 members?:Member[]; assigneeId?:string;
 id:string; title:string; description:string; status:string; priority:string;
 projectId:string; suiteId:string; requirementIds:string[]; steps:Step[];
 email:string; role:string; createdAt:string; updatedAt:string;
 executionId:string; caseId:string;
}
export interface StepResult extends Step { outcome:Outcome; actual:string }
export interface ExecutionInfo {buildVersion?:string;environment?:string;browserDevice?:string}
export function contextText(info:ExecutionInfo){
 const {buildVersion,environment,browserDevice}=info;
 return [buildVersion&&'Build: '+buildVersion,environment&&'Environment: '+environment,browserDevice&&'Browser / Device: '+browserDevice].filter(Boolean).join(' · ');
}
export interface Execution extends Identified,ExecutionInfo {
 testerName?:string;
 preconditions?:string;
 number?:number;
 attachments?:Attachment[];
 id:string; caseId:string; projectId:string; caseTitle:string; requirementIds:string[];
 status:Outcome; results:StepResult[]; notes:string; createdAt:string;
}
export interface Activity { id:string; message:string; createdAt:string }
export interface Notice extends Activity { read:boolean }
export interface Workspace {
 unavailable?:string[]; plans?:Plan[]; version:1; records:Record<Kind,RecordItem[]>; executions:Execution[];
 activity:Activity[]; notifications:Notice[]; profile:{id?:string;name:string;email:string;role:string};
}
export interface SaveInput { sourceCaseId?:string; files?:File[];removeImages?:string[]; kind:Kind; value:Partial<RecordItem> & {title:string} }
export interface RunInput extends ExecutionInfo { presentedPreconditions?:string; caseUpdatedAt?:string; files?:File[]; caseId:string; results:StepResult[]; notes:string; defect?:{environment?:string;severity?:string;title:string;description:string;priority:string} }
export interface StoragePort { getItem(key:string):string|null; setItem(key:string,value:string):void }

export interface PlanCompletion {
 completedAt:string;
 suites:Pick<RecordItem,'id'|'title'|'ref'|'shortRef'>[];
 cases:Pick<RecordItem,'id'|'title'|'ref'|'shortRef'|'status'|'suiteId'>[];
 executions:(Pick<Execution,'id'|'caseId'|'caseTitle'|'createdAt'|'status'|'ref'|'shortRef'>&{needsRetest:boolean})[];
 defects:Pick<RecordItem,'id'|'title'|'ref'|'shortRef'|'status'|'severity'|'priority'>[];
}
export interface Plan extends Identified {
 completion?:PlanCompletion|null;
 revision?:number; number?:number;
 id:string;projectId:string;title:string;status:'Draft'|'Active'|'Completed';
 objectives:string;scope:string;exclusions:string;strategy:string;entryCriteria:string;
 exitCriteria:string;risks:string;startDate:string|null;endDate:string|null;suiteIds:string[];
}
