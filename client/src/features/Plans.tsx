import {visibleQuality} from '../services/quality';
import {useProjectFilter} from '../components/searchScope';
import {useRef,useState} from 'react';
import {label as named,display,matches} from '../services/references';
import {Link,useSearchParams} from 'react-router-dom';
import {canTest,type Plan,type Workspace} from '../types/domain';
import {errorMessage,usePlanActionMutation,useSavePlanMutation} from '../services/api';
import {calendar,day,overdue,progress,span} from '../services/planning';
import {Button} from '../components/ui/button';
import {Modal} from '../components/ui/dialog';
import {Badge,Empty} from '../components/Feedback';
import {rememberFocus} from '../lib/focus';
import {useToast} from '../components/toastContext';

const fields={objectives:'Testing objectives',scope:'Testing scope',exclusions:'Out of scope',strategy:'Testing strategy',entryCriteria:'Entry criteria',exitCriteria:'Exit criteria',risks:'Risks and limitations'};
const keys=Object.keys(fields) as (keyof typeof fields)[];
const percent=(n:number|null)=>n===null?'—':n+'%';
const search=(path:string,id:string)=>'/app/'+path+'?detail='+id;
type Mode='view'|'edit'|'complete'|'delete';

export function Plans({w}:{w:Workspace}){
 const [project,setProject]=useProjectFilter(),[status,setStatus]=useState(''),[query,setQuery]=useState('');
 const [params,setParams]=useSearchParams();
 const [chart,setChart]=useState(false),[local,select]=useState<string|null>(null),[mode,setMode]=useState<Mode>('view');
 const [act,result]=usePlanActionMutation(),toast=useToast();
 const projects=w.records.projects,plans=w.plans??[];
 const writable=projects.filter(canTest);
 const today=new Date().toISOString().slice(0,10);
 const rows=plans.filter(p=>(!project||p.projectId===project)&&(!status||p.status===status)&&matches(p,query));
 const selected=local??params.get('detail');
 const current=plans.find(p=>p.id===selected);
 const allowed=canTest(projects.find(p=>p.id===current?.projectId));
 const open=(id:string,action:Mode='view')=>{if(params.has('detail'))setParams({},{replace:true});rememberFocus();result.reset();select(id);setMode(action)};
 const close=()=>{if(!result.isLoading){select(null);if(params.has('detail'))setParams({},{replace:true})}};
 const saveAction=async()=>{
  if(!current||mode==='edit'||mode==='view')return;
  try{await act({id:current.id,revision:current.revision,action:mode}).unwrap();toast(mode==='delete'?'Plan deleted.':'Plan completed.');setParams({},{replace:true});select(null)}catch{/* Dialog displays API error. */}
 };
 return <><div className="page-heading"><div><h1>QA Plans</h1>
 <p>Progress uses the latest run per linked case during the plan dates (UTC).</p></div>
 <div className="actions">
 {writable.some(p=>!project||p.id===project)&&<Button onClick={()=>open('','edit')}>New QA plan</Button>}</div></div>
 <div className="filter-bar plan-tools">
 <input type="search" aria-label="Search plans" placeholder="Search plans…" value={query} onChange={e=>setQuery(e.target.value)}/>
 <select aria-label="Filter plans by project" value={project} onChange={e=>setProject(e.target.value)}><option value="">All projects</option>{projects.map(p=><option key={p.id} value={p.id}>{named(p)}</option>)}</select>
 <select aria-label="Filter plans by status" value={status} onChange={e=>setStatus(e.target.value)}><option value="">All statuses</option>{['Draft','Active','Completed'].map(s=><option key={s}>{s}</option>)}</select>
 {[false,true].map(v=><Button key={String(v)} aria-pressed={v===chart} variant={v===chart?'default':'outline'} onClick={()=>setChart(v)}>{v?'Gantt chart':'List'}</Button>)}</div>
 {!rows.length?<Empty title="No plans to display">Check your filters or create a plan in a project you manage.</Empty>:chart?
 <Timeline scoped={!!project} rows={rows} w={w} today={today} open={open}/>:
 <div className="table-card table-scroll" tabIndex={0} role="region" aria-label="QA plans"><table className="plan-list"><thead><tr>{['Plan','Project','Status','Schedule','Coverage','Recorded pass rate'].map(h=><th key={h}>{h}</th>)}</tr></thead>
 <tbody>{rows.map(p=>{const m=progress(p,w);return <tr key={p.id}><td><Button variant="ghost" onClick={()=>open(p.id)}>{named(p,!!project)}</Button></td>
 <td>{projects.find(r=>r.id===p.projectId)?.title}</td><td><Badge>{p.status}</Badge>{m.unavailable&&' · Historical results unavailable'} {overdue(p,today)&&<strong className="error-text">Overdue</strong>}</td>
 <td>{m.scheduled?p.startDate+' – '+p.endDate:'Unscheduled'}</td><td>{percent(m.coverage)} {m.coverage!==null&&<progress aria-label={'Execution coverage for '+p.title} style={{width:64}} value={m.coverage} max={100}/>}</td><td>{percent(m.passRate)}</td></tr>})}</tbody></table></div>}
 {mode==='edit'&&(selected===''||(current&&allowed))&&<PlanForm w={w} plan={current} project={project} close={()=>{close()}}/>}
 {current&&mode!=='edit'&&<Modal open aiRecord={current.id} wide title={named(current,!!project)} onClose={close} description={projects.find(p=>p.id===current.projectId)?.title+' · '+current.status}>
 {mode==='delete'?<p>Delete this plan? Suites, cases, defects and execution evidence will remain.</p>:<Evidence plan={current} w={w}/>}
 {mode==='complete'&&<p>Review unfinished cases, failures and exit criteria above. Completion locks this plan and does not certify release readiness.</p>}
 {result.error&&<p role="alert">{errorMessage(result.error)}</p>}
 {allowed&&<div className="dialog-actions">{mode==='view'?<>
 <Button variant="outline" onClick={()=>setMode('delete')}>Delete plan</Button>
 {current.status!=='Completed'&&<Button variant="outline" onClick={()=>setMode('edit')}>Edit plan</Button>}
 {current.status==='Active'&&<Button onClick={()=>setMode('complete')}>Complete plan</Button>}</>:<>
 <Button variant="outline" disabled={result.isLoading} onClick={()=>setMode('view')}>Cancel</Button>
 <Button disabled={result.isLoading} variant={mode==='delete'?'destructive':'default'} onClick={saveAction}>{mode==='delete'?'Confirm deletion':'Confirm completion'}</Button></>}</div>}
 </Modal>}</>;
}

