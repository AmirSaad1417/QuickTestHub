import {label} from '../services/references';
import {useState} from 'react';
import {useSearchParams} from 'react-router-dom';
import type {Workspace,RecordItem,Member} from '../types/domain';
import {useAddMemberMutation,useRemoveMemberMutation,errorMessage} from '../services/api';
import {Button} from '../components/ui/button';
import {Modal} from '../components/ui/dialog';
import {Badge} from '../components/Feedback';
import {useToast} from '../components/toastContext';
import {rememberFocus} from '../lib/focus';

export function Teams({w}:{w:Workspace}){
 const [params,setParams]=useSearchParams();
 const projects=w.records.projects;
 const project=projects.find(p=>p.id===params.get('project'))??projects[0];
 return <><div className="page-heading"><h1>Project teams</h1></div>
 {project?<><div className="filter-bar"><label>Project <select value={project.id} onChange={e=>setParams({project:e.target.value})}>
 {projects.map(p=><option key={p.id} value={p.id}>{label(p)} · {p.role}</option>)}</select></label></div>
 <Roster key={project.id} project={project}/></>:<p>Create a project or ask an owner to add your registered email.</p>}</>;
}

function Roster({project}:{project:RecordItem}){
 const [email,setEmail]=useState(''),[role,setRole]=useState('QA Tester');
 const [selected,select]=useState<Member|null>(null);
 const [add,adding]=useAddMemberMutation(),[remove,removing]=useRemoveMemberMutation();
 const toast=useToast(),owner=project.role==='Owner',projectId=project.id;
 const busy=adding.isLoading||removing.isLoading;
 return <section className="panel"><h2>{project.title}</h2>
 {owner&&<form onSubmit={async e=>{
  e.preventDefault();if(busy)return;
  try{await add({projectId,email:email.trim(),role}).unwrap();setEmail('');toast('Member added.')}catch{/* Show mutation error below. */}
 }}>
 <p>Use an existing account’s exact email. Access starts immediately.</p>
 <div className="form-grid"><label className="field">Registered email<input type="email" required value={email} onChange={e=>setEmail(e.target.value)}/></label>
 <label className="field">Project role<select value={role} onChange={e=>setRole(e.target.value)}><option>QA Tester</option><option>Developer</option></select></label></div>
 {adding.error&&<p role="alert" className="error-box">{errorMessage(adding.error)}</p>}
 <Button type="submit" disabled={busy}>{adding.isLoading?'Adding…':'Add member'}</Button></form>}
 <div className="table-scroll" tabIndex={0} role="region" aria-label="Project members"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th>{owner&&<th>Actions</th>}</tr></thead>
 <tbody>{project.members?.map(m=><tr key={m.id}><td>{m.name}</td><td>{m.email}</td><td><Badge>{m.role}</Badge></td>
 {owner&&<td>{m.role!=='Owner'&&<Button variant="outline" size="sm" disabled={busy} aria-label={'Remove '+m.name} onClick={()=>{rememberFocus();removing.reset();select(m)}}>Remove</Button>}</td>}</tr>)}</tbody></table></div>
 <Modal open={!!selected} title="Remove member?" onClose={()=>{if(!busy)select(null)}} description="Access ends immediately and their defects become unassigned. Execution history is preserved.">
 <p>Remove {selected?.name} from {project.title}?</p>
 {removing.error&&<p role="alert">{errorMessage(removing.error)}</p>}
 <div className="dialog-actions"><Button variant="outline" disabled={busy} onClick={()=>select(null)}>Cancel</Button>
 <Button variant="destructive" disabled={busy} onClick={async()=>{
  if(!selected||busy)return;
  try{await remove({projectId,userId:selected.id}).unwrap();select(null);toast('Member removed.')}catch{/* Keep confirmation open. */}
 }}>Remove member</Button></div></Modal></section>;
}
