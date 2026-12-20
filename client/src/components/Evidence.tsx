import type {useImages} from './useImages';
import {useEffect,useState} from 'react';
import type {Attachment} from '../types/domain';
import {Button} from './ui/button';
import {Modal} from './ui/dialog';

function Picture({file,remove}:{file:File|Attachment;remove?:()=>void}){
 const [full,zoom]=useState(false),[open,show]=useState(false),[broken,fail]=useState(false),[preview,setPreview]=useState('');
 useEffect(()=>{
  if(!(file instanceof File))return;
  const reader=new FileReader();
  reader.onload=()=>setPreview(String(reader.result));
  reader.onerror=()=>fail(true);
  reader.readAsDataURL(file);
  return ()=>reader.abort();
 },[file]);
 const saved='id' in file;
 const src=saved?(import.meta.env.VITE_API_URL||'/api')+'/attachments/'+file.id:preview;
 return <div className="picture">
 {broken?<span role="status">Image unavailable</span>:src&&<button type="button" onClick={()=>show(true)} aria-label={'Preview '+file.name}><img src={src} alt={file.name} onError={()=>fail(true)}/></button>}
 <small>{file.name}</small>
 {saved&&!broken&&<a href={src+'?download=1'} download={file.name}>Download</a>}
 {remove&&<Button variant="outline" size="sm" aria-label={'Remove '+file.name} onClick={remove}>Remove</Button>}
 {open&&<Modal open wide title="Screenshot" description={file.name} onClose={()=>show(false)}><Button variant="outline" onClick={()=>zoom(!full)}>{full?'Fit to window':'Original size'}</Button><div className={'image-zoom'+(full?' full':'')} tabIndex={full?0:undefined}><img src={src} alt={file.name}/></div></Modal>}
 </div>;
}
export function Gallery({items,label='Screenshots'}:{items?:Attachment[];label?:string}){
 return items?.length?<section><h3>{label}</h3><div className="pictures">{items.map(a=><Picture key={a.id} file={a}/>)}</div></section>:null;
}
export function Picker({items=[],state,disabled}:{items?:Attachment[];state:ReturnType<typeof useImages>;disabled:boolean}){
 const {files,setFiles,removeImages,mark}=state;
 const [error,setError]=useState('');
 const saved=items.filter(a=>!removeImages.includes(a.id));
 function add(list:FileList){
  if(disabled)return;
  const next=Array.from(list);
  if(next.length+files.length+saved.length>5)return setError('Maximum five screenshots.');
  if(next.some(f=>!['image/png','image/jpeg','image/webp'].includes(f.type)||!f.size||f.size>5242880))return setError('Choose PNG, JPEG or WebP images up to 5 MB each.');
  setFiles([...files,...next]);setError('');
 }
 return <fieldset disabled={disabled}><legend>Screenshots</legend>
 <label className="drop-zone" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();add(e.dataTransfer.files)}}>
 Drop images here or choose files · PNG, JPEG or WebP · 5 MB each · up to 5
 <input type="file" aria-label="Choose screenshots" multiple accept="image/png,image/jpeg,image/webp" onChange={e=>{if(e.target.files)add(e.target.files);e.target.value=''}}/></label>
 {error&&<p role="alert" className="error-box">{error}</p>}
 <div className="pictures">{saved.map(a=><Picture key={a.id} file={a} remove={()=>mark([...removeImages,a.id])}/>)}
 {files.map((f,i)=><Picture key={f.name+i+f.lastModified} file={f} remove={()=>setFiles(files.filter((_,j)=>j!==i))}/>)}</div>
 {removeImages.length>0&&<Button variant="ghost" onClick={()=>{if(files.length+items.length>5)return setError('Remove new images before restoring saved screenshots.');mark([]);setError('')}}>Undo saved removals ({removeImages.length})</Button>}
 {disabled&&files.length>0&&<p role="status">Uploading screenshots…</p>}</fieldset>;
}
