import {GlobalSearch} from './GlobalSearch';
import {SearchScope} from './searchScope';
import {QuickTestAI} from './QuickTestAI';
import {AssistantTarget} from './assistantState';
import {useEffect,useRef,useId} from 'react';
import {useState} from 'react';
import {NavLink,Link,Outlet,useLocation} from 'react-router-dom';
import {useDispatch} from 'react-redux';
import {CalendarRange,LayoutDashboard,FolderKanban,FileCheck2,Layers,ClipboardList,ListChecks,Play,Bug,GitBranch,BarChart3,Activity,Users,Settings,User,Menu,ChevronsUpDown,LogOut} from 'lucide-react';
import {workspaceApi,useWorkspaceQuery,useMeQuery,useLogoutMutation,errorMessage} from '../services/api';
import {Button} from './ui/button';
import {Modal} from './ui/dialog';
import {rememberFocus} from '../lib/focus';
import {useToast} from './toastContext';
const navigation=[
 {path:'dashboard',label:'Overview',icon:LayoutDashboard},{path:'projects',label:'Projects',icon:FolderKanban},{path:'plans',label:'QA Plans',icon:CalendarRange},{path:'requirements',label:'Requirements',icon:FileCheck2},{path:'suites',label:'Test suites',icon:Layers},{path:'cases',label:'Test cases',icon:ClipboardList},{path:'steps',label:'Test steps',icon:ListChecks},{path:'executions',label:'Executions',icon:Play},{path:'defects',label:'Defects',icon:Bug},{path:'rtm',label:'Traceability',icon:GitBranch},{path:'reports',label:'Reports',icon:BarChart3},{path:'activity',label:'Activity log',icon:Activity},{path:'users',label:'Project teams',icon:Users}
];
function Nav({onNavigate}:{onNavigate?:()=>void}){return <nav aria-label="Main navigation">{navigation.map((n,i)=><div key={n.path}>{(i===0||i===2||i===11)&&<div className="nav-label">{i===0?'WORKSPACE':i===2?'QUALITY MANAGEMENT':'COLLABORATION'}</div>}<NavLink to={'/app/'+n.path} className={({isActive})=>'nav-item '+(isActive?'active':'')} onClick={onNavigate}><n.icon size={18}/>{n.label}</NavLink></div>)}</nav>}
function Account({name,role,busy,signOut,close}:{name:string;role?:string;busy:boolean;signOut:()=>void;close?:()=>void}){
 const [open,setOpen]=useState(false);
 const root=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null);
 const id=useId();
 useEffect(()=>{
  if(!open)return;
  function outside(e:PointerEvent){if(!root.current?.contains(e.target as Node))setOpen(false)}
  document.addEventListener('pointerdown',outside);
  return ()=>document.removeEventListener('pointerdown',outside);
 },[open]);
 function navigate(){setOpen(false);close?.();requestAnimationFrame(()=>document.getElementById('main-content')?.focus())}
 return <div className="account" ref={root} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setOpen(false)}}
 onKeyDown={e=>{
  if(e.key==='Escape'&&open){e.stopPropagation();e.preventDefault();setOpen(false);trigger.current?.focus()}
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){
   e.preventDefault();setOpen(true);
   const down=e.key==='ArrowDown';
   requestAnimationFrame(()=>{
    const items=Array.from(root.current?.querySelectorAll<HTMLElement>('.account-links a,.account-links button')??[]);
    const index=items.indexOf(document.activeElement as HTMLElement);
    items[index<0?(down?0:items.length-1):(index+(down?1:-1)+items.length)%items.length]?.focus();
   });
  }
 }}>
 <button type="button" className="profile-link" ref={trigger} aria-expanded={open} aria-controls={id} onClick={()=>setOpen(!open)}>
 <span className="avatar" aria-hidden="true">{name.slice(0,2).toUpperCase()}</span>
 <span><strong>{name}</strong>{role&&<small>{role}</small>}</span><ChevronsUpDown size={16}/></button>
 <div id={id} hidden={!open} className="account-links">
 <Link to="/app/profile" onClick={navigate}><User size={16}/>View profile</Link>
 <Link to="/app/settings" onClick={navigate}><Settings size={16}/>Settings</Link>
 <button type="button" disabled={busy} onClick={signOut}><LogOut size={16}/>{busy?'Signing out…':'Sign out'}</button>
 </div></div>;
}
export function Shell(){
 const {data:session}=useMeQuery();
 const {currentData:w,error,isLoading,isFetching,refetch}=useWorkspaceQuery(session?.id??'',{skip:!session,refetchOnFocus:true,pollingInterval:15000}),[logout,{isLoading:loggingOut}]=useLogoutMutation(),[mobile,setMobile]=useState(false),[slot,setSlot]=useState<HTMLSpanElement|null>(null),[scope,setScope]=useState('');
 const location=useLocation(),dispatch=useDispatch(),toast=useToast();


 const current=navigation.find(n=>location.pathname==='/app/'+n.path)?.label??(location.pathname.endsWith('profile')?'Profile':'Settings');
 useEffect(()=>{document.title=current+' | QuickTest Hub'},[current]);
 const selected=location.pathname==='/app/users'?new URLSearchParams(location.search).get('project')??w?.records.projects[0]?.id:scope;
 const account={name:session?.name??'Account',busy:loggingOut,signOut:async()=>{
  try{await logout().unwrap();dispatch(workspaceApi.util.resetApiState())}
  catch(e){toast(errorMessage(e),true)}
 }};
 return <div className="app-shell"><a className="skip-link" href="#main-content">Skip to main content</a><aside className="sidebar"><Link className="brand" to="/app/dashboard"><span className="brand-mark">Q</span>QuickTestHub</Link><Nav/><div className="sidebar-bottom"><Account {...account}/></div></aside>
 <div className="main-shell"><header className="topbar"><div className="breadcrumbs"><button className="icon-button mobile-menu" aria-label="Open navigation" onClick={()=>{rememberFocus();setMobile(true)}}><Menu size={21}/></button><strong className="sr-only">{current}</strong></div><div className="topbar-actions">{w&&!error&&<GlobalSearch key={session?.id+location.key} workspace={w} scope={w.records.projects.find(p=>p.id===selected)?.id??''} refresh={()=>refetch().unwrap()}/>}{w&&!error&&<QuickTestAI key={JSON.stringify([session?.id,w.records.projects.map(p=>p.id+p.role).sort(),w.records.defects.filter(d=>d.assigneeId===w.profile.id).map(d=>d.id).sort()])} w={w} project={selected??""} slot={slot}/>}</div></header><main id="main-content" className="main-content" tabIndex={-1}>{isLoading?<div className="loading-state" role="status"><div className="spinner"/>Loading workspace…</div>:error?<section className="panel"><h1>Workspace unavailable</h1><p className="error-box" role="alert">{errorMessage(error)}</p><div className="actions"><Button onClick={()=>void refetch()}>Retry</Button></div></section>:w?<AssistantTarget.Provider key={session?.id} value={setSlot}>{w.unavailable?.length?<p role="alert">Some data could not be loaded. <Button onClick={()=>void refetch()}>Retry</Button></p>:null}<SearchScope.Provider value={setScope}><Outlet context={{w,isFetching}}/></SearchScope.Provider></AssistantTarget.Provider>:null}</main></div>
 <Modal open={mobile} onClose={()=>setMobile(false)} title="Navigation"><div className="mobile-nav"><Nav onNavigate={()=>setMobile(false)}/><Account {...account} close={()=>setMobile(false)}/></div></Modal></div>;
}