function PlanForm({w,plan,project,close}:{w:Workspace;plan?:Plan;project:string;close:()=>void}){
 const projects=w.records.projects.filter(canTest);
 const [p,set]=useState<Plan>(plan??{id:'',projectId:project||projects[0]?.id,title:'',status:'Draft',objectives:'',scope:'',exclusions:'',strategy:'',entryCriteria:'',exitCriteria:'',risks:'',startDate:null,endDate:null,suiteIds:[]});
 const pending=useRef(false);
 const [save,result]=useSavePlanMutation(),toast=useToast();
 const suites=w.records.suites.filter(s=>s.projectId===p.projectId);
 return <Modal open wide onClose={()=>{if(!result.isLoading)close()}} title={plan?'Edit QA plan':'New QA plan'} description="Drafts need a project and title. Active plans also need dates, objectives, scope, strategy and exit criteria.">
 <form onSubmit={async e=>{e.preventDefault();if(pending.current)return;pending.current=true;try{await save(p).unwrap();toast('Plan saved.');close()}catch{pending.current=false}}}>
 <label className="field">Plan title<input required maxLength={160} pattern=".*\S.*" value={p.title} onChange={e=>set({...p,title:e.target.value})}/></label>
 <div className="form-grid"><label className="field">Project<select required disabled={!!plan} value={p.projectId} onChange={e=>set({...p,projectId:e.target.value,suiteIds:[]})}>{projects.map(r=><option key={r.id} value={r.id}>{named(r)}</option>)}</select></label>
 <label className="field">Plan status<select value={p.status} onChange={e=>set({...p,status:e.target.value==='Active'?'Active':'Draft'})}><option>Draft</option><option>Active</option></select></label>
 {(['startDate','endDate'] as const).map(k=><label key={k} className="field">{k==='startDate'?'Start date':'End date'}<input type="date" min={k==='endDate'?p.startDate??undefined:undefined} value={p[k]??''} onChange={e=>set({...p,[k]:e.target.value||null})}/></label>)}</div>
 <h3>Test approach and readiness</h3><div className="form-grid">{keys.map(k=><label className="field" key={k}>{fields[k]}<textarea rows={2} maxLength={5000} value={p[k]} onChange={e=>set({...p,[k]:e.target.value})}/></label>)}</div>
 <fieldset className="requirement-picker"><legend>Test suites (optional)</legend>{!suites.length&&'No suites in this project.'}{suites.map(s=><label key={s.id}><input type="checkbox" checked={p.suiteIds.includes(s.id)} onChange={e=>set({...p,suiteIds:e.target.checked?[...p.suiteIds,s.id]:p.suiteIds.filter(id=>id!==s.id)})}/>{named(s,true)}</label>)}</fieldset>
 {result.error&&<p className="error-box" role="alert">{errorMessage(result.error)}</p>}
 <div className="dialog-actions"><Button variant="outline" onClick={close} disabled={result.isLoading}>Cancel</Button><Button type="submit" disabled={result.isLoading}>Save plan</Button></div></form></Modal>;
}

