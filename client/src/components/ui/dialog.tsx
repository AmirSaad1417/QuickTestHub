import {previousTrigger} from '../../lib/focus';
import * as Dialog from '@radix-ui/react-dialog';
import {X} from 'lucide-react';
import {AssistantTarget} from '../assistantState';
import {useContext,useRef,type ReactNode} from 'react';
export function Modal({aiRecord,open,onClose,title,description,children,wide=false}:{aiRecord?:string;open:boolean;onClose:()=>void;title:string;description?:string;children:ReactNode;wide?:boolean}){
 const target=useContext(AssistantTarget);
 const trigger=useRef<HTMLElement|null>(null);
 return <Dialog.Root open={open} onOpenChange={v=>{if(!v)onClose()}}><Dialog.Portal><Dialog.Overlay className="dialog-overlay"/><Dialog.Content {...(!description?{'aria-describedby':undefined}:{})} className={'dialog-content '+(wide?'dialog-wide':'')} onOpenAutoFocus={event=>{const active=document.activeElement as HTMLElement;
 trigger.current=(event.target as HTMLElement).contains(active)?previousTrigger():active}} onCloseAutoFocus={event=>{
 const el=trigger.current?.isConnected&&trigger.current!==document.body?trigger.current:previousTrigger();
 if(el?.isConnected&&el!==document.body&&!el.closest('[inert]')){event.preventDefault();el.focus();el.removeAttribute('data-restore-focus')}
 }}><header className="dialog-header"><div><Dialog.Title>{title}</Dialog.Title>{description&&<Dialog.Description className="muted">{description}</Dialog.Description>}</div>{aiRecord!==undefined&&<span ref={target} data-ai-record={aiRecord}/>}<Dialog.Close className="icon-button" aria-label="Close dialog"><X size={20}/></Dialog.Close></header>{children}</Dialog.Content></Dialog.Portal></Dialog.Root>;
}



