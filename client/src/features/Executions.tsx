import {outcomeLabels,resultFor,retest} from '../services/metrics';
import {caseOrder,display,label} from '../services/references';
import {useImages} from '../components/useImages';
import {Gallery,Picker} from '../components/Evidence';
import {canTest,contextText} from '../types/domain';
import {useRef,useState} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import {Play,ArrowRight} from 'lucide-react';
import type {Workspace,RecordItem,StepResult,Outcome} from '../types/domain';
import {useRunMutation,errorMessage} from '../services/api';
import {Button} from '../components/ui/button';
import {Modal} from '../components/ui/dialog';
import {rememberFocus} from '../lib/focus';
import {Badge,Empty,Preconditions} from '../components/Feedback';
import {useToast} from '../components/toastContext';
import {DataTable} from '../components/DataTable';

export function Executions({w}:{w:Workspace}){
 const [params,setParams]=useSearchParams(),[selected,setSelected]=useState(params.get('case')??'');
 const [running,setRunning]=useState<RecordItem|null>(null);
 const runnable=w.records.cases.filter(c=>canTest(w.records.projects.find(p=>p.id===c.projectId)));
 runnable.sort(caseOrder(w.records.projects));
 const selectedCase=runnable.find(c=>c.id===selected);
 const caseIndex=new Map(w.records.cases.map(c=>[c.id,c]));
 const history=w.executions.find(e=>e.id===params.get('history'));
 const design=history&&caseIndex.get(history.caseId);
 const links=history?w.records.defects.filter(d=>d.projectId===history.projectId&&(d.executionId===history.id||d.verificationExecutionId===history.id)):[];
 return <><div className="page-heading"><div><h1>Test executions</h1></div></div>{w.records.projects.some(canTest)&&<div className="panel run-launch"><div><h3>Start a test run</h3></div><div className="actions"><select aria-label="Test case to execute" value={selected} onChange={e=>setSelected(e.target.value)}><option value="">Choose a test case</option>{runnable.map(c=><option disabled={!c.steps.length} value={c.id} key={c.id}>{w.records.projects.find(p=>p.id===c.projectId)?.title} / {label(c)} {c.steps.length?'('+c.steps.length+')':'— Add test steps before execution.'}</option>)}</select><Button disabled={!selectedCase?.steps.length} onClick={()=>{if(selectedCase?.steps.length){rememberFocus();setRunning(selectedCase)}}}><Play size={16}/>Run test</Button></div></div>}<div className="section-heading"><h2>Execution history</h2><span className="muted">{w.executions.length} {w.executions.length===1?'attempt':'attempts'}</span></div>
 <DataTable references={r=>[r,caseIndex.get(r.caseId)??{}]} data={w.executions} label="executions" singular="execution" columns={[{id:'reference',header:'ID',accessorFn:e=>e.ref,cell:({row})=><Link className="record-ref text-link" to={'?history='+row.original.id}>{row.original.ref}</Link>},{id:'caseTitle',accessorFn:e=>display(caseIndex.get(e.caseId))+' '+e.caseTitle,header:'Test case',cell:({row})=><><Link className="record-ref text-link inline-ref" to={'?history='+row.original.id}>{row.original.ref}</Link><Link to={'/app/cases?detail='+row.original.caseId}>{display(caseIndex.get(row.original.caseId))}</Link> {row.original.caseTitle}</>},{accessorKey:'status',header:'Result',cell:({getValue})=><Badge>{String(getValue())}</Badge>},{accessorKey:'createdAt',header:'Recorded',cell:({getValue})=>new Date(String(getValue())).toLocaleString()},{id:'details',header:'Details',cell:({row})=><Button variant="ghost" size="sm" onClick={()=>{rememberFocus();setParams({history:row.original.id})}}>View snapshot <ArrowRight size={14}/></Button>}]}/>
 {running&&runnable.some(c=>c.id===running.id)&&<RunForm tc={running} onClose={()=>setRunning(null)}/>}
 <Modal aiRecord={history?.id} open={!!history} onClose={()=>setParams({})} title={display(history)+" Execution snapshot"} description="Shows the steps and expected results at the time of the run." wide>{history&&<><div className="section-heading"><h3><Link className="text-link" to={'/app/cases?detail='+history.caseId}>{display(caseIndex.get(history.caseId))}</Link> {history.caseTitle}</h3><Badge>{outcomeLabels[history.status]}</Badge></div>
 <p>{new Date(history.createdAt).toLocaleString()} · Tester · {history.testerName||'Not recorded'}</p>
 {contextText(history)&&<p style={{overflowWrap:'anywhere'}}>{contextText(history)}</p>}
 {history.results.length===0?<p>Historical instructions unavailable. Run the case again to verify it.</p>:design&&resultFor(design,history)===retest&&<p>Test instructions have changed since this execution.</p>}
 {w.unavailable?.includes('defects')&&<p>Linked defects unavailable</p>}{links.map(d=><p key={d.id}><Link to={'/app/defects?detail='+d.id}>{label(d)}</Link></p>)}<Preconditions text={history.preconditions}/>{history.results.map((r,i)=><article className="snapshot-step" key={r.id}><div className="section-heading"><strong>Step {i+1} · {r.action}</strong><Badge>{r.outcome}</Badge></div><p><span className="muted">Expected:</span> {r.expected}</p><p><span className="muted">Actual:</span> {r.actual||'No note recorded'}</p></article>)}<p>{history.notes}</p><Gallery items={history.attachments}/><Button asChild variant="outline"><Link to="/app/defects">Review related defects</Link></Button></>}</Modal></>;
}
function RunForm({tc,onClose}:{tc:RecordItem;onClose:()=>void}){
 const images=useImages();
 const [build,setBuild]=useState(''),[device,setDevice]=useState('');
 const [choice,setChoice]=useState(''),[custom,setCustom]=useState('');
 const [defectEnvironment,setDefectEnvironment]=useState<string>();
 const info={buildVersion:build.trim()||undefined,environment:(choice==='Other'?custom:choice).trim()||undefined,browserDevice:device.trim()||undefined};
 const suggested=contextText(info);
 const [results,setResults]=useState<Record<string,{outcome:Outcome|'';actual:string}>>({}),[notes,setNotes]=useState(''),[severity,setSeverity]=useState('Medium'),[logDefect,setLogDefect]=useState(false),[title,setTitle]=useState(''),[description,setDescription]=useState(''),[failure,setFailure]=useState('');
 const pending=useRef(false);
 const [run,{isLoading}]=useRunMutation();const toast=useToast();
 const finished=tc.steps.filter(s=>results[s.id]?.outcome).length,hasFail=tc.steps.some(s=>results[s.id]?.outcome==='Fail');
 const discard=()=>{if(!isLoading&&(!(Object.keys(results).length||build||device||choice||defectEnvironment||notes||images.files.length||title||description)||window.confirm('Discard this unsaved run, including results, notes and screenshots?')))onClose()};
 return <Modal open onClose={discard} title={label(tc)} description="Complete every step before saving. Closing without saving discards this unsaved run." wide><Preconditions text={tc.preconditions}/>{!tc.steps.length?<Empty title="This case has no steps">Edit the test case and add steps before execution.</Empty>:<form onSubmit={async e=>{e.preventDefault();if(isLoading)return;
 if(info.environment?.toLowerCase()==='other'){setFailure('Enter a custom environment or clear the selection.');return}
 if(pending.current)return;pending.current=true;setFailure('');try{const data:StepResult[]=tc.steps.map(s=>({...s,outcome:results[s.id]?.outcome as Outcome,actual:results[s.id]?.actual??''}));await run({...info,files:images.files,caseUpdatedAt:tc.updatedAt,presentedPreconditions:tc.preconditions??'',caseId:tc.id,results:data,notes,defect:hasFail&&logDefect?{title,description,severity,priority:tc.priority,environment:defectEnvironment??suggested}:undefined}).unwrap();toast('Execution saved'+(hasFail&&logDefect?' with linked defect.':'.'));onClose()}catch(err){pending.current=false;setFailure(errorMessage(err))}}}><h3>Execution Information (optional)</h3>
 <div className="run-info">
 <label className="field">Build / Version<input maxLength={160} placeholder="v1.2.0 or Build 102" value={build} onChange={e=>setBuild(e.target.value)}/></label>
 <div><label className="field">Environment<select value={choice} onChange={e=>{setChoice(e.target.value);setCustom('')}}>
 <option value="">Select environment</option>{['Local','Development','Testing / QA','Staging','Production','Other'].map(v=><option key={v}>{v}</option>)}</select></label>
 {choice==='Other'&&<label className="field">Custom environment<input maxLength={160} value={custom} onChange={e=>setCustom(e.target.value)} placeholder="University Lab"/></label>}</div>
 <label className="field">Browser / Device<input maxLength={160} placeholder="Chrome / Windows 11" value={device} onChange={e=>setDevice(e.target.value)}/></label>
 </div>
 <div className="execution-progress"><span role="status">{finished} of {tc.steps.length} steps recorded</span><progress max={tc.steps.length} value={finished} aria-label="Recorded step results"/></div>{tc.steps.map((s,i)=><fieldset className="run-step" key={s.id}><legend><span className="step-number">{i+1}</span>{s.action}</legend><p><span className="muted">Expected:</span> {s.expected}</p><div className="outcomes" role="group" aria-label="Step result">{(['Pass','Fail','Blocked','Skip'] as Outcome[]).map(o=><button key={o} type="button" data-outcome={o} aria-label={o} aria-pressed={results[s.id]?.outcome===o} className={'outcome '+(results[s.id]?.outcome===o?'selected':'')} onClick={()=>setResults(old=>({...old,[s.id]:{actual:old[s.id]?.actual??'',outcome:o}}))}>{o}</button>)}</div><label className="field">Actual result / notes<input value={results[s.id]?.actual??''} onChange={e=>setResults(old=>({...old,[s.id]:{outcome:old[s.id]?.outcome??'',actual:e.target.value}}))}/></label></fieldset>)}<label className="field">Run notes<textarea value={notes} onChange={e=>setNotes(e.target.value)} rows={2}/></label>{hasFail&&<div className="defect-callout"><label className="checkbox-label"><input type="checkbox" checked={logDefect} onChange={e=>setLogDefect(e.target.checked)}/>Create a linked defect with this failed run</label>{logDefect&&<><label className="field">Defect title<input required value={title} onChange={e=>setTitle(e.target.value)}/></label><label className="field">Severity<select value={severity} onChange={e=>setSeverity(e.target.value)}>{['Critical','High','Medium','Low'].map(v=><option key={v}>{v}</option>)}</select></label><label className="field">Defect environment<input maxLength={5000} value={defectEnvironment??suggested} onChange={e=>setDefectEnvironment(e.target.value)}/></label><small>Steps, expectations and actual results are linked from this run.</small><label className="field">Reproduction details<textarea value={description} onChange={e=>setDescription(e.target.value)} rows={3}/></label></>}</div>}<Picker state={images} disabled={isLoading}/>{failure&&<p role="alert" className="error-box">{failure}</p>}<div className="dialog-actions"><Button variant="outline" onClick={discard} disabled={isLoading}>Discard unsaved run</Button><Button type="submit" disabled={finished!==tc.steps.length||isLoading}>{isLoading?'Saving…':'Save execution'}</Button></div></form>}</Modal>;
}



