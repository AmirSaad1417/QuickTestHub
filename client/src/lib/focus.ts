let triggerId:string|null=null;
let lastTrigger:string|null=null;
export function rememberFocus(){
 const active=document.activeElement;
 triggerId=active?.id??null;
 lastTrigger=active?.getAttribute('aria-label')??null;
 document.querySelector('[data-restore-focus="true"]')?.removeAttribute('data-restore-focus');
 if(active instanceof HTMLElement)active.setAttribute('data-restore-focus','true');
}
export function previousTrigger(){
 return document.querySelector<HTMLElement>('[data-restore-focus="true"]')??
  (triggerId?document.getElementById(triggerId):null)??
  (lastTrigger?document.querySelector<HTMLElement>('button[aria-label="'+CSS.escape(lastTrigger)+'"]'):null);
}
