import {identify} from './references';
import type {Plan} from '../types/domain';
import {createApi,fetchBaseQuery,type BaseQueryFn,type FetchArgs,type FetchBaseQueryError} from '@reduxjs/toolkit/query/react';
import type {Workspace,SaveInput,RunInput,Kind,RecordItem,Execution,Activity} from '../types/domain';
export type SearchHit={kind:Kind|'plans'|'executions';id:string;projectId:string;ref:string;title:string;status:string};
export interface SessionUser {id:string;name:string;email:string}
export function duplicateCase({title,description,preconditions,priority,projectId,suiteId,requirementIds,steps}:RecordItem){
 const base=title.trim().replace(/(?:\s*\(copy\))+$/i,'').slice(0,153).replace(/[\uD800-\uDBFF]$/,'').trimEnd();
 return {title:base?base+' (Copy)':'(Copy)',description,preconditions,priority,projectId,suiteId,status:'Draft',
  requirementIds:[...requirementIds],steps:steps.map(({action,expected})=>({id:crypto.randomUUID(),action,expected}))};
}
export function writableRecord({kind,value:v,sourceCaseId}:SaveInput){
 const common={title:v.title,description:v.description,status:v.status,priority:v.priority};
 if(kind==='projects')return common;
 if(kind==='cases')return {...common,preconditions:v.preconditions,projectId:v.projectId,suiteId:v.suiteId,requirementIds:v.requirementIds,...(sourceCaseId?{sourceCaseId,steps:v.steps?.map(({action,expected})=>({action,expected}))}:{steps:v.steps})};
 if(kind==='defects')return {...common,projectId:v.projectId,caseId:v.caseId,executionId:v.executionId,assigneeId:v.assigneeId,severity:v.severity||null,reproduction:v.reproduction,expectedBehavior:v.expectedBehavior,actualBehavior:v.actualBehavior,environment:v.environment};
 return {...common,projectId:v.projectId};
}
const createHeaders=()=>({'Idempotency-Key':crypto.randomUUID()});
const versionHeaders=(v?:string|number)=>v===undefined?undefined:{'If-Match':JSON.stringify(String(v))};
const refreshAfterSuccess=(_result:unknown,error:FetchBaseQueryError|undefined):'Workspace'[]=>error?[]:['Workspace'];
function withImages(payload:object,files?:File[]){
 if(!files?.length)return payload;
 const form=new FormData();
 form.set('payload',JSON.stringify(payload));
 files.forEach(file=>form.append('images',file));
 return form;
}
const raw=fetchBaseQuery({baseUrl:import.meta.env?.VITE_API_URL||'/api',credentials:'include',timeout:15000});
const baseQuery:BaseQueryFn<string|FetchArgs,unknown,FetchBaseQueryError>=async(args,api,extra)=>{
 const result=await raw(args,api,extra);
 if(result.error?.status===401&&api.endpoint!=='me'&&api.endpoint!=='login')void api.dispatch(workspaceApi.util.upsertQueryData('me',undefined,null));
 return result;
};
export const workspaceApi=createApi({reducerPath:'workspaceApi',baseQuery,tagTypes:['Workspace'],endpoints:build=>({
 analyze:build.mutation<ChatReply,{area:string;module?:string;source?:string;message:string;thread?:string;projectId?:string;id?:string}>({
  query:body=>({url:'/ai/conversation',method:'POST',body,timeout:36000}),transformResponse:(r:{data:ChatReply})=>r.data}),
 me:build.query<SessionUser|null,void>({async queryFn(_arg,_api,_extra,query){const r=await query('/auth/me');if(r.error?.status===401)return {data:null};if(r.error)return {error:r.error};return {data:(r.data as {data:SessionUser}).data}}}),
 login:build.mutation<SessionUser,{email:string;password:string}>({query:body=>({url:'/auth/login',method:'POST',body}),transformResponse:(r:{data:SessionUser})=>r.data}),
 register:build.mutation<SessionUser,{name:string;email:string;password:string}>({query:body=>({url:'/auth/register',method:'POST',body}),transformResponse:(r:{data:SessionUser})=>r.data}),
 logout:build.mutation<void,void>({query:()=>({url:'/auth/logout',method:'POST'})}),
 previewCases:build.mutation<{cases:{row:number;title:string;steps:number;invalid:boolean}[];totalSteps:number;errors:string[];warnings:string[];token?:string},{project:string;csv:File}>({
  query:({project,csv})=>({url:'/case-import/'+project+'/preview',method:'POST',headers:{'Content-Type':'text/csv'},body:csv,timeout:45000})
 }),
 importCases:build.mutation<{refs:string[]},{project:string;csv:File;token:string}>({
  query:({project,csv,token})=>({url:'/case-import/'+project+'/confirm',method:'POST',headers:{'Content-Type':'text/csv',...versionHeaders(token)},body:csv,timeout:45000}),
  invalidatesTags:refreshAfterSuccess
 }),
 search:build.query<{account:string;data:SearchHit[];hasMore:boolean},{account?:string;q:string;projectId?:string;page:number}>({
  query:({q,projectId,page})=>({url:'/search',params:{q,projectId,page}}),keepUnusedDataFor:0,providesTags:['Workspace']
 }),
 activityPage:build.query<{data:(Activity & {actor:string;code:string;module:Kind|'team'|'plans'|'executions'|null;recordId:string|null;reference:string|null})[];hasMore:boolean},{account?:string;params:string}>({
  query:({params})=>'/activity?'+params,providesTags:['Workspace'],keepUnusedDataFor:0
 }),
 workspace:build.query<Workspace,string>({async queryFn(_arg,_api,_extra,query){
  const paths=['projects','requirements','suites','cases','defects','executions','auth/me','plans'];
  const responses=await Promise.all(paths.map(path=>query('/'+path)));
  const failed=responses.find((r,i)=>r.error&&(paths[i]==='projects'||paths[i]==='auth/me'||r.error.status===401||r.error.status===403));
  if(failed?.error)return {error:failed.error};
  const unavailable=paths.filter((_,i)=>responses[i].error);
  const values=responses.map(r=>r.error?[]:(r.data as {data:unknown}).data),user=values[6] as SessionUser;
  if(user.id!==_arg)return {error:{status:401,data:{error:{message:'Account changed. Reload the page.'}}}};
  return {data:identify({version:1,unavailable,plans:values[7] as Plan[],records:{projects:values[0] as RecordItem[],requirements:values[1] as RecordItem[],suites:values[2] as RecordItem[],cases:values[3] as RecordItem[],defects:values[4] as RecordItem[]},executions:values[5] as Execution[],activity:[],notifications:[],profile:{id:user.id,name:user.name,email:user.email,role:'Member'}})};
 },providesTags:['Workspace'],keepUnusedDataFor:0}),
 savePlan:build.mutation<unknown,Plan>({
  query:({id,revision,...body})=>{
   delete body.completion;delete body.number;delete body.ref;delete body.shortRef;
   return {headers:id?versionHeaders(revision):createHeaders(),url:id?'/plans/'+id:'/plans',method:id?'PUT':'POST',body};
  },invalidatesTags:refreshAfterSuccess}),
 planAction:build.mutation<unknown,{id:string;revision?:number;action:'complete'|'delete'}>({
  query:({id,action,revision})=>action==='delete'?{headers:versionHeaders(revision),url:'/plans/'+id,method:'DELETE'}:{headers:versionHeaders(revision),url:'/plans/'+id+'/complete',method:'POST',body:{confirm:true}},invalidatesTags:refreshAfterSuccess}),
 addMember:build.mutation<void,{projectId:string;email:string;role:string}>({
  query:({projectId,...body})=>({url:'/projects/'+projectId+'/members',method:'POST',body}),invalidatesTags:refreshAfterSuccess}),
 removeMember:build.mutation<void,{projectId:string;userId:string}>({
  query:({projectId,userId})=>({url:'/projects/'+projectId+'/members/'+userId,method:'DELETE'}),invalidatesTags:refreshAfterSuccess}),
 advance:build.mutation<void,{id:string;updatedAt:string;status:string;resolution?:string;duplicateOfId?:string;resolutionNotes?:string;verificationNotes?:string;verificationExecutionId?:string;reopeningReason?:string}>({
  query:({id,updatedAt,...body})=>({headers:versionHeaders(updatedAt),url:'/defects/'+id+'/status',method:'PATCH',body}),invalidatesTags:refreshAfterSuccess}),
 save:build.mutation<void,SaveInput>({query:input=>({headers:input.value.id?versionHeaders(input.value.updatedAt):createHeaders(),url:'/'+input.kind+(input.value.id?'/'+encodeURIComponent(input.value.id):''),method:input.value.id?'PUT':'POST',timeout:60000,body:withImages({...writableRecord(input),removeImages:input.removeImages},input.files)}),invalidatesTags:refreshAfterSuccess}),
 remove:build.mutation<void,{kind:Kind;id:string;updatedAt:string}>({query:({kind,id,updatedAt})=>({headers:versionHeaders(updatedAt),url:'/'+kind+'/'+encodeURIComponent(id),method:'DELETE'}),invalidatesTags:refreshAfterSuccess}),
 run:build.mutation<string,RunInput>({query:({files,...payload})=>({url:'/executions',headers:createHeaders(),method:'POST',timeout:60000,body:withImages(payload,files)}),transformResponse:(r:{data:Execution})=>r.data.id,invalidatesTags:refreshAfterSuccess})
})});
export const {useAnalyzeMutation,useSavePlanMutation,usePlanActionMutation,useAddMemberMutation,useRemoveMemberMutation,useAdvanceMutation,useMeQuery,useLoginMutation,useRegisterMutation,useLogoutMutation,useWorkspaceQuery,useSaveMutation,useRemoveMutation,useRunMutation}=workspaceApi;
export function errorMessage(error:unknown):string {
 if(typeof error!=='object'||!error)return 'The operation could not be completed.';
 if('data' in error&&typeof error.data==='object'&&error.data&&'error' in error.data){const detail=error.data.error;if(typeof detail==='object'&&detail&&'message' in detail)return String(detail.message)}
 if('status' in error){if(error.status==='FETCH_ERROR'||error.status==='TIMEOUT_ERROR'||error.status==='PARSING_ERROR')return 'Cannot reach QuickTest Hub. Check the connection and try again.';if(error.status===401)return 'Your session expired. Please sign in again.';if(typeof error.status==='number'&&error.status>=500)return 'QuickTest Hub is unavailable. Please try again.'}
 return 'message' in error?String(error.message):'The operation could not be completed.';
}


export interface ChatReply{thread:string;user:string;answer:string}
