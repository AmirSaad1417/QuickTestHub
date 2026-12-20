import {useState} from 'react';
import {Link,Navigate,useNavigate,useLocation} from 'react-router-dom';
import {useDispatch} from 'react-redux';
import {useForm} from 'react-hook-form';
import {zodResolver} from '@hookform/resolvers/zod';
import {z} from 'zod';
import {Eye,EyeOff} from 'lucide-react';
import {Button} from '../components/ui/button';
import {workspaceApi,useMeQuery,useLoginMutation,useRegisterMutation,errorMessage} from '../services/api';
export function Auth({mode}:{mode:'login'|'register'}){
 const [show,setShow]=useState(false),[failure,setFailure]=useState('');const navigate=useNavigate(),location=useLocation(),dispatch=useDispatch();
 const {data:user,isLoading,error:sessionError,refetch}=useMeQuery(undefined,{refetchOnMountOrArgChange:true});
 const [login,{isLoading:loggingIn}]=useLoginMutation(),[signUp,{isLoading:registering}]=useRegisterMutation();
 const schema=z.object({name:z.string(),email:z.email('Enter a valid email.'),password:z.string(),confirm:z.string()}).superRefine((v,ctx)=>{
  if(mode==='register'&&!v.name.trim())ctx.addIssue({code:'custom',path:['name'],message:'Enter your name.'});
  if(v.password.length<8||new TextEncoder().encode(v.password).length>72)ctx.addIssue({code:'custom',path:['password'],message:'Use at least 8 characters and at most 72 bytes.'});
  if(mode==='register'&&v.password!==v.confirm)ctx.addIssue({code:'custom',path:['confirm'],message:'Passwords do not match.'});
 });
 const {register,handleSubmit,reset,formState:{errors}}=useForm<z.infer<typeof schema>>({resolver:zodResolver(schema),defaultValues:{name:'',email:'',password:'',confirm:''}});
 if(isLoading)return <div className="loading-state" role="status">Checking your session…</div>;
 if(user)return <Navigate to="/app/dashboard" replace/>;
 const submit=handleSubmit(async v=>{setFailure('');try{
  if(mode==='register'){await signUp({name:v.name.trim(),email:v.email,password:v.password}).unwrap();reset();navigate('/login',{replace:true,state:{registered:true}})}
  else{await login({email:v.email,password:v.password}).unwrap();reset();dispatch(workspaceApi.util.resetApiState());navigate('/app/dashboard',{replace:true})}
 }catch(e){setFailure(errorMessage(e))}});
 return <main className="auth-page"><section className="auth-form-section"><div className="auth-card"><Link className="brand" to="/"><span className="brand-mark">Q</span>QuickTestHub</Link>
 <h1>{mode==='login'?'Sign in':'Create account'}</h1>
 {sessionError&&<div className="error-box" role="alert">{errorMessage(sessionError)} <Button variant="ghost" size="sm" onClick={()=>void refetch()}>Retry connection</Button></div>}{location.state?.registered&&<div className="info-box" role="status">Account created. Sign in to continue.</div>}<form noValidate onSubmit={submit}>{(['name','email','password','confirm'] as const).filter(f=>f==='email'||(f==='name'&&mode==='register')||f==='password'||(f==='confirm'&&mode==='register')).map(field=><label className="field" key={field} htmlFor={'auth-'+field}>{field==='confirm'?'Confirm password':field==='name'?'Full name':field.charAt(0).toUpperCase()+field.slice(1)}<div className="password-wrap"><input id={'auth-'+field} type={field==='email'?'email':field==='password'||field==='confirm'?show?'text':'password':'text'} autoComplete={field==='password'?mode==='login'?'current-password':'new-password':field==='confirm'?'new-password':field==='email'?'email':'name'} {...register(field)} aria-invalid={!!errors[field]} aria-describedby={errors[field]?'error-'+field:undefined}/>{field==='password'&&<button type="button" className="password-toggle" aria-label={show?'Hide password':'Show password'} aria-pressed={show} onClick={()=>setShow(!show)}>{show?<EyeOff size={17}/>:<Eye size={17}/>}</button>}</div>{errors[field]&&<small id={'error-'+field} className="error-text" role="alert">{errors[field]?.message}</small>}</label>)}{failure&&<div className="error-box" role="alert">{failure}</div>}<Button type="submit" className="full-width" disabled={loggingIn||registering}>{loggingIn||registering?'Please wait…':mode==='register'?'Create account':'Sign in'}</Button></form><p className="auth-switch">{mode==='login'?<>New here? <Link to="/register">Create an account</Link></>:<Link to="/login">Back to sign in</Link>}</p></div></section></main>;
}
