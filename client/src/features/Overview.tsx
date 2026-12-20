import {Dashboard,Matrix,limitation} from './Quality';
import {visibleQuality} from '../services/quality';
import {useProjectFilter} from '../components/searchScope';
import {label,display} from '../services/references';
import {Printable} from './Printable';
import {canTest} from '../types/domain';
import {useState,useMemo} from 'react';
import {Modal} from '../components/ui/dialog';
import {rememberFocus} from '../lib/focus';
import {Link,useSearchParams} from 'react-router-dom';
import {ArrowUpRight,CheckCircle2,ClipboardList,Bug,Play,Download} from 'lucide-react';
import {ResponsiveContainer,BarChart,Bar,CartesianGrid,XAxis,YAxis,Tooltip} from 'recharts';
import {motion,useReducedMotion} from 'framer-motion';
import type {Workspace} from '../types/domain';
import {metrics,traceability,reportCsv,coverageSummary,outcomeLabels,testStatuses,type TraceRow} from '../services/metrics';
import {Button} from '../components/ui/button';
import {Badge,Empty} from '../components/Feedback';
import {DataTable} from '../components/DataTable';

export function Overview({w:source,reports=false}:{w:Workspace;reports?:boolean}){
 const [params,change]=useSearchParams();
 const [project,setProject]=useProjectFilter(params.get('project')??'');
 const {workspace:w,restricted}=useMemo(()=>visibleQuality(source,project),[source,project]);
 const m=reports?metrics(w,project):null,reduce=useReducedMotion();
 const rows=reports?traceability(w,project):[];
 const attempts=reports?w.executions.filter(e=>!project||e.projectId===project):[];
 const data=['Pass','Fail','Blocked','Skip'].map(status=>({status,count:attempts.filter(e=>e.status===status).length}));
 const exportReport=()=>{
  const content=reportCsv(w,project);
  const url=URL.createObjectURL(new Blob([content],{type:'text/csv;charset=utf-8;'}));const a=document.createElement('a');a.href=url;a.download='quicktesthub-report.csv';a.click();URL.revokeObjectURL(url);
 };
 return <><div className="page-heading"><div><h1>{reports?'Reports & analytics':'QA overview'}</h1></div>{(reports||w.records.projects.some(p=>canTest(p)&&(!project||p.id===project)))&&<Button asChild={!reports} onClick={reports?exportReport:undefined}>{reports?<><Download size={16}/>Export CSV report</>:<Link to="/app/executions"><Play size={16}/>Start a test run</Link>}</Button>}</div>
 <div className="filter-bar"><select aria-label="Metrics project scope" value={project} onChange={e=>{setProject(e.target.value);change({project:e.target.value},{replace:true});}}><option value="">All projects</option>{w.records.projects.map(p=><option key={p.id} value={p.id}>{label(p)}</option>)}</select>
 </div>
 {!m?<Dashboard w={source} project={project}/>:<>
 {restricted&&<p>{limitation}</p>}
 <Printable key={project} w={w} projectId={project}/>
 <div className="stats-grid">{[{label:'Test cases',value:m.cases,caption:m.cases?m.covered+' tested ('+Math.round(m.covered*100/m.cases)+'% coverage)'+(m.needsRetest?' · '+m.needsRetest+' need retesting':''):'No cases yet',icon:ClipboardList},{label:'Executions',value:m.executions,caption:'Includes retests',icon:Play},{label:'Pass rate',value:m.executions?m.passRate+'%':'—',caption:m.passed+' of '+m.executions+' passed',icon:CheckCircle2},{label:'Unresolved defects',value:m.openDefects,caption:w.records.defects.filter(d=>(!project||d.projectId===project)&&d.status==='Reopened').length+' reopened · '+w.records.defects.filter(d=>(!project||d.projectId===project)&&d.status==='Resolved').length+' awaiting verification',icon:Bug}].map((s,i)=><motion.article key={s.label} className="stat-card" initial={reduce?false:{opacity:0,y:8}} animate={{opacity:1,y:0}} transition={{delay:i*.04,duration:.2}}><div className="stat-top"><span>{s.label}</span><s.icon size={18}/></div><div className="stat-value">{s.value}</div><p>{s.caption}</p></motion.article>)}</div>
 <div className="dashboard-grid"><section className="panel"><div className="section-heading"><div><h2>Historical attempts</h2></div></div>{m.executions?<><div className="chart" aria-hidden="true"><ResponsiveContainer width="100%" height="100%"><BarChart data={data} barSize={28} accessibilityLayer={false}><CartesianGrid vertical={false} stroke="var(--line)"/><XAxis tick={{fontSize:11}} interval={0} dataKey="status" axisLine={false} tickLine={false}/><YAxis width={26} allowDecimals={false} axisLine={false} tickLine={false}/><Tooltip contentStyle={{background:'var(--surface)',borderColor:'var(--line)',borderRadius:12}}/><Bar dataKey="count" name="Executions" fill="#267663" radius={[6,6,0,0]}/></BarChart></ResponsiveContainer></div><details className="chart-data"><summary>View chart data</summary><table><thead><tr><th>Result</th><th>Attempts</th></tr></thead><tbody>{data.map(d=><tr key={d.status}><td>{d.status}</td><td>{d.count}</td></tr>)}</tbody></table></details></>:<Empty title="No test runs yet">Run a test case to see results.</Empty>}</section>
 <section className="panel"><div className="section-heading"><h2>Requirement coverage</h2><Button asChild variant="ghost" size="sm"><Link to={'/app/rtm?project='+project}><ArrowUpRight size={17}/><span className="sr-only">View all</span></Link></Button></div>{rows.slice(0,5).map(r=><div className="pulse-row" key={r.requirement.id}><Link to={'/app/requirements?detail='+r.requirement.id}>{label(r.requirement,!!project)}</Link><span><Badge>{r.status}</Badge> · {r.defects.length} outstanding</span></div>)}</section></div>
 </>}
 {reports&&<details className="report-notes"><summary>Metric definitions</summary><p>Pass rate counts passes across all attempts, including retests, blocked and skipped runs. Coverage counts cases run at least once. Traceability uses each linked case's latest result. CSV exports include execution summaries only.</p></details>}</>;
}
function Coverage({rows}:{rows:TraceRow[]}){
 return <div className="stats-grid">
 <div className="stat-card">In-scope requirements<div className="stat-value">{rows.length}</div></div>
 {coverageSummary(rows).map(m=><div className="stat-card" key={m.label}>{m.label}
 <div className="stat-value">{m.text} <small className="muted small">({m.value}/{rows.length})</small></div></div>)}
 </div>;
}
function TraceDetails({r,close}:{r:TraceRow;close:()=>void}){
 return <Modal open wide title={label(r.requirement)} description={r.requirement.status+' · Test status · '+r.status} onClose={close}>
 <p>{r.cases.length} linked · {r.draft} Draft · {r.ready} Ready · {r.executed} executed</p>
 <p>Passed {r.passed} · Failed {r.failed} · Blocked {r.blocked} · Skipped {r.skipped} · Not Run {r.notRun} · Retest Required {r.retests}</p>
 <p>Outstanding defects {r.defects.length} · Closed {r.linkedDefects.length-r.defects.length}</p>
 <Link className="text-link" to={'/app/requirements?detail='+r.requirement.id}>View requirement</Link>
 {r.cases.map((c,i)=>{
  const e=r.latest[i];
  return <article className="snapshot-step" key={c.id}>
   <Link className="text-link" to={'/app/cases?detail='+c.id}>{label(c)}</Link> · {c.status}
   <p>{e&&<Link className="text-link" to={'/app/executions?history='+e.id}>{display(e)} · </Link>}
   <Badge>{r.results[i]}</Badge>{e?.buildVersion&&' · '+e.buildVersion}</p>
   {e&&!r.recorded[i]&&<p>Latest run has no recorded link to this requirement.</p>}
   {c.status==='Draft'&&e&&<p>Draft results do not verify a requirement.</p>}
   {e&&<details><summary>Execution history ({r.history[i].length})</summary>
    {r.history[i].map(run=><p key={run.id}><Link className="text-link" to={'/app/executions?history='+run.id}>{display(run)} · {outcomeLabels[run.status]}</Link>
    {' · '+new Date(run.createdAt).toLocaleString()}{!run.requirementIds?.includes(r.requirement.id)&&' · Requirement link not recorded'}</p>)}
   </details>}
   {r.caseDefects[i].map(d=><p key={d.id}><Link className="text-link" to={'/app/defects?detail='+d.id}>{label(d)}</Link> · {d.status}{d.resolution&&' · '+d.resolution}</p>)}
  </article>;
 })}
 </Modal>;
}
export function Traceability({w:source}:{w:Workspace}){
 const [params,setParams]=useSearchParams();
 const [project,setProject]=useProjectFilter(params.get('project')??''),[status,setStatus]=useState(params.get('status')??''),[outstanding,setOutstanding]=useState(false);
 const [detail,select]=useState('');
 const {workspace:w,restricted}=useMemo(()=>visibleQuality(source,project),[source,project]);
 const [coverage,filterCoverage]=useState(params.get('coverage')??'');
 const rows=useMemo(()=>traceability(w,project),[w,project]);
 const selected=rows.find(r=>r.requirement.id===detail);
 const filtered=rows.filter(r=>(coverage==='0'?r.cases.length:coverage==='1'?r.executed:coverage==='2'?r.status==='Passed':true)&&(!status||r.status===status)&&(!outstanding||r.defects.length));
 return <><div className="page-heading"><div><h1>Requirement traceability</h1>
 <p>Project totals exclude deprecated records. Verification reflects tests only. Outstanding defects include resolved issues awaiting verification.</p></div></div>
 {restricted&&<p>{limitation}</p>}
 <Coverage rows={rows}/>
 <div className="filter-bar">
 <select aria-label="RTM project" value={project} onChange={e=>setProject(e.target.value)}><option value="">All projects</option>{w.records.projects.map(p=><option key={p.id} value={p.id}>{label(p)}</option>)}</select>
 <select aria-label="Coverage filter" value={coverage} onChange={e=>filterCoverage(e.target.value)}><option value="">All coverage</option><option value="0">Designed</option><option value="1">Executed</option><option value="2">Verified</option></select>
 <select aria-label="Test status" value={status} onChange={e=>setStatus(e.target.value)}><option value="">All test statuses</option>{testStatuses.map(s=><option key={s}>{s}</option>)}</select>
 <label className="checkbox-label"><input type="checkbox" checked={outstanding} onChange={e=>setOutstanding(e.target.checked)}/>With outstanding defects</label>
 <Button variant="outline" size="sm" onClick={()=>{filterCoverage('');setStatus('');setOutstanding(false);setParams({},{replace:true})}}>Reset filters</Button>
 </div>
 <Matrix rows={filtered}/>
 <DataTable data={filtered} references={r=>[r.requirement,...r.cases,...r.history.flat(),...r.linkedDefects]} label="requirements" singular="requirement" columns={[
 {id:'requirement',accessorFn:r=>r.requirement.title,header:'Requirement',cell:({row:{original:r}})=><><Link className="text-link" to={'/app/requirements?detail='+r.requirement.id}>{label(r.requirement,!!project)}</Link><div className="muted small">{r.requirement.status}</div></>},
 {id:'cases',accessorFn:r=>r.cases.length,header:'Cases'},
 {accessorKey:'executed',header:'Executed'},
 {accessorKey:'passed',header:'Passed'},
 {accessorKey:'failed',header:'Failed'},
 {id:'defects',accessorFn:r=>r.defects.length,header:'Outstanding'},
 {accessorKey:'status',header:'Test status',cell:({getValue})=><Badge>{String(getValue())}</Badge>},
 {id:'details',header:'Details',cell:({row})=><Button variant="outline" size="sm" onClick={()=>{rememberFocus();select(row.original.requirement.id)}}>Details</Button>}
 ]}/>
 {selected&&<TraceDetails r={selected} close={()=>select('')}/>}</>;
}
