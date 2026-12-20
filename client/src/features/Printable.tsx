import {PrintQuality,limitation} from './Quality';
import {decisions as defectSummary} from '../services/quality';
import {label,display} from '../services/references';
import {useState} from 'react';
import {contextText,resolutions,type Workspace} from '../types/domain';
import {coverageSummary,metrics,traceability,unresolved} from '../services/metrics';
import {progress,span} from '../services/planning';
import {Button} from '../components/ui/button';

function printed(value:string|number){
 return String(value).split(/(\b[A-Z0-9]+-(?:TC|EX|REQ|TS|BUG|QP)-\d+\b)/g).map((s,i)=>i%2?<span key={i} className="print-ref">{s}</span>:s);
}
function Table({headers,rows}:{headers:string[];rows:(string|number)[][]}){
 return rows.length?<div className="table-scroll" role="region" aria-label={headers.join(', ')} tabIndex={0}><table><thead><tr>{headers.map(h=><th key={h}>{h}</th>)}</tr></thead>
 <tbody>{rows.map((row,i)=><tr key={i}>{row.map((cell,j)=><td key={j}>{printed(cell)}</td>)}</tr>)}</tbody></table></div>:<p>No matching records.</p>;
}
export function Printable({w,projectId}:{w:Workspace;projectId:string}){
 const [planId,choose]=useState(''),[from,start]=useState(''),[to,end]=useState('');
 const [preview,show]=useState(false);
 const project=w.records.projects.find(p=>p.id===projectId);
 if(!project)return <section className="panel">Select a project above to preview and print its QA report or a linked plan.</section>;
 const plans=w.plans?.filter(p=>p.projectId===projectId)??[];
 const plan=plans.find(p=>p.id===planId);
 const invalid=!plan&&!!from&&!!to&&from>to;
 const period={...w,executions:w.executions.filter(e=>e.projectId===projectId&&(!from||e.createdAt.slice(0,10)>=from)&&(!to||e.createdAt.slice(0,10)<=to))};
 const m=metrics(period,projectId),pm=plan&&progress(plan,w);
 const cases=pm?pm.cases.length:m.cases;
 const coverage=pm?pm.coverage:cases?Math.round(100*m.covered/cases):null;
 const rate=pm?pm.passRate:m.executions?m.passRate:null;
 const attempts=pm?[...pm.latest.values()]:period.executions;
 const scope=pm?.cases??w.records.cases;
 const caseRefs=new Map(scope.map(c=>[c.id,c.ref]));
 const suites=pm?.suites??w.records.suites.filter(s=>s.projectId===projectId);
 const defects=pm?.linked??w.records.defects.filter(d=>d.projectId===projectId);
 const decisions=plan?[]:w.records.defects.filter(d=>d.projectId===projectId&&['Closed','Resolved'].includes(d.status));
 const closed=decisions.filter(d=>d.status==='Closed');
 const {verified,restricted}=defectSummary(w,projectId);
 const outstanding=pm?.defects??defects.filter(unresolved);
 const rtm=preview&&!plan?traceability(period,projectId,!!from||!!to):[];
 const pct=(n:number|null)=>n===null?'—':n+'%';
 const dates=plan?plan.startDate&&plan.endDate?plan.startDate+' – '+plan.endDate:'Unscheduled':from||to?(from||'Beginning')+' – '+(to||'Present'):'All dates';
 return <section className="panel report-tools">
 <div className="filter-bar"><label>Print scope <select value={plan?.id??''} onChange={e=>choose(e.target.value)}><option value="">Project QA report</option>{plans.map(p=><option key={p.id} value={p.id}>{label(p,true)}</option>)}</select></label>
 {!plan&&<><label>From <input type="date" value={from} onChange={e=>start(e.target.value)}/></label><label>Through <input type="date" value={to} onChange={e=>end(e.target.value)}/></label></>}
 <Button disabled={invalid} variant="outline" onClick={()=>show(!preview)}>{preview?'Hide preview':'Preview report'}</Button>
 {preview&&!invalid&&<Button onClick={()=>window.print()}>Print / Save as PDF</Button>}</div>
 {invalid&&<p role="alert">End date must follow or equal start date.</p>}
 <small>{plan?.status==='Completed'?'Completed plans show historical scope.':'Defects show current status.'} CSV includes all project attempts.</small>
 {preview&&!invalid&&<article className="qa-print">
 <header><strong>QUICKTEST HUB · QUALITY ASSURANCE</strong><h1>{plan?'QA Plan Report':'Project QA Report'}</h1>
 <h2>{label(plan??project)}</h2>
 <p>{plan&&label(project)+' · '+plan.status+' · '}Generated {new Date().toISOString().slice(0,10)} · {dates} (UTC)</p></header>
 {restricted&&<p>{limitation}</p>}
 {!plan&&!from&&!to&&<PrintQuality w={w} project={projectId}/>}
 {pm?.unavailable?<p>Completion summary unavailable for this older plan.</p>:<>
 {project.description&&!plan&&<p>{project.description}</p>}
 {plan?.completion&&<p>At completion · {new Date(plan.completion.completedAt).toLocaleString()}</p>}
 <h2>{plan?'Plan execution summary':'Historical execution attempts'}</h2>
 <p>{plan?'Latest recorded result per linked case within the plan schedule.':'All attempts in the selected period, including retests. Coverage counts distinct tested cases.'}</p>
 <div className="report-stats">{[['Suites',suites.length],['Cases',cases],[pm?'Executed cases':'Attempts',pm&&!pm.scheduled?'N/A':attempts.length],['Coverage',pct(coverage)],[pm?'Recorded pass rate':'Attempt pass rate',pct(rate)]].map(([k,v])=><div key={k}>{k}<strong>{v}</strong></div>)}</div>
 {attempts.length?<Table headers={['Passed','Failed','Blocked','Skipped']} rows={[[...['Pass','Fail','Blocked','Skip'].map(status=>attempts.filter(e=>e.status===status).length)]]}/>:<p>No execution results recorded.</p>}
 {pm&&pm.scheduled&&<p>Ready {pm.ready} · Not Run {cases-pm.latest.size} · Applicable passes {pm.verified} · Retest Required {pm.needsRetest}</p>}
 {pm&&!!pm.cases.length&&<Table headers={['Case','Design','Applicable result']} rows={pm.cases.map(c=>[label(c),c.status,pm.results.get(c.id)??(pm.scheduled?'Not Run':'Unscheduled')])}/>}
 {plan?<><h2>Testing approach</h2>{[['Objectives',plan.objectives],['Scope',plan.scope],['Out of scope',plan.exclusions],['Strategy',plan.strategy],['Entry criteria',plan.entryCriteria],['Exit criteria',plan.exitCriteria],['Risks and limitations',plan.risks]].map(([key,v])=><div key={key}><strong>{key}</strong><p>{v||'Not specified'}</p></div>)}
 <h2>Planned timeline</h2>{plan.startDate&&plan.endDate?<div className="report-line"><span>{plan.startDate}</span><b>{span(plan.startDate,plan.endDate)} {plan.startDate===plan.endDate?'day':'days'} · {pct(coverage)} executed</b><span>{plan.endDate}</span></div>:<p>Unscheduled</p>}</>:<>
 <h2 className="keep-next">Requirement traceability · {rtm.length} {rtm.length===1?'requirement':'requirements'}</h2>
 {from||to?<p>Recorded outcomes in this period use current links. Historical scope and verification cannot be reconstructed.</p>:
 <p>{coverageSummary(rtm).map(m=>m.label+' '+m.text+' ('+m.value+'/'+rtm.length+')').join(' · ')}</p>}
 <Table headers={['Requirement','Cases / latest executions',from||to?'Recorded result':'Current result','Not closed']} rows={rtm.map(r=>[label(r.requirement)+' · '+r.requirement.status,r.cases.map((c,i)=>[c.ref,c.status,r.latest[i]?.ref,r.results[i],r.latest[i]&&!r.recorded[i]?'Link not recorded':''].filter(Boolean).join(' / ')).join(', ')||'—',r.status,r.defects.map(d=>d.ref).join(', ')||'—'])}/></>}
 <h2>{plan?'Linked suites':'Test suites'}</h2>
 <Table headers={['Suite','Cases']} rows={suites.map(s=>[label(s),scope.filter(c=>c.suiteId===s.id).length])}/>
 {!defects.length&&!(restricted&&plan?.status==='Completed')?<><h2>Defects</h2><p>No defects in scope.</p></>:restricted&&plan?.status==='Completed'?<p>Historical defect assignments unavailable.</p>:<>
 <div className="keep-together"><h2>Defects by status and priority</h2>
 <Table headers={['Status','Critical','High','Medium','Low','Total']} rows={['Open','In Progress','Reopened','Resolved','Closed'].map(status=>{
 const group=defects.filter(d=>d.status===status);return [status,...['Critical','High','Medium','Low'].map(k=>group.filter(d=>d.priority===k).length),group.length];
 })}/>
 </div>
 {!!defects.length&&<p>Defect references · {printed(defects.map(d=>d.ref).join(', '))}</p>}
 {!plan&&<><div className="keep-together"><h2>Resolution decisions</h2>
 <p>Total {defects.length} · Outstanding {defects.length-closed.length} ({outstanding.length} unresolved + {defects.filter(d=>d.status==='Resolved').length} awaiting review) · Closed {closed.length} · Verified fixes {verified}</p>
 <p>Closed by resolution · {resolutions.map(v=>v+' '+closed.filter(d=>d.resolution===v).length).join(' · ')} · Not recorded {closed.filter(d=>!d.resolution).length}</p>
 </div>
 {!!decisions.length&&<Table headers={['Defect','Status','Resolution','Decision notes']} rows={decisions.map(d=>[label(d),d.status,d.resolution||'Not recorded',d.resolutionNotes||'—'])}/>}</>}
 <h2>Severity across all defects</h2>
 <Table headers={['Critical','High','Medium','Low','Unknown']} rows={[[...['Critical','High','Medium','Low','Unknown'].map(s=>defects.filter(d=>(d.severity||'Unknown')===s).length)]]}/>
 {plan&&<p>Awaiting review · {defects.filter(d=>d.status==='Resolved').length}</p>}
 <h2>Unresolved defects · {outstanding.length}</h2>
 <Table headers={['Defect','Severity','Priority','Status']} rows={outstanding.map(d=>[label(d),d.severity||"Unknown",d.priority,d.status])}/>
 </>}
 <h2>{plan?'Recorded results':'Attempt history'}</h2><Table headers={['Execution','Test case','Result','Recorded (UTC)']} rows={attempts.map(e=>[display(e),(caseRefs.get(e.caseId)??'')+' '+e.caseTitle,e.status,e.createdAt.slice(0,19).replace('T',' ')])}/>
 {!plan&&period.executions.some(e=>contextText(e))&&<Table headers={['Execution','Execution information']} rows={period.executions.filter(e=>contextText(e)).map(e=>[display(e),contextText(e)])}/>}
 </>}
 </article>}</section>;
}
