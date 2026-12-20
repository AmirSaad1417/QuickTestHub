import {useState} from 'react';
export function useImages(){
 const [files,setFiles]=useState<File[]>([]),[removeImages,mark]=useState<string[]>([]);
 return {files,setFiles,removeImages,mark};
}
