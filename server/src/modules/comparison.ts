// Only compare a single explicit threshold and observation. Decline other prose.
const units:Record<string,[string,number]>={
 ms:['time',1],millisecond:['time',1],s:['time',1000],second:['time',1000],
 minute:['time',60000],hour:['time',3600000],'%':['percent',1],percent:['percent',1],
 attachment:['attachment',1],character:['character',1],file:['file',1],
 kb:['bytes',1000],mb:['bytes',1000000],gb:['bytes',1000000000],byte:['bytes',1]
};
const words='zero one two three four five six seven eight nine ten'.split(' ');
const number=String.raw`(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?|${words.join('|')})`;
const quantity=number+String.raw`\s*(%|[a-z]+)`;
const operator=String.raw`(less than or equal to|greater than or equal to|less than|greater than|more than|equal to|at least|at most|within|minimum|maximum|<=|>=|<|>|=|≤|≥)`;
const pattern=new RegExp('^(?:the |a )?(?:requirement(?: states)?|response time|response|latency|upload|login)?[ :]*(?:must be |shall be |must take |is |of )?'+operator+'(?: (?:password length|response time))?(?: of| is)? *'+quantity+'[.,; ]+ *(?:the )?(?:actual(?: response| response time)?|measured|observed)(?: was| is|:)? *(?:exactly )?'+quantity+'[.?! ]*(?:did it pass\\?)?$');
function unit(s:string){const k=Object.hasOwn(units,s)?s:s.replace(/s$/,'');return Object.hasOwn(units,k)?units[k]:undefined}
function scaled(n:string,factor:number){
 const [whole,fraction='']=(words.includes(n)?String(words.indexOf(n)):n.replaceAll(',','')).split('.');
 return BigInt(whole+fraction)*BigInt(factor)*10n**BigInt(18-fraction.length);
}
export function comparison(input:string){
 if(input.length>500)return;
 const s=input.toLowerCase().trim().replace(/\s+/g,' ');
 const match=pattern.exec(s);
 if(!match)return;
 const [,op,n,u,m,v]=match,a=unit(u),b=unit(v);
 if(!a||!b||n.length>18||m.length>18)return;
 if(a[0]!==b[0])return 'The units are incompatible. Clarify the measurement.';
 const limit=scaled(n,a[1]),actual=scaled(m,b[1]);
 const strictLow=['<','less than'].includes(op),strictHigh=['>','more than','greater than'].includes(op);
 const equal=['equal to','='].includes(op);
 const min=['at least','minimum','>=','≥','greater than or equal to'].includes(op);
 const pass=strictLow?actual<limit:strictHigh?actual>limit:equal?actual===limit:min?actual>=limit:actual<=limit;
 return (pass?'PASS':'FAIL')+' for this condition. '+m+' '+v+(actual===limit?' equals ':actual<limit?' is below ':' is above ')+n+' '+u+'. '+(strictLow||strictHigh?'Equality is excluded.':equal?'Equality is required.':'Equality is allowed.');
}
