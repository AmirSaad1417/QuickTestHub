import {useEffect,useRef,useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {Search} from 'lucide-react';
import {workspaceApi,type SearchHit} from '../services/api';
import type {Workspace} from '../types/domain';
import {rememberFocus} from '../lib/focus';

const labels={projects:'Projects',requirements:'Requirements',suites:'Test suites',cases:'Test cases',plans:'QA plans',executions:'Executions',defects:'Defects'};
type Props={workspace:Workspace;scope:string;refresh:()=>Promise<Workspace>};

function accessible(w:Workspace,r:SearchHit){
 const project=w.records.projects.find(p=>p.id===r.projectId);
 if(!project)return false;
 if(r.kind==='projects')return project.id===r.id;
 if(r.kind==='defects'&&project.role==='Developer')
  return w.records.defects.some(d=>d.id===r.id&&d.projectId===project.id&&d.assigneeId===w.profile.id);
 const rows=r.kind==='plans'?w.plans:r.kind==='executions'?w.executions:w.records[r.kind];
 return rows?.some(row=>row.id===r.id&&row.projectId===project.id);
}

export function GlobalSearch({workspace:w,scope,refresh}:Props){
 const input=useRef<HTMLInputElement>(null),navigate=useNavigate();
 const [text,setText]=useState(''),[choice,choose]=useState<string>(),[page,setPage]=useState(1);
 const [active,select]=useState(0),[ready,setReady]=useState(''),[notice,setNotice]=useState('');
 const [opening,setOpening]=useState(false);
 const version=useRef(0);
 const projectId=choice??scope;
 const q=text.trim().toLowerCase(),key=JSON.stringify([q,projectId,page]);
 const open=!!q;
 useEffect(()=>{
  function shortcut(e:KeyboardEvent){
   if(!(e.ctrlKey||e.metaKey)||e.key.toLowerCase()!=='k'||e.altKey||e.shiftKey||e.defaultPrevented||document.querySelector('[role="dialog"],[role="alertdialog"]'))return;
   e.preventDefault();input.current?.focus();input.current?.select();
  }
  window.addEventListener('keydown',shortcut);
  return ()=>window.removeEventListener('keydown',shortcut);
 },[]);
 useEffect(()=>{
  if(!open)return;
  const timer=setTimeout(()=>setReady(key),275);
  return ()=>clearTimeout(timer);
 },[key,open]);
 const account=w.profile.id;
 const {currentData,isFetching,isError,refetch}=workspaceApi.useSearchQuery({account,q,page,projectId:projectId||undefined},{
  skip:!open||key!==ready||!!notice,refetchOnMountOrArgChange:true,refetchOnFocus:true,pollingInterval:15000
 });
 const failed=isError||!!currentData&&currentData.account!==account;
 const busy=opening||key!==ready||isFetching;
 const hits=!busy&&!failed&&!notice?currentData?.data.filter(r=>accessible(w,r))??[]:[];
 const index=Math.min(active,hits.length-1);
 useEffect(()=>{
  if(index>=0)document.getElementById('hit-'+index)?.scrollIntoView({block:'nearest'});
 },[index]);
 function reset(){
  version.current++;setOpening(false);select(0);setReady('');setNotice('');
 }
 function clear(){reset();setText('');setPage(1);choose(undefined)}
 async function visit(hit:SearchHit){
  if(opening)return;
  const request=++version.current;
  setOpening(true);
  try{
   const latest=await refresh();
   if(request!==version.current||!input.current)return;
   if(latest.profile.id!==account||!accessible(latest,hit)){
    setNotice('Record unavailable. Search again.');return;
   }
   clear();input.current.focus();rememberFocus();
   navigate('/app/'+hit.kind+(hit.kind==='executions'?'?history=':'?detail=')+hit.id);
  }catch{if(request===version.current)setNotice('Could not open record. Search again.')}
  finally{if(request===version.current)setOpening(false)}
 }
 const message=notice||(busy?'Searching…':failed?'Search unavailable. Try again.':hits.length?'':'No matching records.');
 return <div className="global-search" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))clear()}}
  onKeyDown={e=>{
   if(e.key==='Escape'){clear();input.current?.focus();return}
   if(e.target!==input.current||e.nativeEvent.isComposing||!hits.length)return;
   if(e.key==='Enter'){e.preventDefault();void visit(hits[index])}
   if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();select((index+(e.key==='ArrowDown'?1:-1)+hits.length)%hits.length)}
  }}>
  <Search size={16}/><input ref={input} role="combobox" aria-label="Search workspace" aria-keyshortcuts="Control+k Meta+k" autoComplete="off"
   aria-expanded={open} aria-controls={open?'workspace-hits':undefined} aria-autocomplete="list" aria-activedescendant={index>=0?'hit-'+index:undefined}
   placeholder="Search projects, cases, defects…" maxLength={160} value={text} onChange={e=>{
    const value=e.target.value;
    if(value.trim().toLowerCase()!==q){reset();setPage(1)}
    setText(value);
   }}/>
  {open&&<div className="search-results" onMouseDown={e=>{if(!(e.target as Element).closest('button,select'))e.preventDefault()}}>
   <select aria-label="Search scope" value={projectId} onChange={e=>{reset();choose(e.target.value);setPage(1);input.current?.focus()}}>
    <option value="">All projects</option>{w.records.projects.map(p=><option value={p.id} key={p.id}>{p.code} — {p.title}</option>)}
   </select>
   <div role="status" className={message?'':'sr-only'}>{message||hits.length+' results on page '+page}</div>
   {(notice||failed)&&!busy&&<button onClick={()=>{if(notice)reset();else void refetch();input.current?.focus()}}>Retry</button>}
   <div role="listbox" id="workspace-hits" aria-label="Search results">
    {hits.map((r,i)=><div key={r.kind+r.id} role="option" id={'hit-'+i} aria-selected={index===i} aria-label={[labels[r.kind],r.ref,r.title,r.status].join(', ')}
     onClick={()=>void visit(r)}>
     {hits[i-1]?.kind!==r.kind&&<small>{labels[r.kind]}</small>}
     <strong>{r.ref}</strong> {r.title} <span className="muted">· {r.status}</span>
    </div>)}
   </div>
   {!message&&(page>1||currentData?.hasMore)&&<div className="actions">
    {[-1,1].map(step=><button key={step} disabled={step<0?page===1:!currentData?.hasMore} onClick={()=>{reset();setPage(page+step);input.current?.focus()}}>{step<0?'Previous':'Next'}</button>)}
   </div>}
  </div>}
 </div>;
}
