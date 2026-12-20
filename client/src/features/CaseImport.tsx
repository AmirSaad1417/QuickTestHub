import {useRef,useState} from 'react';
import {Button} from '../components/ui/button';
import {Modal} from '../components/ui/dialog';
import {useToast} from '../components/toastContext';
import {rememberFocus} from '../lib/focus';
import {label} from '../services/references';
import {workspaceApi,errorMessage} from '../services/api';
import type {RecordItem} from '../types/domain';

const template=[
 'Case Key,Title,Description,Preconditions,Priority,Suite,Requirements,Step,Action,Expected Result',
 'C1,Valid login,,Active account,High,TS-001,REQ-001,1,Open login page,Login form appears',
 'C1,,,,,,,2,Enter valid credentials,Input accepted',
 'C1,,,,,,,3,Click Login,Dashboard opens',
 'C2,Invalid login,,,High,TS-001,REQ-001,1,Submit invalid credentials,Access denied'
].join('\r\n');

export function CaseImport({projects,selected}:{projects:RecordItem[];selected:string}){
 const [project,setProject]=useState('');
 return <>
  <Button variant="outline" onClick={()=>{rememberFocus();setProject(selected||projects[0].id)}}>Import CSV</Button>
  {projects.some(p=>p.id===project)&&<ImportDialog key={project} project={project} projects={projects} change={setProject}/>}
 </>;
}

function ImportDialog({projects,project,change}:{projects:RecordItem[];project:string;change:(id:string)=>void}){
 const [preview,result]=workspaceApi.usePreviewCasesMutation();
 const [confirm,saving]=workspaceApi.useImportCasesMutation();
 const file=useRef<HTMLInputElement>(null),toast=useToast();
 const [error,setError]=useState('');
 const data=result.data,invalid=data?.cases.filter(c=>c.invalid).length??0;
 const busy=saving.isLoading;
 function close(){if(!busy)change('')}
 async function submit(){
  const csv=file.current?.files?.[0];
  if(!csv||!data?.token||busy)return;
  try{
   const {refs}=await confirm({project,csv,token:data.token}).unwrap();
   toast(refs.length+' test case'+(refs.length===1?'':'s')+' imported successfully. '+refs[0]+(refs.length>1?' – '+refs.at(-1):''));
   change('');
  }catch(e){
   result.reset();
   if(file.current)file.current.value='';
   const status=(e as {status?:unknown}).status;
   setError(typeof status==='number'&&status<500?errorMessage(e):'Import outcome unknown. Check the case list before importing again.');
  }
 }
 return <Modal open onClose={close} title="Import CSV">
  <div style={{display:'grid',gap:12,overflowWrap:'anywhere',gridTemplateColumns:'minmax(0,1fr)'}}>
   <label>Project<select disabled={busy} value={project} onChange={e=>change(e.target.value)}>{projects.map(p=><option key={p.id} value={p.id}>{label(p)}</option>)}</select></label>
   <a className="text-link" download="test-cases.csv" href={'data:text/csv;charset=utf-8,'+encodeURIComponent('\uFEFF'+template)}>Download CSV Template</a>
   <p className="small muted">Case Key groups rows into one Draft. Use existing suite and requirement IDs from this project or leave them blank. Separate requirements with semicolons.</p>
   <label>CSV file (UTF-8, up to 2 MB)<input ref={file} type="file" accept=".csv,text/csv" disabled={busy} style={{maxWidth:'100%'}} onChange={e=>{
    result.reset();setError('');
    const csv=e.target.files?.[0];
    if(!csv)return;
    if(!/\.csv$/i.test(csv.name)||!csv.size||csv.size>2097152){setError('Select a non-empty .csv file up to 2 MB.');return}
    void preview({project,csv});
   }}/></label>
   {result.isLoading&&<p role="status">Validating…</p>}
   {(error||result.error)&&<p role="alert" className="error-box">{error||errorMessage(result.error)}</p>}
   {data&&<>
    <p role="status">{data.cases.length} {data.cases.length===1?'case':'cases'} · {data.totalSteps} {data.totalSteps===1?'step':'steps'} · {data.cases.length-invalid} valid · {invalid} invalid</p>
    {!!data.errors.length&&<p role="alert">Correct the errors before importing.</p>}
    <div tabIndex={0} role="region" aria-label="Import preview" style={{maxHeight:'30vh',overflow:'auto'}}>
     {data.errors.map((s,i)=><p className="error-box" key={i}>{s}</p>)}
     {data.warnings.map(s=><p key={s}><strong>Possible duplicate</strong> · {s}</p>)}
     {data.cases.map(c=><p key={c.row}>Row {c.row} · {c.title||'Missing title'} · {c.steps} {c.steps===1?'step':'steps'}{c.invalid?' · Invalid':''}</p>)}
    </div>
   </>}
  </div>
  <div className="dialog-actions"><Button variant="outline" disabled={busy} onClick={close}>Cancel</Button>
   <Button disabled={!data?.token||busy||result.isLoading} onClick={()=>void submit()}>{busy?'Importing…':'Import'}</Button></div>
 </Modal>;
}
