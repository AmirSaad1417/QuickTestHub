import {type ReactNode,useState,useCallback} from 'react';
import {CheckCircle2,AlertCircle,X} from 'lucide-react';
import {ToastContext} from './toastContext';
export function ToastProvider({children}:{children:ReactNode}){
 const [messages,setMessages]=useState<{id:number;text:string;error:boolean}[]>([]);
 const notify=useCallback((text:string,error=false)=>{const id=Date.now()+Math.random();setMessages(m=>[...m.slice(-3),{id,text,error}]);setTimeout(()=>setMessages(m=>m.filter(t=>t.id!==id)),6000)},[]);
 return <ToastContext.Provider value={notify}>{children}<div className="toast-region" aria-live="polite">{messages.map(m=><div className={'toast '+(m.error?'toast-error':'')} key={m.id} role={m.error?'alert':'status'}>{m.error?<AlertCircle2Fallback/>:<CheckCircle2 size={19}/>}<span>{m.text}</span><button aria-label="Dismiss notification" onClick={()=>setMessages(v=>v.filter(n=>n.id!==m.id))}><X size={16}/></button></div>)}</div></ToastContext.Provider>;
}
function AlertCircle2Fallback(){return <AlertCircle size={19}/>}
// Context access is separated by convention from domain data; it holds only transient notices.

export function Preconditions({text}:{text?:string}){
 return text?<section><h3>Preconditions</h3><p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{text}</p></section>:null;
}

export function Empty({title,children}:{title:string;children?:ReactNode}){return <div className="empty"><div className="empty-symbol">◇</div><h3>{title}</h3><p>{children??'Create your first record to start this workflow.'}</p></div>}
export function Badge({children}:{children:ReactNode}){const text=String(children);return <span className={'badge '+(/^(Pass|Passed|Active|Ready|Resolved|Closed|Satisfied)$/.test(text)?'badge-green':/Fail|Critical|High|Open|Reopened|Issue detected/.test(text)?'badge-red':/Blocked|Draft|Planning|Medium|Needs clarification/.test(text)?'badge-amber':text==='Retest Required'||text==='Incomplete'?'badge-retest':text==='Skipped'?'badge-skipped':'')}>{children}</span>}


