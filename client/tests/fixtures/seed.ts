import type {Workspace,RecordItem} from '../../src/types/domain';
export function blankRecord(id:string,title:string,projectId='',status='Active'):RecordItem {
 return {id,title,projectId,status,description:'',priority:'Medium',suiteId:'',requirementIds:[],steps:[],email:'',role:'Tester',createdAt:'2026-11-01T09:00:00.000Z',updatedAt:'2026-11-01T09:00:00.000Z',executionId:'',caseId:''};
}
export function createSeed():Workspace {
 return {version:1,records:{projects:[blankRecord('p-mobile','Other project')],requirements:[],suites:[],cases:[],defects:[]},executions:[],activity:[],notifications:[],profile:{name:'Tester',email:'tester@example.test',role:'Member'}};
}
