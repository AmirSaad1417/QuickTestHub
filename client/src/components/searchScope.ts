import {createContext,useContext,useEffect,useState} from 'react';

export const SearchScope=createContext<(project:string)=>void>(()=>{});
export function useProjectFilter(initial=''){
 const filter=useState(initial);
 const publish=useContext(SearchScope);
 const [project]=filter;
 useEffect(()=>{
  publish(project);
  return ()=>publish('');
 },[publish,project]);
 return filter;
}
