"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { shareText, type ShareOutcome } from "@/lib/share-text";
import { currencyOf, moneyFor, type ReceiptItem } from "@/lib/receipt";
import { formatPaymentReminder } from "@/lib/split-export";

function useTextActions(text:string) {
 const [outcome,setOutcome]=useState<ShareOutcome|null>(null),[busy,setBusy]=useState(false);
 const timer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const field=useRef<HTMLTextAreaElement>(null);
 useEffect(()=>{setOutcome(null);return()=>{if(timer.current)clearTimeout(timer.current);};},[text]);
 useEffect(()=>{if(outcome==="manual"){field.current?.focus();field.current?.select();}},[outcome]);
 async function act(preferShare:boolean) {
  if(busy)return;
  setBusy(true);setOutcome(null);
  if(timer.current)clearTimeout(timer.current);
  try{
   const result=await shareText(navigator,text,preferShare);
   setOutcome(result);
   if(result!=="manual")timer.current=setTimeout(()=>setOutcome(null),3000);
  }finally{setBusy(false);}
 }
 return {outcome,busy,field,act};
}
const outlineClass="border-white/35 bg-transparent text-white hover:bg-white/10 hover:text-white";
function ManualText({text,field,label}:{text:string;field:React.RefObject<HTMLTextAreaElement|null>;label:string}){
 return <div className="mt-2 text-sm">
  <p className="mb-2 text-white/80">Select and copy the text below.</p>
  <textarea ref={field} readOnly aria-label={label} value={text} className="h-36 w-full rounded-xl bg-white p-3 text-[#263d34] text-base"/>
 </div>;
}
function status(outcome:ShareOutcome|null,label:string) {
 return outcome==="copied"?label+" copied to clipboard":outcome==="shared"?"Ready in your selected sharing app":outcome==="cancelled"?"Sharing cancelled":"";
}
export default function CopyResult({text,disabled=false}:{text:string;disabled?:boolean}) {
 const {outcome,busy,field,act}=useTextActions(text);
 return <div className="mt-4 space-y-2">
  <Button variant="outline" disabled={disabled||busy} onClick={()=>void act(true)} className={"h-12 w-full rounded-2xl "+outlineClass}><Share2 className="size-4"/>Share result</Button>
  <Button variant="outline" disabled={disabled||busy} onClick={()=>void act(false)} className={"h-12 w-full rounded-2xl "+outlineClass}>
   {outcome==="copied"?<Check className="size-4"/>:<Copy className="size-4"/>}{outcome==="copied"?"Copied!":"Copy result"}
  </Button>
  <span role="status" className="sr-only">{status(outcome,"Result")}</span>
  {outcome==="manual"&&<ManualText text={text} field={field} label="Split result text"/>}
 </div>;
}

export function ParticipantResult({items,name,amount,remind=true,disabled=false}:{items:ReceiptItem[];name:string;amount:number;remind?:boolean;disabled?:boolean}) {
 const money=moneyFor(currencyOf(items));
 const message=formatPaymentReminder(items,{name,amount});
 const {outcome,busy,field,act}=useTextActions(message);
 return <div className="rounded-2xl bg-white/10 px-4 py-3">
  <div className="flex items-start justify-between gap-2">
   <span className="min-w-0 break-words pt-0.5 font-semibold">{name}</span>
   <strong className="shrink-0 text-xl tracking-[-0.02em]">{money.format(amount)}</strong>
  </div>
  {remind&&amount>0&&<div className="mt-2">
   <Button variant="ghost" size="sm" disabled={disabled||busy} onClick={()=>void act(true)} aria-label={"Share payment reminder for "+name} className="h-10 w-full justify-center rounded-xl border border-white/20 bg-white/5 text-white hover:bg-white/15 hover:text-white">
    {outcome==="copied"?<Check className="size-4"/>:<Share2 className="size-4"/>}{outcome==="copied"?"Reminder copied":"Remind to pay"}
   </Button>
   <span role="status" className="sr-only">{status(outcome,"Reminder")}</span>
   {outcome==="manual"&&<ManualText text={message} field={field} label={"Payment reminder for "+name}/>}
  </div>}
 </div>;
}
