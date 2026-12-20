import {Resolution as ResolutionChart,Segments} from './Quality';
import {suites,visibleQuality} from '../services/quality';
import {CaseImport} from './CaseImport';
import {useProjectFilter} from '../components/searchScope';
import {useImages} from '../components/useImages';
import {Gallery,Picker} from '../components/Evidence';
import {canTest,contextText,resolutions,type Resolution} from '../types/domain';
import {useAdvanceMutation} from '../services/api';
import {latestExecutions,outcomeLabels,resultFor,retest} from '../services/metrics';
import {useRef,useState} from 'react';
import {caseOrder,display,label} from '../services/references';
import {Link,useSearchParams} from 'react-router-dom';
import {useForm,useWatch} from 'react-hook-form';
import {zodResolver} from '@hookform/resolvers/zod';
import {z} from 'zod';
import type {ColumnDef} from '@tanstack/react-table';
import {Copy,Plus,Pencil,Trash2,ArrowUp,ArrowDown,Play,ExternalLink} from 'lucide-react';
import type {Cycle,Kind,RecordItem,Workspace,Step} from '../types/domain';
import {duplicateCase,useSaveMutation,useRemoveMutation,errorMessage} from '../services/api';
import {Button} from '../components/ui/button';
import {Modal} from '../components/ui/dialog';
import {rememberFocus} from '../lib/focus';
import {Badge,Preconditions} from '../components/Feedback';
import {useToast} from '../components/toastContext';
import {DataTable} from '../components/DataTable';

