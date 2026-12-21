import {AssistantAnswer} from './AssistantAnswer';
import {createPortal} from 'react-dom';
import {useEffect,useRef,useState} from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {Send,SquarePen,Sparkles,Maximize2,Minimize2,X} from 'lucide-react';
import {useLocation} from 'react-router-dom';
import {modules,initial,records,type Area,type Selection} from './assistantState';
import {useAnalyzeMutation,errorMessage,type ChatReply} from '../services/api';
import type {Workspace} from '../types/domain';
import {Button} from './ui/button';

const suggestions:Record<Area,string[]>={
 requirements:['Check clarity and logical consistency','Suggest measurable requirements for…'],
 cases:['Review the steps and expected results','Suggest boundary scenarios for…'],
 defects:['Identify missing evidence','Improve this defect report'],
 executions:['Assess release risks from the evidence','Outline a QA plan for…']
};
export function QuickTestAI({w,project,slot}:{w:Workspace;project:string;slot:HTMLSpanElement|null}){
 const location=useLocation(),page=location.pathname.split('/').at(-1)??'';
 const params=new URLSearchParams(location.search);
 const detail=slot?.dataset.aiRecord||params.get('detail')||params.get('history')||params.get('case')||'';
 const [open,show]=useState(false),[wide,expand]=useState(false);
 const [current,set]=useState<Selection>();
 const [turns,update]=useState<ChatReply[]>([]),[text,write]=useState('');
 const [ask,{isLoading,error,reset}]=useAnalyzeMutation();
 const pending=useRef<ReturnType<typeof ask>|null>(null);
 const transcript=useRef<HTMLDivElement>(null),input=useRef<HTMLTextAreaElement>(null);
 const selection=current??initial(w,page,project,detail);
 const {area,source,id,projectId,role,module}=selection;
 const options=records(w,area,projectId);
 const valid=(!projectId||w.records.projects.some(p=>p.id===projectId&&p.role===role))&&(!source||options.some(r=>r.source===source&&r.id===id));
 function stop(){pending.current?.abort();pending.current=null;reset()}
 function start(s:Selection){stop();set(s);update([]);write('')}
 useEffect(()=>()=>{pending.current?.abort();pending.current=null},[]);
 useEffect(()=>{const node=transcript.current;if(node)node.scrollTop=node.scrollHeight},[turns,open]);
 async function send(){
  if(!text.trim()||pending.current||!valid)return;
  const job=ask({area,module,source:source||undefined,id:id||undefined,projectId:projectId||undefined,message:text.trim(),thread:turns.at(-1)?.thread});
  pending.current=job;
  try{
   const reply=await job.unwrap();
   if(pending.current!==job)return;
   update(previous=>[...previous,reply].slice(-12));write('');
  }catch{/* The mutation exposes the error below. */}
  finally{if(pending.current===job)pending.current=null}
 }
 function toggle(value:boolean){
  if(value&&!current)set(initial(w,page,project,detail));
  if(!value){stop();if(!turns.length&&!text)set(undefined)}
  show(value);
 }
 const trigger=<Dialog.Trigger asChild><Button className="ai-trigger" aria-label="QuickTest AI" size="sm"><Sparkles size={17}/><span>QuickTest AI</span></Button></Dialog.Trigger>;
 return <Dialog.Root open={open} onOpenChange={toggle}>
  {slot?createPortal(trigger,slot):trigger}
  <Dialog.Portal><Dialog.Overlay className="dialog-overlay ai-shade"/>
  <Dialog.Content className={'ai-panel'+(wide?' expanded':'')} aria-describedby={undefined}>
   <header><Dialog.Title><Sparkles size={18}/>QuickTest AI</Dialog.Title>
    <button className="icon-button" title="New conversation" aria-label="New conversation" onClick={()=>start(initial(w,page,project,detail))}><SquarePen size={18}/></button>
    <button className="icon-button" aria-label={wide?'Collapse':'Expand'} onClick={()=>expand(!wide)}>{wide?<Minimize2 size={18}/>:<Maximize2 size={18}/>}</button>
    <Dialog.Close className="icon-button" aria-label="Close assistant"><X size={20}/></Dialog.Close>
   </header>
   <div className="ai-fields">
    <select aria-label="Assistant" value={area} onChange={e=>start(initial(w,page,'','',e.target.value as Area))}>
     {Object.entries(modules).map(([key,name])=><option key={key} value={key}>{name} Assistant</option>)}
    </select>
    <select aria-label="Assistant project" value={projectId} onChange={e=>start({area,module,projectId:e.target.value,role:w.records.projects.find(p=>p.id===e.target.value)?.role,source:'',id:''})}>
     <option value="">No project</option>{w.records.projects.filter(p=>p.role!=='Developer'||area==='executions'||area==='defects').map(p=><option key={p.id} value={p.id}>{p.code} — {p.title}</option>)}
    </select>
    {projectId&&<select aria-label="Context to share" value={source?source+id:''} onChange={e=>{
     const item=options.find(r=>r.source+r.id===e.target.value);
     start({...selection,id:item?.id??'',source:item?.source??''});
    }}><option value="">No record shared</option>{options.map(r=><option key={r.source+r.id} value={r.source+r.id}>{r.title}</option>)}</select>}
   </div>
   <div className="transcript" ref={transcript} role="log" aria-label="Conversation" tabIndex={0}>
   {!valid?<p>Context unavailable. Start a new conversation.</p>:turns.length?turns.map((turn,i)=><article key={i}><p className="question">{turn.user}</p><strong>{modules[area]}</strong><AssistantAnswer text={turn.answer}/></article>):<div className="ai-starters">{suggestions[area].map(s=><button key={s} onClick={()=>{write(s.replace('…',' '));input.current?.focus()}}>{s}</button>)}</div>}
   {isLoading&&<p role="status">Thinking…</p>}</div>
   {error&&<p role="alert" className="error-box">{errorMessage(error)}</p>}
   <form onSubmit={e=>{e.preventDefault();void send()}}>
    <textarea ref={input} aria-label="Message QuickTest AI" maxLength={3000} rows={3} placeholder="Message QuickTest AI…" value={text} disabled={isLoading||!valid} onChange={e=>{write(e.target.value);reset()}} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();void send()}}}/>
    <Button type="submit" title="Send message, recent conversation and selected context to external AI" disabled={!valid||isLoading||!text.trim()}><Send size={16}/>{isLoading?'Sending…':error?'Retry':'Send'}</Button>
   </form>
  </Dialog.Content></Dialog.Portal>
 </Dialog.Root>;
}
