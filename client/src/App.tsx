import {RequireSession} from './components/RequireSession';
import {Routes,Route,Navigate,useOutletContext,Link} from 'react-router-dom';
import {kinds,type Workspace,type Kind} from './types/domain';
import {Shell} from './components/Shell';
import {lazy,Suspense} from 'react';
import {Button} from './components/ui/button';
const Activity=lazy(()=>import('./features/Utilities').then(m=>({default:m.Activity})));
const Profile=lazy(()=>import('./features/Utilities').then(m=>({default:m.Profile})));
const Settings=lazy(()=>import('./features/Utilities').then(m=>({default:m.Settings})));
const Steps=lazy(()=>import('./features/Utilities').then(m=>({default:m.Steps})));
const Plans=lazy(()=>import('./features/Plans').then(m=>({default:m.Plans})));
const Teams=lazy(()=>import('./features/Teams').then(m=>({default:m.Teams})));
const EntityPage=lazy(()=>import('./features/EntityPage').then(m=>({default:m.EntityPage})));
const Executions=lazy(()=>import('./features/Executions').then(m=>({default:m.Executions})));
const Auth=lazy(()=>import('./features/Auth').then(m=>({default:m.Auth})));
const Overview=lazy(()=>import('./features/Overview').then(m=>({default:m.Overview})));
const Traceability=lazy(()=>import('./features/Overview').then(m=>({default:m.Traceability})));
function Page({view}:{view:string}){
 const {w,isFetching}=useOutletContext<{w:Workspace;isFetching:boolean}>();
 // Avoid partial totals and edits against missing related records.
 const dependencies:Record<string,string[]>={
  profile:[],settings:[],users:[],projects:[],activity:[],
  requirements:['requirements'],suites:['suites','cases','executions'],steps:['cases'],
  cases:['cases','suites','requirements'],executions:['cases','executions'],
  defects:['defects','executions','cases'],dashboard:['requirements','cases','executions','defects'],
  rtm:['cases','requirements','executions','defects'],
 };
 const missing=w.unavailable?.some(path=>dependencies[view]?.includes(path)??true);
 if(missing)return <p>This page needs the missing data. Retry loading it above.</p>;
 if(kinds.some(kind=>kind===view))return <EntityPage key={view} kind={view as Kind} w={w} loading={isFetching}/>;
 switch(view){
 case 'plans':return <Plans w={w}/>;
 case 'dashboard':return <Overview w={w}/>;
 case 'reports':return <Overview w={w} reports/>;
 case 'rtm':return <Traceability w={w}/>;
 case 'executions':return <Executions w={w}/>;
 case 'users':return <Teams w={w}/>;
 case 'activity':return <Activity w={w}/>;
 case 'assistant':return <Navigate to="/app/dashboard" replace/>;
 case 'profile':return <Profile w={w}/>;
 case 'settings':return <Settings/>;
 case 'steps':return <Steps w={w}/>;
 default:return null;
 }
}
export default function App(){return <Suspense fallback={<div className="loading-state" role="status">Loading…</div>}><Routes><Route path="/" element={<Navigate to="/login" replace/>}/>{(['login','register'] as const).map(path=><Route key={path} path={'/'+path} element={<Auth key={path} mode={path}/>}/>)}<Route path="/forgot-password" element={<Navigate to="/login" replace/>}/><Route path="/signup" element={<Navigate to="/register" replace/>}/><Route path="/app" element={<RequireSession><Shell/></RequireSession>}><Route path="notifications" element={<Navigate to="/app/activity" replace/>}/><Route index element={<Navigate to="dashboard" replace/>}/>{['dashboard','projects','plans','requirements','suites','cases','steps','executions','defects','rtm','reports','activity','assistant','users','profile','settings'].map(view=><Route key={view} path={view} element={<Page view={view}/>}/>)}</Route><Route path="*" element={<main className="not-found"><h1>Page not found</h1><Button asChild><Link to="/app/dashboard">Back to overview</Link></Button></main>}/></Routes></Suspense>}