const labels:Record<Kind,{title:string;singular:string;statuses:string[]}>={
 projects:{title:'Projects',singular:'project',statuses:['Planning','Active','Completed','Archived']},
 requirements:{title:'Requirements',singular:'requirement',statuses:['Draft','Active','Approved','Deprecated']},
 suites:{title:'Test suites',singular:'test suite',statuses:['Draft','Active','Archived']},
 cases:{title:'Test cases',singular:'test case',statuses:['Draft','Ready','Deprecated']},
 defects:{title:'Defects',singular:'defect',statuses:['Open','In Progress','Resolved','Closed','Reopened']},
};
const levels=['Critical','High','Medium','Low'];
export function EntityPage({kind,w,loading}:{kind:Kind;w:Workspace;loading:boolean}){
 const [params,setParams]=useSearchParams();
 const [limited,setLimited]=useState(params.has('quality'));
 const meta=labels[kind];const [editing,setEditing]=useState<(Partial<RecordItem>&{sourceCaseId?:string})|null>(null),[deleting,setDeleting]=useState<RecordItem|null>(null),[project,setProject]=useProjectFilter(params.get('project')??''),[status,setStatus]=useState(params.get('status')??'');
 const [remove,{isLoading:removing}]=useRemoveMutation();const toast=useToast();
 const [assignee,setAssignee]=useState('');
 const detail=params.get('detail');
 function setDetail(id:string){
  const next=new URLSearchParams(params);
  if(id)next.set('detail',id);else next.delete('detail');
  setParams(next,{replace:true});
 }

 const [severity,setSeverity]=useState(params.get('severity')??''),[priority,setPriority]=useState('');
 const projects=w.records.projects;
 const parent=(r:RecordItem)=>projects.find(p=>p.id===r.projectId);
 const editable=(r:RecordItem)=>kind==='projects'?r.role==='Owner':canTest(parent(r));
 function duplicate(source:RecordItem){
  if(detail)setDetail('');else rememberFocus();
  setEditing({...duplicateCase(source),sourceCaseId:source.id});
 }
 const developers=projects.flatMap(p=>p.members??[]).filter(m=>m.role==='Developer');
 const names=new Map(developers.map(m=>[m.id,m.name]));
 const assigned=(r:RecordItem)=>names.get(r.assigneeId??'')??'Unassigned';
 function related(path:Kind,records:RecordItem[]){
  return records.length?records.map((r,i)=><span key={r.id}>{i?', ':''}<Link className="text-link" to={'/app/'+path+'?detail='+r.id}>{label(r,true)}</Link></span>):'None';
 }
 const viewed=w.records[kind].find(r=>r.id===detail);
 const [result,setResult]=useState(params.get('result')??'');
 const latest=latestExecutions(kind==='cases'?w.executions:[]);
 const results=new Map(kind==='cases'?w.records.cases.map(tc=>[tc.id,w.unavailable?.includes('executions')?'Unavailable':resultFor(tc,latest.get(tc.id))]):[]);
 function latestBadge(tc:RecordItem,details=false){
  const run=latest.get(tc.id),value=results.get(tc.id);
  const badge=<Badge>{value}</Badge>;
  if(!run||run.projectId!==tc.projectId||value==='Unavailable')return badge;
  const reason=value!==retest?undefined:run.results?.length?'Test instructions have changed since the last execution.':'The previous instructions could not be verified.';
  return <><Link title={reason} to={'/app/executions?history='+run.id}>{badge}{details&&' · '+display(run,!!project)}</Link>
   {details&&<> · {new Date(run.createdAt).toLocaleString()}{reason&&<><br/>{reason} Previous result · {outcomeLabels[run.status]}</>}</>}</>;
 }
 const [category,setCategory]=useState('');
 const suiteCounts=kind==='suites'?suites(w):null;
 const design=['Draft','Ready','Deprecated'];
 const repository=kind==='cases'?w.records.cases.filter(c=>!project||c.projectId===project):[];
 const rows=(kind==='defects'&&limited?visibleQuality(w,project).workspace.records.defects:w.records[kind]).filter(r=>(kind!=='defects'||!category||(r.resolution||'none')===category)&&(kind!=='cases'||!result||results.get(r.id)===result)&&(!severity||(r.severity||"Unknown")===severity)&&(!priority||r.priority===priority)&&(!project||r.projectId===project)&&(status==='Current'?r.status!=='Deprecated':status==='Outstanding'?r.status!=='Closed':!status||r.status===status)&&(!assignee||(assignee==='none'?!r.assigneeId:r.assigneeId===(assignee==='me'?w.profile.id:assignee))));
 if(kind==='cases')rows.sort(caseOrder(w.records.projects));
 const columns:ColumnDef<RecordItem>[]=[
 {id:'reference',header:'ID',accessorFn:r=>display(r,!!project),cell:({row})=><button className="record-ref text-link" onClick={()=>{rememberFocus();setDetail(row.original.id)}}>{display(row.original,!!project)}</button>},
 {accessorKey:'title',header:'Title',cell:({row})=><div><button className="record-ref text-link inline-ref" onClick={()=>{rememberFocus();setDetail(row.original.id)}}>{display(row.original,!!project)}</button><strong>{row.original.title}</strong>{row.original.description&&<div className="cell-description">{row.original.description}</div>}</div>},
 ...(kind!=='projects'?[{id:'project',header:'Project',accessorFn:(r:RecordItem)=>w.records.projects.find(p=>p.id===r.projectId)?.title??'Unassigned'} as ColumnDef<RecordItem>]:[]),
 {accessorKey:'status',header:'Status',cell:({getValue})=><Badge>{String(getValue())}</Badge>},
 ...(suiteCounts?[{id:'outcomes',header:'Current case results',cell:({row})=><Segments counts={suiteCounts.get(row.original.id)??[]}/>} as ColumnDef<RecordItem>]:[]),
 ...(kind==='cases'?[{id:'latestResult',header:'Latest Result',accessorFn:r=>results.get(r.id),cell:({row})=>latestBadge(row.original)} as ColumnDef<RecordItem>]:[]),
 ...(kind==='defects'?[{id:'resolution',header:'Resolution',accessorFn:r=>r.resolution||(['Resolved','Closed'].includes(r.status)?'Not recorded':'—')} as ColumnDef<RecordItem>]:[]),
 ...(kind==='defects'?[{id:'severity',header:'Severity',accessorFn:(r:RecordItem)=>r.severity||'Unknown'} as ColumnDef<RecordItem>]:[]),
 {accessorKey:'priority',header:'Priority'},
 ...(kind==='cases'?[{id:'steps',header:'Steps',accessorFn:(r:RecordItem)=>r.steps.length} as ColumnDef<RecordItem>]:[]),
 ...(kind==='projects'?[{id:'role',header:'Access',accessorFn:(r:RecordItem)=>r.role==='Owner'?'Owned · Owner':'Shared · '+r.role} as ColumnDef<RecordItem>]:[]),
 ...(kind==='defects'?[{id:'assignee',header:'Assigned to',accessorFn:assigned} as ColumnDef<RecordItem>]:[]),
 {id:'actions',header:'Actions',enableSorting:false,cell:({row})=><div className="actions">
 {kind==='projects'&&<Button variant="outline" size="sm" asChild><Link to={'/app/users?project='+row.original.id}>Team</Link></Button>}
 <Button id={kind+'-details-'+row.original.id} variant="ghost" size="sm" onClick={()=>{rememberFocus();setDetail(row.original.id)}}>{kind==='defects'?'Details & status':'Details'}</Button>
 {kind==='defects'&&row.original.executionId&&<Button asChild variant="ghost" size="sm"><Link to={'/app/executions?history='+row.original.executionId} aria-label="View linked execution"><ExternalLink size={16}/>Evidence</Link></Button>}
 {editable(row.original)&&<>{kind==='cases'&&!row.original.steps.length&&<><Button variant="ghost" size="sm" disabled>Execute</Button><small className="muted">Add test steps before execution.</small></>}{kind==='cases'&&row.original.steps.length>0&&<Button asChild variant="ghost" size="sm"><Link to={'/app/executions?case='+row.original.id} aria-label={'Execute '+row.original.title}><Play size={16}/>Execute</Link></Button>}{kind==='cases'&&<Button variant="ghost" size="sm" title="Duplicate" aria-label={'Duplicate '+row.original.title} onClick={()=>duplicate(row.original)}><Copy size={15}/></Button>}<Button variant="ghost" size="sm" aria-label={'Edit '+row.original.title} onClick={()=>{rememberFocus();setEditing(row.original)}}><Pencil size={15}/></Button><Button variant="ghost" size="sm" aria-label={'Delete '+row.original.title} onClick={()=>{rememberFocus();setDeleting(row.original)}}><Trash2 size={15}/></Button></>}
 </div>}
 ];
 return <><div className="page-heading"><div><h1>{meta.title}</h1></div><div className="actions">
 {kind==='cases'&&projects.some(p=>canTest(p)&&(!project||project===p.id))&&<CaseImport projects={projects.filter(canTest)} selected={project}/>}
 {(kind==='projects'||projects.some(p=>canTest(p)&&(!project||project===p.id)))&&<Button onClick={()=>{rememberFocus();setEditing(project?{projectId:project}:{})}}><Plus size={17}/>New {meta.singular}</Button>}</div></div><div className="filter-bar">{kind!=='projects'&&<select aria-label="Filter by project" value={project} onChange={e=>setProject(e.target.value)}><option value="">All projects</option>{w.records.projects.map(p=><option key={p.id} value={p.id}>{label(p)}</option>)}</select>}<select aria-label="Filter by status" value={status} onChange={e=>setStatus(e.target.value)}><option value="">All statuses</option>{kind==='cases'&&<option>Current</option>}{kind==='defects'&&<option>Outstanding</option>}{meta.statuses.map(s=><option key={s}>{s}</option>)}</select> {kind==='cases'&&<select aria-label="Filter by latest result" value={result} onChange={e=>setResult(e.target.value)}><option value="">All results</option>{[...Object.values(outcomeLabels),'Not Run',retest].map(s=><option key={s}>{s}</option>)}</select>}
 {kind==='defects'&&<select aria-label="Filter by assignee" value={assignee} onChange={e=>setAssignee(e.target.value)}>
 <option value="">All assignees</option><option value="me">Assigned to me</option><option value="none">Unassigned</option>
 {[...names].map(([id,name])=><option key={id} value={id}>{name}</option>)}</select>}
 {kind==='defects'&&<><select aria-label="Filter by resolution" value={category} onChange={e=>setCategory(e.target.value)}><option value="">All resolutions</option>{resolutions.map(v=><option key={v}>{v}</option>)}<option value="none">No resolution recorded</option></select>
 <select aria-label="Filter by severity" value={severity} onChange={e=>setSeverity(e.target.value)}><option value="">All severities</option>{[...levels,'Unknown'].map(v=><option key={v}>{v}</option>)}</select>
 <select aria-label="Filter by priority" value={priority} onChange={e=>setPriority(e.target.value)}><option value="">All priorities</option>{levels.map(v=><option key={v}>{v}</option>)}</select></>}</div>
 {kind==='cases'&&<section className="panel q-prep"><strong>Preparation · All design statuses</strong>{repository.length?<Segments counts={design.map(s=>repository.filter(c=>c.status===s).length)} names={design} choose={setStatus}/>:<p>No cases yet.</p>}</section>}
 {kind==='defects'&&<section className="panel"><ResolutionChart w={w} project={project} choose={s=>{setLimited(true);setCategory(s);setStatus('Closed');setSeverity('');setPriority('');setAssignee('')}}/>
 {limited&&visibleQuality(w,project).restricted&&<Button variant="outline" onClick={()=>setLimited(false)}>Return to module scope</Button>}</section>}
 <DataTable references={r=>[r]} data={rows} columns={columns} label={meta.title.toLowerCase()} singular={meta.singular} tableClassName={kind==='cases'?'case-list':undefined}/>
 {viewed&&<Modal open aiRecord={viewed.id} wide={kind==='defects'} title={label(viewed,!!project)} description={[parent(viewed)?.title||meta.title,viewed.status].join(' / ')} onClose={()=>setDetail('')}>
 <p style={{whiteSpace:'pre-wrap'}}>{viewed.description||'No description provided.'}</p>
 {kind==='cases'&&<Preconditions text={viewed.preconditions}/>}
 <p>Priority{kind==='defects'?' (urgency)':''} · <Badge>{viewed.priority}</Badge></p>
 {kind==='requirements'&&<p role="status">{w.unavailable?.includes('cases')?(loading?'Loading linked cases…':'Linked cases unavailable'):<>Linked cases · {related('cases',w.records.cases.filter(c=>c.requirementIds.includes(viewed.id)))}</>}</p>}
 {kind==='suites'&&<p>Test cases · {related('cases',w.records.cases.filter(c=>c.suiteId===viewed.id))}</p>}
 {kind==='defects'&&<><Gallery items={viewed.attachments}/><Gallery label="Linked execution screenshots" items={w.executions.find(e=>e.id===viewed.executionId)?.attachments}/><p>Assigned to: {assigned(viewed)}</p><p>Case: {related('cases',w.records.cases.filter(c=>c.id===viewed.caseId))}</p>
 <Lifecycle key={viewed.id+viewed.updatedAt} d={viewed} w={w} qa={editable(viewed)}/>
 {viewed.executionId&&<Link to={'/app/executions?history='+viewed.executionId}>{display(w.executions.find(e=>e.id===viewed.executionId),true)} View original failed execution</Link>}</>}
 {kind==='cases'&&<><p>Latest Result · {latestBadge(viewed,true)}</p><p>Suite: {related('suites',w.records.suites.filter(c=>c.id===viewed.suiteId))}</p>
 <p>Requirements: {related('requirements',w.records.requirements.filter(r=>viewed.requirementIds.includes(r.id)))}</p>
 {viewed.steps.length?<table className="case-steps">
 <caption>Test Steps</caption>
 <thead><tr><th scope="col">Step</th><th scope="col">Action</th><th scope="col">Expected Result</th></tr></thead>
 <tbody>{viewed.steps.map((step,i)=><tr key={step.id}><th scope="row">{i+1}</th><td>{step.action}</td><td>{step.expected}</td></tr>)}</tbody>
 </table>:<><h3>Test Steps</h3><p>No test steps yet.</p></>}{editable(viewed)&&<Button variant="outline" size="sm" onClick={()=>duplicate(viewed)}><Copy size={15}/>Duplicate</Button>}</>}</Modal>}
 {editing&&(!editing.id||rows.some(r=>r.id===editing.id&&editable(r)))&&<RecordForm sourceCaseId={editing.sourceCaseId} kind={kind} item={editing} w={w} onClose={()=>setEditing(null)}/>}
 <Modal open={!!deleting&&rows.some(r=>r.id===deleting.id&&editable(r))} onClose={()=>{if(!removing)setDeleting(null)}} title={'Delete '+meta.singular+'?'} description="This removes the saved record. Linked execution history is protected."><p>Delete <strong>{deleting&&label(deleting,!!project)}</strong>? This cannot be undone.</p><div className="dialog-actions"><Button variant="outline" onClick={()=>setDeleting(null)} disabled={removing}>Cancel</Button><Button variant="destructive" disabled={removing} onClick={async()=>{if(!deleting)return;try{await remove({kind,id:deleting.id,updatedAt:deleting.updatedAt}).unwrap();setDeleting(null);toast('Record deleted.')}catch(e){toast(errorMessage(e),true)}}}>Delete record</Button></div></Modal></>;
}
const formSchema=z.object({severity:z.string(),reproduction:z.string(),expectedBehavior:z.string(),actualBehavior:z.string(),environment:z.string(),title:z.string().trim().min(1,'Enter a title.').max(160),description:z.string(),preconditions:z.string(),projectId:z.string(),suiteId:z.string(),status:z.string(),priority:z.string(),assigneeId:z.string(),caseId:z.string()});
type Values=z.infer<typeof formSchema>;
function RecordForm({kind,item,w,onClose,sourceCaseId}:{sourceCaseId?:string;kind:Kind;item:Partial<RecordItem>;w:Workspace;onClose:()=>void}){
 const caseLocked=!!item.id&&!!(item.executionId||item.status!=='Open'||item.resolvedAt||item.verificationExecutionId||item.history);
 const meta=labels[kind],toast=useToast();const [save,{isLoading}]=useSaveMutation(),[failure,setFailure]=useState('');
 const [steps,setSteps]=useState<Step[]>(item.steps??[]),[requirements,setRequirements]=useState<string[]>(item.requirementIds??[]);
 const {register,handleSubmit,control,setValue,formState:{errors}}=useForm<Values>({resolver:zodResolver(formSchema),defaultValues:{severity:item.severity??(item.id?'':'Medium'), reproduction:item.reproduction??'', expectedBehavior:item.expectedBehavior??'', actualBehavior:item.actualBehavior??'', environment:item.environment??'', title:item.title??'',description:item.description??'',preconditions:item.preconditions??'',assigneeId:item.assigneeId??'',projectId:item.projectId??w.records.projects.find(canTest)?.id??'',suiteId:item.suiteId??'',status:item.status??meta.statuses[0],priority:item.priority??'Medium',caseId:item.caseId??''}});
 const projectId=useWatch({control,name:'projectId'});
 const images=useImages();
 const submitting=useRef(false);
 async function submit(event:React.FormEvent<HTMLFormElement>){
  await handleSubmit(async values=>{if(submitting.current)return;setFailure('');if(kind==='cases'&&values.status==='Ready'&&!steps.length){setFailure('Add at least one test step before marking this case Ready.');return}
 if(kind==='cases'&&steps.some(step=>!step.action.trim()||!step.expected.trim())){setFailure('Enter an action and expected result for every step.');return}
 submitting.current=true;
 try{await save({kind,sourceCaseId,files:images.files,removeImages:kind==='defects'?images.removeImages:undefined,value:{...item,...values,steps,requirementIds:requirements}}).unwrap();toast(sourceCaseId?'Test case created.':(item.id?'Updated ':'Created ')+meta.singular+'.');onClose()}catch(e){submitting.current=false;setFailure(errorMessage(e))}})(event);
 }
 const move=(i:number,delta:number)=>setSteps(old=>{const next=[...old];[next[i],next[i+delta]]=[next[i+delta],next[i]];return next});
 return <Modal open onClose={()=>{if(!isLoading)onClose()}} title={sourceCaseId?'Duplicate Test Case':(item.id?'Edit ':'New ')+meta.singular} wide={kind==='cases'}><form onSubmit={submit} noValidate>{failure&&<div className="error-box" role="alert">{failure}</div>}<label className="field" htmlFor="record-title"><strong>Title *</strong><input required id="record-title" {...register('title')} aria-invalid={!!errors.title} aria-describedby={errors.title?'title-error':undefined} autoFocus/>{errors.title&&<small id="title-error" className="error-text" role="alert">{errors.title.message}</small>}</label><label className="field">Description<textarea rows={3} {...register('description')} placeholder="Add context, acceptance criteria or reproduction details…"/></label>
 {kind==='cases'&&<label className="field">Preconditions (optional)<textarea rows={3} maxLength={20000} {...register('preconditions')} placeholder="Conditions required before executing this test."/></label>}
 <div className="form-grid">{kind!=='projects'&&<label className="field"><strong>Project *</strong><select required disabled={!!item.id||!!sourceCaseId} {...register('projectId')} onChange={e=>{void register('projectId').onChange(e);setRequirements([]);setValue('suiteId','');setValue('caseId','');setValue('assigneeId','')}}><option value="">Choose project</option>{w.records.projects.filter(canTest).map(p=><option value={p.id} key={p.id}>{label(p)}</option>)}</select></label>}{kind!=='defects'&&<label className="field">Status<select disabled={!!sourceCaseId} {...register('status')}>{meta.statuses.map(s=><option key={s}>{s}</option>)}</select></label>}
 {kind==='defects'&&<label className="field">Severity<select {...register('severity')}><option value="">Unknown</option>{levels.map(v=><option key={v}>{v}</option>)}</select></label>}<label className="field">Priority<select {...register('priority')}>{['Low','Medium','High','Critical'].map(s=><option key={s}>{s}</option>)}</select></label>{kind==='cases'&&<label className="field">Suite<select {...register('suiteId')}><option value="">No suite</option>{w.records.suites.filter(s=>s.projectId===projectId).map(s=><option key={s.id} value={s.id}>{label(s,true)}</option>)}</select></label>}{kind==='defects'&&<label className="field">Assigned developer<select {...register('assigneeId')}><option value="">Unassigned</option>
 {w.records.projects.find(p=>p.id===projectId)?.members?.filter(m=>m.role==='Developer').map(m=><option key={m.id} value={m.id}>{m.name} ({m.email})</option>)}</select></label>}{kind==='defects'&&<label className="field">Related test case<select disabled={caseLocked} {...register('caseId')}><option value="">No case</option>{w.records.cases.filter(c=>c.projectId===projectId).map(c=><option key={c.id} value={c.id}>{label(c,true)}</option>)}</select>
 {caseLocked&&<small className="muted">{item.executionId?'The case is fixed by the original failed execution.':'The case can only change on an Open defect without resolution history.'}</small>}</label>}</div>
 {kind==='cases'&&<><fieldset className="requirement-picker"><legend>Linked requirements</legend>{w.records.requirements.filter(r=>r.projectId===projectId).map(r=><label key={r.id}><input type="checkbox" checked={requirements.includes(r.id)} onChange={e=>setRequirements(old=>e.target.checked?[...old,r.id]:old.filter(id=>id!==r.id))}/>{label(r,true)}</label>)}{!w.records.requirements.some(r=>r.projectId===projectId)&&<p className="muted">Add requirements to this project to link coverage.</p>}</fieldset><div className="section-heading"><h3>Test steps</h3><Button variant="outline" size="sm" onClick={()=>setSteps(old=>[...old,{id:crypto.randomUUID(),action:'',expected:''}])}><Plus size={15}/>Add step</Button></div>{steps.map((step,i)=><div className="step-editor" key={step.id}><span className="step-number">{i+1}</span><div className="form-grid"><label className="field">Action<textarea value={step.action} onChange={e=>setSteps(old=>old.map(s=>s.id===step.id?{...s,action:e.target.value}:s))} rows={2}/></label><label className="field">Expected result<textarea value={step.expected} onChange={e=>setSteps(old=>old.map(s=>s.id===step.id?{...s,expected:e.target.value}:s))} rows={2}/></label></div><div className="step-actions"><Button variant="ghost" size="sm" disabled={i===0} aria-label={'Move step '+(i+1)+' up'} onClick={()=>move(i,-1)}><ArrowUp size={15}/></Button><Button variant="ghost" size="sm" disabled={i===steps.length-1} aria-label={'Move step '+(i+1)+' down'} onClick={()=>move(i,1)}><ArrowDown size={15}/></Button><Button variant="ghost" size="sm" aria-label={'Remove step '+(i+1)} onClick={()=>setSteps(old=>old.filter(s=>s.id!==step.id))}><Trash2 size={15}/></Button></div></div>)}{!steps.length&&<p className="muted">Add at least one step to mark this case Ready or run it.</p>}</>}
 {kind==='defects'&&<>
 <label className="field">Environment<input {...register('environment')}/></label>
 <label className="field">Steps to reproduce<textarea {...register('reproduction')}/></label>
 <div className="form-grid"><label className="field">Expected behavior<textarea {...register('expectedBehavior')}/></label><label className="field">Actual behavior<textarea {...register('actualBehavior')}/></label></div></>}
 {kind==='defects'&&<Picker items={item.attachments} state={images} disabled={isLoading}/>}
 <div className="dialog-actions"><Button variant="outline" disabled={isLoading} onClick={onClose}>Cancel</Button><Button type="submit" disabled={isLoading}>{isLoading?'Saving…':'Save '+meta.singular}</Button></div></form></Modal>;
}

