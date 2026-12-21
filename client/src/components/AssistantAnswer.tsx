import type {ReactNode} from 'react';

// Only create known React elements. HTML, links and images remain inert text.
function inline(text:string){
 return text.split(/(\*\*[^*\n]+\*\*)/g).map((part,i)=>i%2?<strong key={i}>{part.slice(2,-2)}</strong>:part);
}
function cells(line:string){
 return line.trim().replace(/^\||\|$/g,'').split('|').map(cell=>cell.trim());
}
const item=/^(?:(\d+)[.)]|[-*+•])\s+(.+)/;
const heading=/^#{1,6}\s+(.+)/;
function tableAt(lines:string[],i:number){
 return lines[i].includes('|')&&lines[i+1]?.includes('|')&&cells(lines[i+1]).every(c=>/^:?-{3,}:?$/.test(c));
}
export function AssistantAnswer({text}:{text:string}){
 const lines=text.split(/\r?\n/).map(s=>s.trim());
 const blocks:ReactNode[]=[];
 for(let i=0;i<lines.length;){
  const key=i,line=lines[i];
  if(!line){i++;continue}
  const title=heading.exec(line),first=item.exec(line);
  if(tableAt(lines,i)){
   const columns=cells(line),rows:string[][]=[];
   i+=2;
   while(i<lines.length&&lines[i].includes('|'))rows.push(cells(lines[i++]));
   blocks.push(<div key={key} role="region" aria-label="Assistant table" tabIndex={0} className="answer-table">
    <table><thead><tr>{columns.map((c,k)=><th scope="col" key={k}>{inline(c)}</th>)}</tr></thead>
     <tbody>{rows.map((row,j)=><tr key={j}>{row.map((c,k)=><td key={k}>{inline(c)}</td>)}</tr>)}</tbody>
    </table></div>);
  }else if(title){
   blocks.push(<h3 key={key}>{inline(title[1])}</h3>);i++;
  }else if(first){
   const list:ReactNode[]=[];
   while(i<lines.length){
    const match=item.exec(lines[i]);
    if(!match||!!match[1]!==!!first[1])break;
    list.push(<li key={i} value={match[1]?Number(match[1]):undefined}>{inline(match[2])}</li>);
    i++;
   }
   blocks.push(first[1]?<ol key={key}>{list}</ol>:<ul key={key}>{list}</ul>);
  }else{
   i++;
   while(lines[i]&&!heading.test(lines[i])&&!item.test(lines[i])&&!tableAt(lines,i))i++;
   blocks.push(<p key={key}>{inline(lines.slice(key,i).join('\n'))}</p>);
  }
 }
 return <div className="answer">{blocks}</div>;
}
