import {useState} from 'react';
import {workspaceApi} from '../services/api';
import {caseOrder,label} from '../services/references';
import {Button} from '../components/ui/button';
import type {RecordItem,Workspace} from '../types/domain';

import {Link} from 'react-router-dom';

import {DataTable} from '../components/DataTable';
export function Profile({w}:{w:Workspace}){
 return <section className="panel account-profile"><h1>Profile</h1>
 <dl><dt>Name</dt><dd>{w.profile.name}</dd><dt>Email</dt><dd>{w.profile.email}</dd>
 </dl></section>;
}
export function Settings(){
 return <section className="panel account-profile"><h1>Settings</h1>
 <Link className="nav-item" to="/app/profile">View profile</Link>
 <Link className="nav-item" to="/app/users">Project teams</Link>
 <Link className="nav-item" to="/app/reports">Export reports</Link></section>;
}
const modules={projects:'Projects',team:'Team',requirements:'Requirements',suites:'Test suites',cases:'Test cases',plans:'QA plans',executions:'Executions',defects:'Defects'};
function boundary(value:string,next=false){
 const day=new Date(value+'T00:00:00');
 if(next)day.setDate(day.getDate()+1);
 return day.toISOString();
}
export function Activity({w}:{w:Workspace}){
 const [page,setPage]=useState(1),[filters,setFilters]=useState('');
 const params=filters+'&page='+page;
 const {currentData,isFetching,isError,refetch}=workspaceApi.useActivityPageQuery({account:w.profile.id,params},{refetchOnMountOrArgChange:true,refetchOnFocus:true,pollingInterval:15000});
 function link(module:keyof typeof modules|null,id:string|null){
  if(!module||!id||module==='team')return;
  const rows=module==='plans'?w.plans:module==='executions'?w.executions:w.records[module];
  if(rows?.some(row=>row.id===id))return '/app/'+module+(module==='executions'?'?history=':'?detail=')+id;
 }
 return <><div className="page-heading"><div><h1>Activity log</h1><p>Your changes in accessible projects</p></div></div>
 <form className="panel" style={{display:'flex',gap:12,flexWrap:'wrap',alignItems:'end'}} onReset={()=>{setFilters('');setPage(1)}} onSubmit={e=>{
  e.preventDefault();
  const values=new URLSearchParams();
  new FormData(e.currentTarget).forEach((v,key)=>{
   if(typeof v==='string'&&v.trim())values.set(key,key==='from'||key==='until'?boundary(v,key==='until'):v.trim());
  });
  setFilters(values.toString());setPage(1);
 }}>
 <label style={{maxWidth:'100%'}}>Project<select name="projectId" style={{maxWidth:'100%'}}><option value="">All projects</option>{w.records.projects.map(p=><option key={p.id} value={p.id}>{label(p)}</option>)}</select></label>
 <label>Module<select name="module"><option value="">All modules</option>{Object.entries(modules).map(([v,title])=><option key={v} value={v}>{title}</option>)}</select></label>
 <label>From<input name="from" type="date"/></label><label>Through<input name="until" type="date"/></label>
 <label>Reference<input type="search" name="q" maxLength={80} placeholder="TC-001"/></label>
 <Button type="submit">Apply filters</Button><Button type="reset" variant="outline">Reset</Button></form>
 <section aria-label="Personal activity" className="panel" aria-live="polite" style={{overflowWrap:'anywhere'}}>
 {isError?<p role="alert">Could not load activity. Check your date range. <Button onClick={()=>refetch()}>Retry</Button></p>:isFetching||!currentData?'Loading…':<>
 {currentData.data.length===0&&<p>No activity recorded.</p>}
 {currentData.data.map(a=>{
  const url=link(a.module,a.recordId);
  return <article key={a.id} style={{paddingBlock:10}}>
   <div className="small muted"><time dateTime={a.createdAt}>{new Date(a.createdAt).toLocaleString()}</time> · {a.actor} · {a.code}{a.module&&' · '+modules[a.module]}</div>
   {url?<Link className="text-link" to={url}>{a.message}</Link>:a.message}
  </article>;
 })}
 {(page>1||currentData.hasMore)&&<div><Button variant="outline" disabled={page===1} onClick={()=>setPage(page-1)}>Previous</Button> Page {page} <Button variant="outline" disabled={!currentData.hasMore} onClick={()=>setPage(page+1)}>Next</Button></div>}
 </>}
 </section></>;
}

function stepCount(n:number){return n+(n===1?' step':' steps')}

function stepSummary(cases:RecordItem[],query:string){
 const total=cases.reduce((n,c)=>n+c.steps.length,0);
 const empty=cases.filter(c=>!c.steps.length).length;
 const count=cases.length+(cases.length===1?' test case':' test cases');
 return (query?'Matching cases with all steps: ':'')+count+' · '+stepCount(total)+
  (empty?' · '+empty+(empty===1?' case':' cases')+' without steps':'');
}

function StepGroup({item}:{item:RecordItem}){
 const heading='steps-'+item.id;
 return <section className="step-group" aria-labelledby={heading}>
  <h2 id={heading}>{label(item)} <span className="muted">({stepCount(item.steps.length)})</span></h2>
  {item.steps.length?<table className="case-steps" aria-labelledby={heading}>
   <thead><tr><th scope="col">Step</th><th scope="col">Action</th><th scope="col">Expected result</th></tr></thead>
   <tbody>{item.steps.map((s,i)=><tr key={s.id}><th scope="row">{i+1}</th><td>{s.action}</td><td>{s.expected}</td></tr>)}</tbody>
  </table>:<p className="muted">No test steps added.</p>}
 </section>;
}

export function Steps({w}:{w:Workspace}){
 const order=caseOrder(w.records.projects);
 return <><div className="page-heading"><div><h1>Test steps</h1><p>Edit or reorder steps in the test case.</p></div><div className="actions"><Button asChild><Link to="/app/cases">View test cases</Link></Button></div></div>
 <DataTable references={c=>[c]} label="steps" pageSize={5} summary={stepSummary} tableClassName="step-groups"
  data={[...w.records.cases].sort(order)}
  columns={[{id:'caseTitle',header:'Test case',sortingFn:(a,b)=>order(a.original,b.original),
   accessorFn:c=>[label(c),...c.steps.flatMap((s,i)=>[i+1,s.action,s.expected])].join('\n'),
   cell:({row})=><StepGroup item={row.original}/>
  }]}/></>;
}
