import {matches,referenceQuery,type Identified} from '../services/references';
import {useState} from 'react';
import {useSearchParams} from 'react-router-dom';
import {flexRender,getCoreRowModel,getFilteredRowModel,getPaginationRowModel,getSortedRowModel,useReactTable,type ColumnDef,type SortingState} from '@tanstack/react-table';
import {ArrowUpDown,ChevronLeft,ChevronRight,Search} from 'lucide-react';
import {Button} from './ui/button';
import {Empty} from './Feedback';
export function DataTable<T>({data,columns,label='records',singular,tableClassName,references,pageSize=8,summary}:{pageSize?:number;summary?:(rows:T[],query:string)=>string;references?:(row:T)=>Identified[];data:T[];columns:ColumnDef<T>[];label?:string;singular?:string;tableClassName?:string}){
 const [params,setParams]=useSearchParams();
 const [sorting,setSorting]=useState<SortingState>([]);
 const search=params.get('q')??'';
 const setSearch=(value:string)=>setParams(previous=>{const next=new URLSearchParams(previous);if(value)next.set('q',value);else next.delete('q');return next},{replace:true});
 const table=useReactTable({data,columns,state:{sorting,globalFilter:search.trim()},globalFilterFn:(row,id,q:string)=>{
  const refs=references?.(row.original);
  if(refs&&referenceQuery(q))return refs.some(r=>matches(r,q));
  return String(row.getValue(id)??'').toLowerCase().includes(q.toLowerCase())||!!refs?.some(r=>matches(r,q));
 },onSortingChange:setSorting,onGlobalFilterChange:setSearch,getCoreRowModel:getCoreRowModel(),getFilteredRowModel:getFilteredRowModel(),getSortedRowModel:getSortedRowModel(),getPaginationRowModel:getPaginationRowModel(),initialState:{pagination:{pageSize}}});
 const count=table.getFilteredRowModel().rows.length;
 return <div className="table-card"><div className="table-tools"><label className="search-field"><Search size={17}/><input aria-label={'Search '+label} value={search} onChange={e=>{setSearch(e.target.value);table.setPageIndex(0)}} placeholder={'Search '+label+'…'}/></label><span className="muted">{summary?summary(table.getFilteredRowModel().rows.map(r=>r.original),search.trim()):<>{count} {count===1&&singular?singular:label}</>}</span></div>{!table.getFilteredRowModel().rows.length?<Empty title={search?'No matching records':'Nothing here yet'}>{search?'Try a different search or clear your filters.':'Add a record to begin.'}</Empty>:<div className="table-scroll" tabIndex={0} role="region" aria-label={label+' table'}><table className={tableClassName}><thead>{table.getHeaderGroups().map(group=><tr key={group.id}>{group.headers.map(h=><th key={h.id} scope="col" aria-sort={h.column.getIsSorted()==='asc'?'ascending':h.column.getIsSorted()==='desc'?'descending':undefined}>{h.column.getCanSort()?<button className="sort-button" onClick={h.column.getToggleSortingHandler()}>{flexRender(h.column.columnDef.header,h.getContext())}<ArrowUpDown size={12}/></button>:flexRender(h.column.columnDef.header,h.getContext())}</th>)}</tr>)}</thead><tbody>{table.getRowModel().rows.map(row=><tr key={row.id}>{row.getVisibleCells().map(cell=><td key={cell.id}>{flexRender(cell.column.columnDef.cell,cell.getContext())}</td>)}</tr>)}</tbody></table></div>}<div className="table-footer"><span>Page {table.getState().pagination.pageIndex+1} of {Math.max(1,table.getPageCount())}</span><div className="actions"><Button variant="outline" size="sm" disabled={!table.getCanPreviousPage()} onClick={()=>table.previousPage()} aria-label="Previous page"><ChevronLeft size={16}/></Button><Button variant="outline" size="sm" disabled={!table.getCanNextPage()} onClick={()=>table.nextPage()} aria-label="Next page"><ChevronRight size={16}/></Button></div></div></div>;
}