function Evidence({plan:p,w}:{plan:Plan;w:Workspace}){
 const {restricted,workspace}=visibleQuality(w,p.projectId);
 const m=progress(p,workspace),historical=p.status==='Completed',run=!historical&&canTest(w.records.projects.find(r=>r.id===p.projectId));
 return <div className="plan-evidence">
 <strong>{m.scheduled?p.startDate+' – '+p.endDate+' UTC':'Unscheduled · execution metrics unavailable'}</strong>
 {m.unavailable?<p>Completion summary unavailable for this older plan.</p>:<>
 <p>{p.completion?'At completion · '+new Date(p.completion.completedAt).toLocaleString():'Current scope'} · {m.suites.length} {m.suites.length===1?'suite':'suites'} · {m.cases.length} {m.cases.length===1?'case':'cases'} · {m.ready} Ready</p>
 <p>Executed cases {m.latest.size} · Coverage {percent(m.coverage)} · Recorded pass rate {percent(m.passRate)}</p>
 {!m.latest.size?<p>No execution results recorded.</p>:<p>Recorded in plan dates · Passed {m.counts.Pass} · Failed {m.counts.Fail} · Blocked {m.counts.Blocked} · Skipped {m.counts.Skip}</p>}
 {m.scheduled&&m.cases.length>0&&<p>Not Run {m.cases.length-m.latest.size} · Applicable passes {m.verified} · Retest Required {m.needsRetest}</p>}
 {m.suites.length?<><h3>Linked suites</h3>{m.suites.map(s=>historical?<p key={s.id}>{named(s,true)}</p>:<Link key={s.id} to={search('suites',s.id)}>{named(s,true)}</Link>)}</>:<p>No test suites linked.</p>}
 {m.cases.length?<h3>Cases and latest results</h3>:m.suites.length>0&&<p>No test cases available.</p>}
 {m.cases.map(c=>{const e=m.latest.get(c.id);return <div className="section-heading" key={c.id}>
 {historical?named(c,true):<Link to={search('cases',c.id)}>{named(c,true)}</Link>}<Badge>{c.status}</Badge>
 {e?<Link to={'/app/executions?history='+e.id}><Badge>{m.results.get(c.id)}</Badge> {display(e,true)} View evidence</Link>:m.scheduled?'Not Run':'Unscheduled'}
 {run&&c.status!=='Deprecated'&&'steps' in c&&Array.isArray(c.steps)&&c.steps.length>0&&<Link to={'/app/executions?case='+c.id}>Execute</Link>}</div>})}
 {restricted&&historical?<p>Historical defect assignments unavailable.</p>:<>
 <h3>{restricted?'Assigned unresolved':'Unresolved'} defects ({m.defects.length})</h3>{m.defects.map(d=>historical?<p key={d.id}>{named(d,true)} · {d.status}</p>:<Link key={d.id} to={search('defects',d.id)}>{named(d,true)}</Link>)}</>}
 </>}
 {keys.map(k=><div key={k}><strong>{fields[k]}</strong><p>{p[k]||'Not specified'}</p></div>)}
 </div>;
}

