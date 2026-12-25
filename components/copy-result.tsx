"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown, Copy, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { shareText, type ShareOutcome } from "@/lib/share-text";
import { currencyOf, moneyFor, type ReceiptItem, type ParticipantBreakdown } from "@/lib/receipt";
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

export function ParticipantResult({items,name,amount,breakdown,billName="",remind=true,disabled=false}:{items:ReceiptItem[];name:string;amount:number;billName?:string;breakdown:ParticipantBreakdown;remind?:boolean;disabled?:boolean}) {
 const money=moneyFor(currencyOf(items));
 const message=formatPaymentReminder(items,{amount},billName);
 const {outcome,busy,field,act}=useTextActions(message);
 const [expanded,setExpanded]=useState(false);
 const detailId=useId();
 const fees=[{label:"Tax",amount:breakdown.tax},{label:"Service charge",amount:breakdown.service},{label:"Tips",amount:breakdown.tip}].filter(fee=>fee.amount!==0);
 return <div className="rounded-2xl bg-white/10 px-3 py-2.5">
  <div className="flex items-center gap-1.5">
   <button type="button" aria-expanded={expanded} aria-controls={detailId} aria-label={(expanded?"Hide":"Show")+" breakdown for "+name} onClick={()=>setExpanded(open=>!open)} className="flex min-h-10 min-w-0 flex-1 items-center gap-2 rounded-xl py-1.5 pl-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-white/70">
    <span className="min-w-0 flex-1 break-words font-semibold">{name}</span>
    <strong className="shrink-0 text-lg tabular-nums tracking-[-0.02em]">{money.format(amount)}</strong>
    <ChevronDown className={"size-4 shrink-0 text-white/65 transition-transform "+(expanded?"rotate-180":"")}/>
   </button>
   {remind&&amount>0&&<Button variant="ghost" size="icon" disabled={disabled||busy} onClick={()=>void act(true)} aria-label={"Share payment reminder for "+name} title={outcome==="copied"?"Reminder copied":"Share payment reminder"} className="size-10 shrink-0 rounded-xl border border-white/15 bg-white/5 text-white hover:bg-white/15 hover:text-white">
    {outcome==="copied"?<Check className="size-4 text-[#c2e4c5]"/>:<Share2 className="size-4"/>}
   </Button>}
  </div>
  <div id={detailId} hidden={!expanded} className="mt-2 border-t border-white/15 px-1 pb-1 pt-2">
   <div className="space-y-2.5">
    {breakdown.items.length?breakdown.items.map(item=><div key={item.id} className="flex items-start justify-between gap-3 text-sm">
     <div className="min-w-0 flex-1"><p className="break-words text-white/90">{item.name}</p>{item.shareCount>1&&<p className="mt-0.5 text-xs text-white/65">Shared by {item.shareCount}</p>}</div>
     <span className="shrink-0 font-medium tabular-nums">{money.format(item.amount)}</span>
    </div>):<p className="text-sm text-white/65">No items selected</p>}
   </div>
   {!!fees.length&&<div className="mt-3 space-y-2 border-t border-white/15 pt-2.5">
    {fees.map(fee=><div key={fee.label} className="flex justify-between gap-3 text-sm"><span className="text-white/70">{fee.label}</span><span className="shrink-0 tabular-nums">{money.format(fee.amount)}</span></div>)}
   </div>}
  </div>
  <span role="status" className={outcome==="copied"?"mt-1 block px-1 text-xs text-[#c2e4c5]":"sr-only"}>{status(outcome,"Reminder")}</span>
  {outcome==="manual"&&<ManualText text={message} field={field} label={"Payment reminder for "+name}/>}
 </div>;
}