function Lifecycle({d,w,qa}:{d:RecordItem;w:Workspace;qa:boolean}){
 const [advance,{isLoading}]=useAdvanceMutation(),toast=useToast();
 const [notes,setNotes]=useState(''),[reason,setReason]=useState(''),[error,setError]=useState('');
 const [resolution,choose]=useState<Resolution|''>(''),[query,search]=useState(''),[target,pick]=useState('');
 const project=w.records.projects.find(p=>p.id===d.projectId);
 const owner=project?.role==='Owner';
 const needsProposer=owner&&(project.members?.length??0)>1&&(resolution==="Won't Fix"||!project.members?.some(m=>m.role==='QA Tester'));
 const prompts:Record<Resolution,string>={Fixed:'Resolution details',Duplicate:'Reason for duplication','Not a Bug':'Explain expected behavior and cite the requirement if available','Cannot Reproduce':'Describe investigation conditions and observations',"Won't Fix":'Business or technical justification'};
 const fixed=d.resolution==='Fixed';
 const originals=resolution==='Duplicate'?w.records.defects.filter(b=>b.projectId===d.projectId&&b.id!==d.id&&!b.duplicateOfId&&label(b).toLowerCase().includes(query.trim().toLowerCase())):[];
 const original=w.executions.find(e=>e.id===d.executionId);
 const latest=latestExecutions(w.executions.filter(e=>e.projectId===d.projectId&&e.createdAt>(d.resolvedAt||d.updatedAt))).get(d.caseId);
 const tc=w.records.cases.find(c=>c.id===d.caseId&&c.projectId===d.projectId);
 const current=tc?resultFor(tc,latest):undefined;
 const working=qa||d.assigneeId===w.profile.id;
 const cycles:Cycle[]=JSON.parse(d.history||'[]');
 const date=(v?:string)=>v?new Date(v).toLocaleString():'';
 function evidence(c:Cycle){
  const run=w.executions.find(e=>e.id===c.verificationExecutionId);
  const source=w.records.defects.find(b=>b.projectId===d.projectId&&b.id===c.duplicateOfId);
  return <>
   {(c.resolution||c.resolutionNotes||c.resolvedAt||c.reopenedAt||c===d&&['Resolved','Closed'].includes(d.status))&&<p><strong>Resolution · {c.resolution||'Not recorded'}</strong>{c.resolvedBy&&' · '+c.resolvedBy} {date(c.resolvedAt)}<br/>{c.resolutionNotes}</p>}
   {source&&<p>Original defect · <Link className="text-link" to={'/app/defects?detail='+source.id}>{label(source)}</Link></p>}
   {c.verifiedAt&&<p><strong>{c.resolution==='Fixed'?'Verified':'Reviewed'} · {date(c.verifiedAt)}</strong> {c.reviewedBy} {c.verificationNotes}</p>}
   {run&&<><Link to={'/app/executions?history='+run.id}>{display(run,true)} View verification execution</Link>{contextText(run)&&<p>Verification · {contextText(run)}</p>}<Gallery label="Verification screenshots" items={run.attachments}/></>}
   {c.reopenedAt&&<p><strong>Reopened · {date(c.reopenedAt)}</strong> {c.reopenedBy} {c.reopeningReason}</p>}
  </>;
 }
 async function change(status:string){
  setError('');
  const extra=status==='Resolved'?{resolution,resolutionNotes:notes,duplicateOfId:resolution==='Duplicate'?target:undefined}:status==='Reopened'?{reopeningReason:reason}:status==='Closed'?{verificationNotes:notes,verificationExecutionId:fixed&&d.caseId?latest?.id:undefined}:{};
  try{await advance({id:d.id,updatedAt:d.updatedAt,status,...extra}).unwrap();toast('Defect updated.')}catch(e){setError(errorMessage(e))}
 }
 return <div style={{overflowWrap:'anywhere',whiteSpace:'pre-wrap'}}>
 <p>Severity (impact) · <Badge>{d.severity||'Unknown'}</Badge> · Environment · {d.environment||'Unspecified'}</p>
 <h3>Steps to reproduce</h3>{d.reproduction&&<p>{d.reproduction}</p>}
 {original&&contextText(original)&&<p>Original run · {contextText(original)}</p>}
 {original?.results.map((r,i)=><article className="snapshot-step" key={r.id}><strong>{i+1}. {r.action} · {r.outcome}</strong><p>Expected behavior · {r.expected}</p><p>Actual behavior · {r.actual||'Not recorded'}</p></article>)}
 {original?.notes&&<p>{original.notes}</p>}
 {!original&&!d.reproduction&&<p>Not recorded</p>}
 {d.expectedBehavior&&<p>Expected behavior · {d.expectedBehavior}</p>}
 {d.actualBehavior&&<p>Actual behavior · {d.actualBehavior}</p>}
 {cycles.map((c,i)=><details key={i} open={i===cycles.length-1}><summary>Previous cycle {i+1}</summary>{evidence(c)}</details>)}
 {evidence(d)}
 {working&&['Open','Reopened'].includes(d.status)&&<Button disabled={isLoading} onClick={()=>change('In Progress')}>Start work</Button>}
 {working&&d.status==='In Progress'&&<>
 <label className="field">Resolution<select value={resolution} onChange={e=>{choose(e.target.value as Resolution|'');pick('');search('');setError('')}}><option value="">Select a resolution</option>{resolutions.map(v=><option key={v}>{v}</option>)}</select></label>
 {needsProposer?<p>You are the only eligible reviewer. A QA tester or the assigned developer must propose this resolution.</p>:<>
 {resolution==='Duplicate'&&<>
 <label className="field">Search defects<input type="search" placeholder="ID or title" value={query} onChange={e=>{search(e.target.value);pick('')}}/></label>
 <label className="field">Original Defect<select value={target} onChange={e=>pick(e.target.value)}><option value="">Select the original defect</option>{originals.map(b=><option value={b.id} key={b.id}>{label(b)}</option>)}</select></label></>}
 <label className="field">Resolution notes<textarea maxLength={5000} value={notes} onChange={e=>setNotes(e.target.value)} placeholder={resolution?prompts[resolution]:'Enter resolution details'}/></label>
 <Button disabled={isLoading||!resolution||notes.trim().length<5||resolution==='Duplicate'&&!target} onClick={()=>change('Resolved')}>Mark resolved</Button></>}</>}
 {qa&&['In Progress','Reopened'].includes(d.status)&&<Button variant="outline" disabled={isLoading} onClick={()=>change('Open')}>Return to Open</Button>}
 {qa&&d.status==='Resolved'&&(!d.resolution||!d.resolvedById?<p>Reopen this defect to record a resolution before closure.</p>:d.resolvedById===w.profile.id&&(!owner||project.members?.length!==1)?<p>Another authorized reviewer must approve your proposal.</p>:d.resolution==="Won't Fix"&&!owner?<p>Only the project owner can approve this resolution.</p>:<>
 {fixed&&d.caseId&&<><p>Latest retest · {latest?current:'Pending'} · A passing retest is required.</p>{latest&&contextText(latest)&&<p>Latest retest · {contextText(latest)}</p>}
 {tc?.steps.length?<Button asChild variant="outline"><Link to={'/app/executions?case='+d.caseId}>Retest</Link></Button>:<span>Add test steps before execution.</span>}
 {latest&&<Link to={'/app/executions?history='+latest.id}>{display(latest,true)} Review retest</Link>}</>}
 <label className="field">{fixed?'Verification notes':'Review notes'}<textarea maxLength={5000} value={notes} onChange={e=>setNotes(e.target.value)} placeholder={!fixed||d.caseId?'Optional':'Describe manual verification (at least 5 characters)'}/></label>
 <Button disabled={isLoading||fixed&&(d.caseId?current!=='Passed':notes.trim().length<5)} onClick={()=>change('Closed')}>{fixed?'Close defect':d.resolution==="Won't Fix"?'Approve and close':'Accept and close'}</Button></>)}
 {qa&&['Resolved','Closed'].includes(d.status)&&<><label className="field">Reopening reason<textarea value={reason} onChange={e=>setReason(e.target.value)} placeholder="Describe the regression (at least 5 characters)"/></label>
 <Button variant="outline" disabled={isLoading||reason.trim().length<5} onClick={()=>change('Reopened')}>Reopen defect</Button></>}
 {error&&<p role="alert">{error}</p>}
 </div>;
}
