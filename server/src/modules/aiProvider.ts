import {DatabaseSync} from 'node:sqlite';
import {resolve} from 'node:path';
import {evaluationActive} from './evaluation.js';
import {HttpError} from '../middleware/errors.js';


type Task<T>={system:string;data:string;tokens:number;validate:(raw:string)=>T};
type Provider='gemini'|'groq';
function diagnostic(provider:Provider,status:string,usage?:{promptTokenCount?:number;candidatesTokenCount?:number;totalTokenCount?:number;prompt_tokens?:number;completion_tokens?:number;total_tokens?:number}){
 if(evaluationActive())process.send?.({provider,status});
 if(process.env.NODE_ENV==='test'&&process.env.AI_DIAGNOSTICS!=='true')return;
 const tokens=[usage?.promptTokenCount??usage?.prompt_tokens,usage?.candidatesTokenCount??usage?.completion_tokens,usage?.totalTokenCount??usage?.total_tokens];
 console.info('QuickTest AI',provider,status,...tokens.map(v=>Number.isSafeInteger(v)?v:'-'));
}
const unavailable='AI assistance is temporarily unavailable. Your saved work is unaffected.';
const exhausted='The free AI usage limit has been reached. You can continue using QuickTest Hub manually.';
const limit=(key:string,max:number)=>Math.min(max,Math.max(0,Number(process.env[key]??max)||0));
const busy=new Set<string>();
function reserve(user:string){
 const url=process.env.DATABASE_URL;
 if(!url?.startsWith('file:'))throw new HttpError(503,unavailable);
 // Keep the counter on the same persistent volume without migrating user records.
 const path=resolve('prisma',url.slice(5).split('?')[0])+'.ai-quota.sqlite';
 const db=new DatabaseSync(path,{timeout:1000});
 try{
  db.exec('CREATE TABLE IF NOT EXISTS attempts(day TEXT, account TEXT, total INTEGER, PRIMARY KEY(day,account)); BEGIN IMMEDIATE');
  const day=new Date().toISOString().slice(0,10);
  db.prepare('DELETE FROM attempts WHERE day < ?').run(day);
  const row=db.prepare('SELECT COALESCE(SUM(total),0) AS used, COALESCE(SUM(total) FILTER (WHERE account=?),0) AS personal FROM attempts WHERE day=?').get(user,day)!;
  if(Number(row.personal)>=limit('AI_DAILY_USER_LIMIT',10)||Number(row.used)>=limit('AI_DAILY_GLOBAL_LIMIT',50))throw new HttpError(429,exhausted);
  db.prepare('INSERT INTO attempts VALUES (?,?,1) ON CONFLICT(day,account) DO UPDATE SET total=total+1').run(day,user);
  db.exec('COMMIT');
 }finally{db.close()}
}
function config(provider:Provider){
 const e=process.env,p=provider.toUpperCase(),key=e[p+'_API_KEY'],model=e[p+'_MODEL'];
 if(e.AI_ENABLED!=='true'||e.AI_FREE_ONLY!=='true'||e[p+'_FREE_CONFIRMED']!=='true'||!key||
 model!==(provider==='gemini'?'gemini-3.1-flash-lite':'openai/gpt-oss-20b'))return;
 return {key,model};
}
async function call<T>(provider:Provider,task:Task<T>,signal:AbortSignal,settings:{key:string;model:string}){
 const {key,model}=settings,g=provider==='gemini',tokens=Math.min(limit('AI_MAX_OUTPUT_TOKENS',4096),task.tokens);
 const url=g?'https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent':'https://api.groq.com/openai/v1/chat/completions';
 const body=g?{systemInstruction:{parts:[{text:task.system}]},contents:[{parts:[{text:task.data}]}],generationConfig:{temperature:0.2,maxOutputTokens:tokens}}:
 {model,reasoning_effort:'low',messages:[{role:'system',content:task.system},{role:'user',content:task.data}],max_completion_tokens:tokens};
 const response=await fetch(url,{method:'POST',redirect:'error',signal,headers:{'content-type':'application/json',...(g?{'x-goog-api-key':key}:{authorization:'Bearer '+key})},body:JSON.stringify(body)});
 if(!response.ok){
  diagnostic(provider,'HTTP '+response.status);
  if(response.status===429||response.status===408||response.status>=500)throw new Error(String(response.status));
  throw new HttpError(503,unavailable);
 }
 const d=await response.json().catch(()=>{diagnostic(provider,'parse');throw new Error('Invalid response')}),candidate=d.candidates?.[0],choice=d.choices?.[0];
 if(d.promptFeedback?.blockReason||choice?.message?.refusal||choice?.finish_reason==='content_filter'||candidate?.finishReason&&!['STOP','MAX_TOKENS'].includes(candidate.finishReason))throw new HttpError(422,'This request was declined. Review the selected QA content.');
 if(candidate?.finishReason==='MAX_TOKENS'||choice?.finish_reason==='length'){diagnostic(provider,'truncated');throw new HttpError(502,'The reply exceeded the available length. Try a smaller request.')}
 const parts=candidate?.content?.parts;
 const raw=g?Array.isArray(parts)?parts.filter((part:{thought?:boolean})=>part&&!part.thought).map((part:{text?:string})=>typeof part.text==='string'?part.text:'').join(''):undefined:choice?.message?.content;
 if(typeof raw!=='string'||!raw.trim()||raw.length>32000){
  diagnostic(provider,typeof raw!=='string'?'extraction':!raw.trim()?'empty':'length');
  throw new Error('Invalid output');
 }
 let result:T;
 try{result=task.validate(raw)}catch(error){
  diagnostic(provider,error instanceof HttpError?'privacy':'internal');
  throw new HttpError(502,'This reply could not be displayed safely. Try again.');
 }
 diagnostic(provider,'validated',g?d.usageMetadata:d.usage);
 return result;
}
export async function assist<T>(user:string,task:Task<T>,authorize:()=>Promise<void>,cancel?:AbortSignal){
 if(busy.has(user))throw new HttpError(409,'An AI request is already running.');
 const providers=(['gemini','groq'] as const).filter(p=>config(p)&&(p==='gemini'?process.env.AI_PRIMARY_PROVIDER==='gemini':process.env.AI_FALLBACK_PROVIDER==='groq'));
 if(!providers.length){
  diagnostic('gemini','no eligible provider: check enablement, free confirmations, model and key');
  throw new HttpError(503,'QuickTest AI is not configured. Contact the project administrator.');
 }
 busy.add(user);
 const end=Date.now()+limit('AI_REQUEST_TIMEOUT_MS',30000);
 try{
  for(const provider of providers){
   const settings=config(provider);
   if(!settings||cancel?.aborted)break;
   await authorize();
   const remaining=end-Date.now();
   if(cancel?.aborted||remaining<=0)break;
   reserve(user);
   let result;
   try{
    const timeout=AbortSignal.timeout(providers.length>1&&provider==='gemini'?Math.ceil(remaining*0.65):remaining);
    result=await call(provider,task,cancel?AbortSignal.any([cancel,timeout]):timeout,settings);

   }catch(e){
    if(cancel?.aborted)break;
    diagnostic(provider,e instanceof HttpError?'rejected '+e.status:e instanceof Error&&e.name==='TimeoutError'?'timeout':'transport or invalid response');
    if(e instanceof HttpError)throw e;
    if(e instanceof Error&&e.message==='429'&&provider===providers.at(-1))throw new HttpError(429,exhausted);
    continue;
   }
   await authorize();
   if(cancel?.aborted)break;
   return result;
  }
  throw new HttpError(503,unavailable);
 }finally{busy.delete(user)}
}
