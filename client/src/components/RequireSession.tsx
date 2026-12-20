import {Navigate} from 'react-router-dom';
import type {ReactNode} from 'react';
import {useMeQuery,errorMessage} from '../services/api';
import {Button} from './ui/button';
export function RequireSession({children}:{children:ReactNode}){
 const {data,error,isLoading,refetch}=useMeQuery(undefined,{refetchOnMountOrArgChange:true,refetchOnFocus:true});
 if(isLoading)return <div className="loading-state" role="status">Checking your session…</div>;
 if(error)return <main className="not-found"><h1>Unable to check your session</h1><p role="alert">{errorMessage(error)}</p><Button onClick={()=>void refetch()}>Retry</Button></main>;
 return data?children:<Navigate to="/login" replace/>;
}
