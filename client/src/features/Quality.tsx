import {useMemo} from 'react';
import {Link} from 'react-router-dom';
import {LineChart,Line,XAxis,YAxis,Tooltip,CartesianGrid,ResponsiveContainer} from 'recharts';
import {colors,decisions,outcomes,quality,resolutionNames,severity} from '../services/quality';
import type {Workspace} from '../types/domain';
import type {TraceRow} from '../services/metrics';

const pct=(n:number,total:number)=>total?Math.round(n*100/total)+'%':'—';
export const limitation='Developer projects include assigned defects only.';
function Bar({n,max,color}:{n:number;max:number;color:string}){
 return <span className="q-track"><span style={{width:(max?n*100/max:0)+'%',background:color}}/></span>;
}
type Summary=ReturnType<typeof quality>;
function Donut({q}:{q:Summary}){
 if(!q.total)return <p>No current cases.</p>;
 return <div className="q-ring">
 <svg viewBox="0 0 120 120" aria-label={q.total+(q.total===1?' current case':' current cases')} role="img">
 {q.counts.map((n,i)=>n>0&&<Link key={i} tabIndex={-1} to={q.result(outcomes[i])}>
 <title>{outcomes[i]} · {n} · {pct(n,q.total)}</title>
 <circle pointerEvents="visibleStroke" cx="60" cy="60" r="48" pathLength={q.total} fill="none" strokeWidth="16" stroke={colors[i]} transform="rotate(-90 60 60)"
 strokeDasharray={n+' '+(q.total-n)} strokeDashoffset={-q.counts.slice(0,i).reduce((a,b)=>a+b,0)}/></Link>)}
 <text x="60" y="62" textAnchor="middle" fontSize="21" fontWeight="700">{q.total}</text>
 <text x="60" y="76" textAnchor="middle" fontSize="10">Cases</text></svg>
 <div>{outcomes.map((s,i)=>{
 const n=q.counts[i],label=<><i style={{background:colors[i]}}/>{s}<b>{n}</b><small>{pct(n,q.total)}</small></>;
 return n?<Link className="q-key" key={s} to={q.result(s)}>{label}</Link>:<span className="q-key" key={s}>{label}</span>;
 })}</div></div>;
}
function Coverage({q}:{q:Summary}){
 return q.requirements?q.coverage.map((m,i)=><Link className="q-coverage" key={m.label} to={q.url('rtm',{coverage:String(i)})}>
 <span>{m.label}<b>{m.text} · {m.value}/{q.requirements}</b></span>
 <Bar n={m.value} max={q.requirements} color={['#548899','#08776b','#15803d'][i]}/></Link>):<p>— No eligible requirements.</p>;
}
function Severity({q}:{q:Summary}){
 const max=Math.max(...q.bugs.severity);
 return max?severity.map((s,i)=>{
 const n=q.bugs.severity[i],row=<>{s}<Bar n={n} max={max} color={['#c83434','#c65c25','#ba800d','#46847b','#778597'][i]}/><b>{n}</b></>;
 return n?<Link className="q-bar" key={s} to={q.outstanding(s)}>{row}</Link>:i<4?<div className="q-bar" key={s}>{row}</div>:null;
 }):<p>No outstanding defects.</p>;
}
function Trend({q}:{q:Summary}){
 const date=(n:number)=>new Date(n).toISOString().slice(0,10);
 if(!q.trend.length)return <p>No executions for current cases.</p>;
 return <><div className="q-line" aria-hidden="true"><ResponsiveContainer width="100%" height="100%">
 <LineChart data={q.trend} margin={{left:0,right:28,top:8,bottom:0}}>
 <CartesianGrid vertical={false} stroke="var(--line)"/><XAxis dataKey="time" type="number" domain={['dataMin','dataMax']} ticks={q.trend.map(d=>d.time)} tickFormatter={date} minTickGap={25} fontSize={11} padding={{left:18,right:12}}/>
 <YAxis width={28} allowDecimals={false} domain={[0,'auto']} fontSize={11}/><Tooltip labelFormatter={n=>date(Number(n))}/>
 <Line name="Cases tested" type="stepAfter" dataKey="count" stroke="#08776b" strokeWidth={2.5} dot={q.trend.length<15} isAnimationActive={false}/>
 </LineChart></ResponsiveContainer></div>
 <details><summary>{q.executed} tested · First runs by UTC date{q.trend.length>=90?' (sampled)':''}</summary>
 {q.trend.map(p=><div key={p.date}>{p.date} · {p.count}</div>)}</details></>;
}
function Concerns({q}:{q:Summary}){
 return <div className="q-concerns">{q.concerns.length?q.concerns.map(c=><Link key={c.label} to={c.to}><b>{c.n}</b> {c.label==='Not run'?(c.n===1?'case not run':'cases not run'):c.n===1?c.label.replace(/(defect|case|requirement)s$/,'$1'):c.label}</Link>):'No outstanding concerns in the selected scope.'}</div>;
}
export function Dashboard({w,project}:{w:Workspace;project:string}){
 const q=useMemo(()=>quality(w,project),[w,project]);
 const cards=[
 ['Requirements',q.requirements,'Non-deprecated requirements',q.url('rtm')],
 ['Test cases',q.total,'Draft and Ready',q.url('cases',{status:'Current'})],
 ['Execution coverage',pct(q.executed,q.total),q.executed+' of '+q.total+(q.total===1?' case tested':' cases tested'),q.url('cases',{status:'Current'})],
 ['Verification rate',q.coverage[2].text,q.coverage[2].value+' of '+q.requirements+(q.requirements===1?' requirement':' requirements'),q.url('rtm')],
 ['Outstanding defects',q.bugs.open.length,q.bugs.awaiting+' awaiting review',q.outstanding()]
 ] as const;
 return <div className="quality">
 {q.bugs.restricted&&<p>{limitation}</p>}
 <div className="q-cards">{cards.map(([title,n,hint,to])=><Link key={title} className="stat-card" to={to}>{title}<strong>{n}</strong><small>{hint}</small></Link>)}</div>
 <div className="q-grid">
 <section className="panel"><h2>Current case results</h2><Donut q={q}/></section>
 <section className="panel"><h2>Requirement coverage</h2><Coverage q={q}/></section>
 <section className="panel"><h2>Outstanding defects by severity</h2><Severity q={q}/></section>
 <section className="panel"><h2>Current cases tested over time</h2><Trend q={q}/></section>
 </div>
 <section className="panel"><h2>Quality Concerns</h2><Concerns q={q}/></section>
 <div className="q-concerns"><Link to="/app/projects">Projects</Link><Link to="/app/reports">Historical attempts and reports</Link><Link to="/app/activity">Recent activity</Link></div>
 </div>;
}
export function Segments({counts,names=outcomes,choose}:{counts:number[];names?:readonly string[];choose?:(name:string)=>void}){
 const total=counts.reduce((a,b)=>a+b,0);
 if(!total)return <span>No current cases</span>;
 return <div className="q-strip"><div>{counts.map((n,i)=>n>0&&(choose?<button key={i} aria-label={names[i]+' '+n} style={{flex:n,background:colors[[3,0,4][i]]}} onClick={()=>choose(names[i])}/>:<span key={i} style={{flex:n,background:colors[i]}}/>))}</div>
 <div><b>{total} {total===1?'case':'cases'}</b>{counts.map((n,i)=>choose?<button key={i} onClick={()=>choose(names[i])}>{names[i]} {n}</button>:n>0&&<span key={i}><i style={{background:colors[i]}}/>{names[i]} {n}</span>)}</div></div>;
}
export function Resolution({w,project,choose}:{w:Workspace;project:string;choose?:(s:string)=>void}){
 const d=decisions(w,project);
 return <div className="q-resolution">
 <div><strong>Closed defects by resolution · {d.closed.length}</strong>{d.restricted&&<p>{limitation}</p>}
 {resolutionNames.map((s,i)=>{
 const n=d.resolutions[i],row=<>{s}<Bar n={n} max={Math.max(...d.resolutions)} color="#28786e"/>{n}</>;
 return n&&choose?<button className="q-bar" key={s} onClick={()=>choose(i===5?'none':s)}>{row}</button>:<div className="q-bar" key={s}>{row}</div>;
 })}</div>
 <div><strong>Verification and review</strong>
 {['Verified fixes','Awaiting review','Reopened'].map((s,i)=>{
 const a=[d.verified,d.awaiting,d.reopened];
 return <div className="q-bar" key={s}>{s}<Bar n={a[i]} max={Math.max(...a)} color={colors[[0,2,1][i]]}/>{a[i]}</div>;
 })}
 <small>Reopened includes all reasons. Verified fixes require recorded evidence.</small></div></div>;
}
export function PrintQuality({w,project}:{w:Workspace;project:string}){
 const q=quality(w,project);
 return <div className="q-print"><h2>Current quality summary</h2>
 <div className="q-grid"><div><strong>Current results · one per case</strong><Donut q={q}/></div><div><strong>Requirements</strong><Coverage q={q}/></div>
 <div><strong>Outstanding defects by severity · {q.bugs.open.length}</strong><Severity q={q}/></div>
 <div><strong>Quality concerns</strong><Concerns q={q}/></div></div>
 <Resolution w={w} project={project}/></div>;
}
export function Matrix({rows}:{rows:TraceRow[]}){
 if(!rows.length||rows.length>20)return null;
 const cases=[...new Map(rows.flatMap(r=>r.cases.map(c=>[c.id,c] as const))).values()];
 if(!cases.length||cases.length>8)return null;
 return <details className="panel"><summary>Case matrix · {cases.length} {cases.length===1?'case':'cases'}</summary><div className="table-scroll"><table>
 <thead><tr><th>Requirement</th>{cases.map(c=><th key={c.id}>{c.ref}</th>)}</tr></thead>
 <tbody>{rows.map(r=><tr key={r.requirement.id}><th>{r.requirement.ref}</th>{cases.map(c=>{
 const i=r.cases.indexOf(c);
 return <td key={c.id}>{i<0?'—':<Link className="text-link" style={{borderBottom:'3px solid '+colors[outcomes.indexOf(r.results[i] as typeof outcomes[number])]}} to={'/app/cases?detail='+c.id}>{r.results[i]}</Link>}</td>;
 })}</tr>)}</tbody></table></div></details>;
}