function Timeline({rows,w,today,open,scoped}:{scoped:boolean;rows:Plan[];w:Workspace;today:string;open:(id:string)=>void}){
 const [weekly,setWeekly]=useState(true);
 const dated=rows.filter(p=>p.startDate&&p.endDate),undated=rows.filter(p=>!p.startDate||!p.endDate);
 const first=Math.min(...dated.map(p=>day(p.startDate!)),day(today));
 const last=Math.max(...dated.map(p=>day(p.endDate!)),day(today));
 const origin=weekly?first-((first+3)%7+7)%7:day(calendar(first).slice(0,7)+'-01');
 const px=weekly?36:11;
 const ticks:number[]=[];
 for(let n=origin;n<=last;){
  ticks.push(n);
  const next=new Date(n*86400000);
  next.setUTCMonth(next.getUTCMonth()+1,1);
  n=weekly?n+7:next.getTime()/86400000;
 }
 const width=(last-origin+1)*px+130;
 const label=(p:Plan)=><div className="plan-label"><button onClick={()=>open(p.id)}>{named(p,scoped)}</button>
 <small>{w.records.projects.find(r=>r.id===p.projectId)?.title} · <Badge>{p.status}</Badge> {overdue(p,today)&&<b className="error-text">Overdue</b>}</small></div>;
 return <section className="table-card">
 {dated.length>0&&<><div className="plan-scale"><strong>Schedule · UTC</strong><small>Scroll horizontally for dates. Bars show execution coverage.</small><select aria-label="Timeline scale" value={weekly?'Weekly':'Monthly'} onChange={e=>setWeekly(e.target.value==='Weekly')}><option>Weekly</option><option>Monthly</option></select></div>
 <div className="table-scroll" tabIndex={0} role="region" aria-label="Plan timeline">
 <div className="plan-grid" style={{width:"calc("+width+"px + var(--label-width, 240px))"}}>
 <div className="plan-label">Plan / Project</div><div className="plan-axis">
 {ticks.map(n=><span key={n} style={{left:(n-origin)*px}}>{new Date(n*86400000).toLocaleDateString('en-GB',{timeZone:'UTC',month:'short',day:weekly?'numeric':undefined,year:'numeric'})}</span>)}
 <b style={{left:(day(today)-origin)*px}}>Today</b></div>
 {dated.map(p=>{
 const value=percent(progress(p,w).coverage);
 const title=named(p,scoped)+' · '+p.status+' · '+p.startDate+' – '+p.endDate+' · Coverage '+value;
 const size=span(p.startDate!,p.endDate!)*px;
 return <div className="plan-row" key={p.id}>{label(p)}<div className="plan-track" style={{backgroundSize:px+'px 100%'}}>
 <i style={{left:(day(today)-origin)*px}}/>
 <button className={'plan-bar '+p.status} title={title} aria-label={title} onClick={()=>open(p.id)} style={{left:(day(p.startDate!)-origin)*px,width:size}}>
 <span style={{width:value==='—'?'0%':value}}/><strong style={size<54?{left:size+6}:undefined}>{value}</strong></button></div></div>;
 })}
 </div></div></>}
 {undated.length>0&&<div className="panel"><h3>Unscheduled plans</h3>{undated.map(p=><div key={p.id}>{label(p)}</div>)}</div>}
 </section>;
}
