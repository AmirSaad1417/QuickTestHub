import type {Area} from './conversation.js';
import {comparison} from './comparison.js';

const names={requirements:'Requirements',cases:'Test Cases',defects:'Defects',executions:'QA Analysis'};
const outputs:Record<Area,RegExp>={
 requirements:/^(?:(?:non[- ]?)?functional )?(?:software )?requirements?(?: specification)?\b/,
 cases:/^(?:(?:positive|negative|boundary|manual) )?(?:test (?:cases?|suites?|steps?|scenarios?)|expected results?)\b/,
 defects:/^(?:bug|defect)(?: reports?| tickets?| severity| priority)?\b/,
 executions:/^(?:qa (?:plans?|reports?)|test plans?|release (?:readiness|impact|risks?)|execution coverage|(?:current |historical )?pass rate|traceability matrix)\b/
};

// Match a direct instruction and its object. Leave conditional, compound and conversational intent to the model.
export function redirect(area:Area,text:string,contextual=false){
 const s=text.toLowerCase().trim().replace(/\s+/g,' ');
 if(contextual&&/^(?:please )?(?:review|correct|analy[sz]e|assess|evaluate)\b/.test(s))return;
 const instruction=/^(?:please )?(?:generate|create|write|draft|derive|review|correct|analy[sz]e|assess|calculate|evaluate|design|list) (?:me )?(?:(?:the|this|these|a|an|some|\d+) )?(.+)$/.exec(s);
 if(!instruction||/\b(?:and|or|then|also|but|if|instead|except|without)\b|[;?!] |[.]\s/.test(s))return;
 if(/\b(?:rather than|not|plus|followed by)\b|[,;:]/.test(s))return;
 const object=instruction[1].split(/ (?:for|from|based on|using|of|on|about|to|against|with) |[:.,?!]/)[0];
 for(const key of Object.keys(outputs) as Area[]){
  const match=outputs[key].exec(object);
  if(match?.[0]===object&&key!==area)return 'Please use the '+names[key]+' Assistant for this request.';
 }
}

export function boundaries(low:number,high:number,values:2|3){
 if(!Number.isSafeInteger(low)||!Number.isSafeInteger(high)||!Number.isSafeInteger(low-1)||!Number.isSafeInteger(high+1)||low>high)return;
 return [...new Set([low-1,low,...(values===3?[low+1,high-1]:[]),high,high+1])].sort((a,b)=>a-b);
}

function rate(label:string,n:number,d:number){
 if(n>d)return 'Inconsistent totals. The numerator exceeds the eligible total.';
 return label+': '+(d?n+' / '+d+' = '+Number((100*n/d).toFixed(2))+'%':'unavailable (zero denominator)')+'.';
}

function metrics(s:string){
 // Accept either label order and common line, sentence or comma separators.
 s=s.replace(/\b(passed|failed|blocked|skipped|verified):\s*(\d+)\b/g,'$2 $1')
  .replace(/\b(total |execution )?(\d+) execution attempts\b/g,'$2 attempts')
  .replace(/^total (?:execution )?attempts:?\s*(\d+)/,'$1 attempts')
  .replace(/[, ]+(?:calculate|what is) (?:the )?(?:overall |attempt-based )?(?:pass rate|execution coverage|requirement verification)$/,'');

 const simple=/^(\d+) (initial cases|attempts|eligible cases)[,: ]+(\d+) (passed|failed)$/.exec(s);
 if(simple){
  const label=simple[2]==='attempts'?'Historical':simple[2]==='initial cases'?'Initial':'Current';
  return rate(label+' '+(simple[4]==='failed'?'failure':'pass')+' rate',Number(simple[3]),Number(simple[1]));
 }
 const attempts=/^(\d+) attempts?[,: ]+(.+)$/.exec(s);
 if(attempts){
  const total=Number(attempts[1]);
  const outcomes=new Map<string,number>();
  for(const field of attempts[2].split(/(?<=\w)[, ]+(?:and )?(?=\d)/)){
   const part=/^(\d+) (passed|failed|blocked|skipped)$/.exec(field);
   if(!part)return;
   if(outcomes.has(part[2]))return 'Duplicate outcome counts. Check the totals before calculating.';
   outcomes.set(part[2],Number(part[1]));
  }
  const sum=[...outcomes.values()].reduce((a,b)=>a+b,0);
  if(sum>total||(outcomes.size===4&&sum!==total))return 'Inconsistent totals. The outcomes do not sum to the stated attempts.';
  const passed=outcomes.get('passed'),failed=outcomes.get('failed');
  if(passed===undefined)return 'Overall pass rate = passed attempts / all attempts. The passed count is missing.';
  const lines=[rate('Overall attempt pass rate',passed,total)];
  if(failed!==undefined)lines.push(rate('Pass rate among passed and failed attempts only',passed,passed+failed));
  return lines.join('\n');
 }
 const retest=/^(\d+) initial (?:test )?cases[ ,]+(\d+) (?:initially )?passed[ ,]+(\d+) (?:initially )?failed[ ,]+all (?:(\d+|[a-z]+) )?failed cases (?:were )?retested[ ,]+(\d+) retests? passed[ ,]+(\d+) retests? failed$/.exec(s);
 if(retest){
  const [total,p,f,,r,l]=retest.slice(1).map(Number);
  const count=retest[4];
  const stated=count&&/^[a-z]+$/.test(count)?'zero one two three four five six seven eight nine ten'.split(' ').indexOf(count):Number(count);
  if(stated===-1)return;
  if(p+f!==total||r+l!==f||(count&&stated!==f))return 'Inconsistent totals. Check initial outcomes and the number of retests.';
  return [rate('Initial pass rate',p,total),rate('Current pass rate',p+r,total),rate('Historical pass rate',p+r,total+f)].join('\n');
 }
 const coverage=/^(\d+) eligible (?:test )?cases[ ,]+(\d+) distinct (?:test )?cases executed(?:[ ,]+(\d+) (?:of those cases )?(?:subsequently )?retested)?$/.exec(s);
 if(coverage){
  const [total,done,repeat]=coverage.slice(1).map(Number);
  if(repeat>done)return 'Inconsistent totals. More cases were retested than executed.';
  return rate('Execution coverage',done,total);
 }
 const verified=/^(\d+) (?:eligible |active )?requirements[ ,]+(\d+) verified$/.exec(s);
 if(verified)return rate('Requirement verification',+verified[2],+verified[1]);
}

export function localAnswer(area:Area,text:string){
 const referral=redirect(area,text);
 if(referral)return referral;
 const s=text.toLowerCase().trim().replace(/\s+/g,' ').replace(/[.?]$/,'');
 if(area==='cases'){
  const m=/^(?:(?:give|list|show|calculate|generate) )?(?:the )?(2|3|two|three)[ -]value (?:bva|boundary value analysis|boundary)(?: (?:test )?values)? for (?:an? )?(?:inclusive )?integer range (?:of |from )?(-?\d+) (?:to|through) (-?\d+)(?: inclusive)?$/.exec(s);
  if(m){
   const points=boundaries(Number(m[2]),Number(m[3]),['3','three'].includes(m[1])?3:2);
   return points?'Inclusive integer boundary values: '+points.join(', ')+'.':'Check the range. Use ordered, safe integer limits.';
  }
 }
 if(area==='executions'&&!/\d{9}/.test(s)){
  return comparison(text)??metrics(s.replace(/[.;]\s+/g,', ').replace(/^(?:calculate|what is) (?:the )?(?:pass rates?|execution coverage|requirement verification) (?:for|with) /,''));
 }
}