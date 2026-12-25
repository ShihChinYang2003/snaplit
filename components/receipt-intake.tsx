"use client";
import {useEffect,useRef,useState} from "react";
import {Camera, ImagePlus, Plus, Minus, Trash2, RotateCw, Smartphone, Users, X, History, Pencil, ShieldCheck, Sparkles} from "lucide-react";
import {Button} from "@/components/ui/button";
import {Brand} from "./brand";
import {blankDraft,buildReceipt,mergePaymentSlip,toUnits,unitsText,type Draft} from "@/lib/receipt-parser";
import {currencies,moneyFor,type Currency,type ReceiptItem} from "@/lib/receipt";
import {scanReceipt,suggestCrop} from "@/lib/local-ocr";
import {scanSmart} from "@/lib/smart-ocr";
import InstallApp from "./install-app";
import {cleanBillName} from "@/lib/split-export";
const input="w-full rounded-xl border border-[#d8e0d6] bg-white px-3 py-2.5 text-base outline-none focus:border-[#527565] focus:ring-2 focus:ring-[#628575]/20";
const panel="rounded-[26px] border border-[#dce5db] bg-white p-5 sm:p-7";
const reviewAction="h-auto min-h-11 min-w-0 w-full whitespace-nowrap gap-1.5 rounded-xl border-[#cbd8cc] bg-[#f7f9f5] px-2 py-2 text-xs sm:text-sm text-[#527565] shadow-none hover:bg-[#e0eadf]";
const amountFields=[["subtotal","Printed subtotal"],["discount","Discount"],["tax","Tax"],["service","Service charge / Gratuity"],["tip","Tips"],["total","Printed total"],["paid","Amount paid"]] as const;
// Keep engine names internal; the main action is simply scanning a receipt.
function scanErrorText(error:unknown){
 if(error instanceof DOMException&&error.name==="TimeoutError")return "Scan timed out. Try again or scan locally.";
 if(!(error instanceof Error))return "Scan failed. Try another photo.";
 return error.message.replace(/\bSmart Scan\b/gi,"Scanning").replace(/\bLocal Scan\b/gi,"local scanning");
}
export default function ReceiptIntake({onStart,onResume,saved,rooms,onRoom}:{onStart:(items:ReceiptItem[],mode:"local"|"shared",billName:string)=>void;onResume:()=>void;saved:boolean;rooms:string[];onRoom:(id:string)=>void}){
 const [stage,setStage]=useState<"home"|"photo"|"review">("home");
 const [file,setFile]=useState<File|null>(null),[receiptFile,setReceiptFile]=useState<File|null>(null),[preview,setPreview]=useState("");
 const [scanKind,setScanKind]=useState<"receipt"|"payment">("receipt"),[paymentPreview,setPaymentPreview]=useState(false),[paymentMessage,setPaymentMessage]=useState(""),[showPaymentOptions,setShowPaymentOptions]=useState(false);
 const pendingKind=useRef<"receipt"|"payment">("receipt");
 const receiptSettings=useRef({rotation:0,crop:0}),chosenFile=useRef<File|null>(null);
 const [rotation,setRotation]=useState(0),[crop,setCrop]=useState(0);
 const [draft,setDraft]=useState<Draft>(()=>blankDraft());
 const [billName,setBillName]=useState("");
 const [confidence,setConfidence]=useState<number|null>(null);
 const [scanSource,setScanSource]=useState<"smart"|"local"|null>(null);
 const [working,setWorking]=useState(false),[activeScan,setActiveScan]=useState<"smart"|"local">("smart"),[status,setStatus]=useState(""),[progress,setProgress]=useState(0),[error,setError]=useState("");
 const [ignoreTip,setIgnoreTip]=useState(false);
 const [showFees,setShowFees]=useState(false),[confirmed,setConfirmed]=useState(false);
 const [activeAmount,setActiveAmount]=useState<(typeof amountFields)[number][0]|null>(null);
 const camera=useRef<HTMLInputElement>(null),gallery=useRef<HTMLInputElement>(null),controller=useRef<AbortController|null>(null);
 useEffect(()=>{if(!file){setPreview("");return;}const url=URL.createObjectURL(file);setPreview(url);return()=>URL.revokeObjectURL(url);},[file]);
 useEffect(()=>()=>controller.current?.abort(),[]);
 const calc=buildReceipt(draft);const money=moneyFor(draft.currency);
 const edit=(patch:Partial<Draft>)=>{setDraft(d=>({...d,...patch}));setConfirmed(false);setIgnoreTip(false);};
 function choose(f:File|undefined){if(!f)return;const kind=pendingKind.current;if(stage==="home")setBillName("");setScanKind(kind);chosenFile.current=f;setFile(f);setRotation(0);setCrop(0);setError("");setStage("photo");if(kind==="payment")void suggestCrop(f).then(v=>{if(chosenFile.current===f)setCrop(v);}).catch(()=>{});}
 function pick(kind:"receipt"|"payment",source:"camera"|"gallery"){setShowPaymentOptions(false);pendingKind.current=kind;(source==="camera"?camera:gallery).current?.click();}
 function backToReview(){chosenFile.current=receiptFile;setRotation(receiptSettings.current.rotation);setCrop(receiptSettings.current.crop);setFile(receiptFile);setScanKind("receipt");pendingKind.current="receipt";setStage("review");setError("");}
 function manual(){setBillName("");setFile(null);setReceiptFile(null);setPaymentMessage("");setPaymentPreview(false);setShowPaymentOptions(false);setScanKind("receipt");setConfidence(null);setScanSource(null);setDraft({...blankDraft(),items:[{id:crypto.randomUUID(),name:"",amount:"",taxable:true,detail:""}]});setStage("review");setShowFees(false);setIgnoreTip(false);setConfirmed(false);setError("");}
 async function run(mode:"smart"|"local"){if(!file||working)return;const ctrl=new AbortController();controller.current=ctrl;setError("");setActiveScan(mode);setStatus("Preparing photo");setProgress(0);setWorking(true);
  try{const report=(s:string,p:number)=>{if(!ctrl.signal.aborted){setStatus(s==="Reading with Smart Scan"?"Reading receipt…":s);setProgress(previous=>Math.max(previous,p));}};
    const result=mode==="smart"?await scanSmart(file,report,rotation,crop,ctrl.signal):await scanReceipt(file,report,rotation,crop,ctrl.signal,scanKind==="payment");
    if(ctrl.signal.aborted)return;
    if(scanKind==="payment"){
      const candidates=result.paymentTexts.map(text=>({text,...mergePaymentSlip(draft,text,true)}));
      const matches=candidates.filter(c=>c.matched);
      const distinct=new Set(matches.map(c=>JSON.stringify([c.draft.paid,c.draft.tip,c.draft.total])));
      if(matches.length&&distinct.size===1){
        const match=matches[0];edit({paid:match.draft.paid,tip:match.draft.tip,total:match.draft.total});
        setPaymentMessage(match.message);
      }else{
        setPaymentMessage(distinct.size>1?"Several paid amounts detected. Enter the final amount from the payment slip.":candidates[0]?.message??"Could not read the paid amount. Enter it from the payment slip.");
      }
      setPaymentPreview(true);setConfirmed(false);setIgnoreTip(false);backToReview();return;
    }
    setConfidence(result.confidence);setScanSource(mode);setReceiptFile(file);receiptSettings.current={rotation,crop};setPaymentMessage("");setPaymentPreview(false);setShowPaymentOptions(false);
    setDraft(result.draft);setIgnoreTip(false);setShowFees(false);setConfirmed(false);setStage("review");
  }catch(e){if(!ctrl.signal.aborted)setError(scanErrorText(e));}finally{if(controller.current===ctrl){setWorking(false);controller.current=null;}}
 }
 function setCurrency(currency:Currency){
   edit({currency});setConfirmed(false);
 }
 const needsReview=calc.warnings.length>0||scanSource!==null||!!paymentMessage;
 const canContinue=calc.valid&&(!needsReview||confirmed)&&(calc.inferredTip===0||ignoreTip);
 function start(mode:"local"|"shared"){if(canContinue){onStart(calc.items,mode,cleanBillName(billName));}}
 return <main className="min-h-screen bg-[#fdfdf9] px-5 pb-12 pt-6 sm:pt-10"><div className="mx-auto max-w-xl">
  <header className="mb-10 flex items-center justify-between"><Brand/>{stage!=="home"&&<Button variant="ghost" onClick={()=>{controller.current?.abort();if(stage==="photo"&&scanKind==="payment"){backToReview();}else{setStage("home");setError("");}}} aria-label="Close"><X/></Button>}</header>
  <input hidden ref={camera} type="file" accept="image/*" capture="environment" onChange={e=>{choose(e.target.files?.[0]);e.target.value="";}}/>
  <input hidden ref={gallery} type="file" accept="image/*" onChange={e=>{choose(e.target.files?.[0]);e.target.value="";}}/>
  {stage==="home"&&<><section className="mb-6"><h1 className="text-[36px] leading-[1.12] font-bold tracking-[-.045em] sm:text-[44px]">Snap it. Split it.</h1></section>
   <section className="rounded-[30px] bg-[#e0eadf] px-5 py-8 sm:p-9"><div className="mx-auto mb-7 grid size-36 place-items-center rounded-[32px] bg-[#fdfdf9]">
    <svg viewBox="0 0 128 128" width="120" height="120" fill="none" stroke="#527565" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M38 18H18V38 M90 18H110V38 M18 90V110H38 M110 90V110H90" strokeWidth="3.5"/><path d="M41 30H87V98L79 92L71 98L64 92L56 98L49 92L41 98Z" fill="#dfEADF"/><path d="M51 46H77 M51 56H77 M51 68H69 M73 68H77 M51 82H63 M72 82H77"/><path d="M27 61H101" stroke="#85a891" strokeWidth="3.5" className="scan-beam"/></svg></div>
    <h2 className="mb-2 text-center text-[25px] font-bold tracking-tight">Scan receipt</h2><p className="mb-6 text-center text-sm text-[#526b5c]">Receipt and payment slip can be in one photo.</p>
    <Button className="h-14 w-full rounded-2xl text-base font-semibold bg-[#527565] hover:bg-[#426353]" onClick={()=>pick("receipt","camera")}><Camera className="size-5"/>Take a photo</Button>
    <Button variant="outline" className="mt-3 h-14 w-full rounded-2xl bg-white/60 border-[#b9ccbb] text-[#294738] text-base" onClick={()=>pick("receipt","gallery")}><ImagePlus className="size-5"/>Upload photo</Button>
   </section>
   <button className="mx-auto mt-5 flex items-center gap-2 rounded-xl px-4 py-3 text-[#527565] font-semibold" onClick={manual}><Pencil className="size-4"/>Enter manually</button>
   <InstallApp/>
   {saved&&<button onClick={onResume} className="mt-5 flex w-full items-center justify-between rounded-2xl border border-[#dce5db] bg-white p-5 text-left font-semibold"><span>Resume bill</span><History className="size-5 text-[#628575]"/></button>}
   {rooms.length>0&&<section className="mt-6"><h2 className="mb-2 text-sm font-semibold text-[#5f7466]">Recent shared splits</h2><div className="space-y-2">{rooms.map((id,index)=><button key={id} onClick={()=>onRoom(id)} className="flex w-full items-center justify-between rounded-xl border border-[#dce5db] bg-white p-4 text-left"><span>Shared split {index+1}</span><span className="text-sm text-[#527565]">Open</span></button>)}</div></section>}
  </>}
  {stage==="photo"&&<section className={panel}><h1 className="mb-5 text-2xl font-bold">{scanKind==="payment"?"Review payment slip":"Review photo"}</h1>
   <div className="relative flex h-64 items-center justify-center overflow-hidden rounded-2xl bg-[#e9eee7]"><img src={preview} alt="Receipt preview" className="max-h-full max-w-full object-contain transition-transform" style={{transform:"rotate("+rotation+"deg)",clipPath:"inset(0 "+crop+"% 0 "+crop+"%)"}}/>
   </div>
   <div className="mt-4 flex gap-3"><Button variant="outline" disabled={working} className="rounded-xl" onClick={()=>setRotation(r=>(r+90)%360)}><RotateCw/>Rotate</Button><Button variant="outline" disabled={working} className="rounded-xl" onClick={()=>pick(scanKind,"gallery")}>Change photo</Button></div>
   <label className="mt-4 block text-sm font-semibold">Trim sides <input aria-label="Trim sides" type="range" min="0" max="35" value={crop} disabled={working} onChange={e=>setCrop(Number(e.target.value))} className="mt-1 block w-full accent-[#527565]"/></label>
   {working?<div className="mt-5" role="status"><div className="flex justify-between text-sm"><span>{status}</span>{activeScan==="local"&&<span>{Math.round(progress*100)}%</span>}</div><progress aria-label="Receipt scan progress" className="mt-2 h-2 w-full accent-[#527565]" value={activeScan==="local"?progress:undefined} max={1}/><Button variant="outline" className="mt-3 w-full" onClick={()=>{controller.current?.abort();controller.current=null;setWorking(false);}}>Cancel scan</Button></div>:<div className="mt-5 space-y-2"><Button className="h-13 w-full rounded-xl text-base" onClick={()=>void run("smart")}><Sparkles/>{scanKind==="payment"?"Scan payment slip":"Scan receipt"}</Button><p className="text-center text-xs text-[#526b5c]">Sends this photo to Cloudflare AI for text recognition.</p><div className="flex justify-center"><button type="button" className="inline-flex min-h-10 items-center gap-1.5 px-3 text-xs text-[#527565] underline underline-offset-4" onClick={()=>void run("local")}><ShieldCheck className="size-3.5"/>Scan locally instead</button></div></div>}
   {error&&<div className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900" role="alert">{error}<button className="mt-2 block font-semibold underline" onClick={scanKind==="payment"?()=>{setPaymentPreview(true);backToReview();}:manual}>Enter manually</button></div>}

  </section>}
  {stage==="review"&&<><div className="mb-4 flex items-center justify-between gap-3"><h1 className="text-2xl font-bold tracking-tight">Review receipt</h1>{file&&<Button variant="outline" className="rounded-xl" onClick={()=>{setScanKind("receipt");setFile(receiptFile);pendingKind.current="receipt";setStage("photo");}}>Rescan</Button>}</div>
   <section className={panel + " space-y-4"}>
   {receiptFile&&preview&&<details className="rounded-xl border border-[#dce5db] p-3"><summary className="cursor-pointer text-sm font-semibold text-[#527565]">View original receipt</summary><img src={preview} alt="Original receipt" className="mt-2 max-h-[460px] w-full object-contain rounded-xl"/></details>}
   <input aria-label="Bill name (optional)" className={input} maxLength={80} placeholder="Bill name (optional)" value={billName} onChange={e=>setBillName(e.target.value)}/>
   <label className="block text-sm font-semibold">Currency<select aria-label="Currency" className={input+" mt-1"} value={draft.currency} onChange={e=>setCurrency(e.target.value as Currency)}>{currencies.map(c=><option key={c}>{c}</option>)}</select></label>
   {draft.notes.map(note=><p key={note} className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{note}</p>)}
   {confidence!==null&&confidence<75&&<p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Some text may be unclear. Check the photo and amounts.</p>}
   <div className="flex justify-between"><h2 className="font-semibold">Items</h2><span className="text-sm text-[#526b5c]">{draft.items.length}</span></div>
   {draft.items.map((item,index)=><div key={item.id} className="border-b border-[#e4e9e1] pb-3"><div className="flex items-center gap-2"><input aria-label={"Item "+(index+1)+" name"} placeholder="Item name" maxLength={120} className={input+" min-w-0 flex-1"} value={item.name} onChange={e=>edit({items:draft.items.map(v=>v.id===item.id?{...v,name:e.target.value}:v)})}/><input aria-label={"Item "+(index+1)+" amount"} inputMode="decimal" placeholder="0" className={input+" !w-24 text-right tabular-nums"} value={item.amount} onChange={e=>edit({items:draft.items.map(v=>v.id===item.id?{...v,amount:e.target.value}:v)})}/><button aria-label={"Remove item "+(index+1)} className="rounded-xl p-2 text-[#718276] hover:bg-[#f5f7f3]" onClick={()=>edit({items:draft.items.filter(v=>v.id!==item.id)})}><Trash2 className="size-4"/></button></div>
   </div>)}
   <Button variant="outline" onClick={()=>edit({items:[...draft.items,{id:crypto.randomUUID(),name:"",amount:"",taxable:true,detail:""}]})} disabled={draft.items.length>=97} className="w-full rounded-xl"><Plus/>Add item</Button>
   <div className="border-t border-[#e4e9e1] pt-4 space-y-3">
   <div id="receipt-amounts" className="space-y-3 empty:hidden">
    {amountFields.map(([key,label])=>{
      // Included tax is already represented in item prices. Keep the parser's
      // metadata for payment-slip matching, but never display it as an extra amount.
      const value=key==="tax"&&draft.includedTax?"":draft[key];
      const optional=key==="tax"||key==="discount"||key==="service"||key==="tip";
      const present=!!value&&(!optional||toUnits(value,draft.currency)!==0);
      if(!showFees&&!present&&activeAmount!==key&&!(key==="paid"&&paymentPreview))return null;
      return <label key={key} className="flex items-center justify-between gap-3 text-sm font-medium"><span>{label}</span><input aria-label={label} type="text" inputMode="decimal" className={input+" !w-28 text-right tabular-nums"} value={value} onFocus={()=>setActiveAmount(key)} onBlur={()=>setActiveAmount(null)} onChange={e=>edit(key==="tax"?{tax:e.target.value,includedTax:false}:{[key]:e.target.value})} placeholder="0"/></label>;
    })}
   </div>
   <div className="grid grid-cols-2 gap-2">
    <Button variant="outline" className={reviewAction} aria-label="Add payment slip" aria-expanded={showPaymentOptions} aria-controls="payment-slip-options" onClick={()=>setShowPaymentOptions(v=>!v)}>{showPaymentOptions?<Minus className="size-4"/>:<Plus className="size-4"/>}Payment slip</Button>
    <Button variant="outline" className={reviewAction} aria-label={showFees?"Hide empty amount fields":"Add fees, discount or paid amount"} aria-expanded={showFees} aria-controls="receipt-amounts" onClick={()=>setShowFees(v=>!v)}>{showFees?<Minus className="size-4"/>:<Plus className="size-4"/>}{showFees?"Hide empty":"Amounts"}</Button>
   </div>
   {showPaymentOptions&&<div id="payment-slip-options" className="grid grid-cols-2 gap-2"><Button variant="outline" className={reviewAction} onClick={()=>pick("payment","camera")}><Camera className="size-4"/>Take a photo</Button><Button variant="outline" className={reviewAction} onClick={()=>pick("payment","gallery")}><ImagePlus className="size-4"/>Upload photo</Button></div>}
   {paymentPreview&&paymentMessage&&<p role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{paymentMessage}</p>}
   </div>
   <div className="flex items-center justify-between border-t border-[#e4e9e1] pt-4"><span className="font-semibold">Calculated total</span><span className="text-2xl font-bold tabular-nums">{money.format(calc.total)}</span></div>
   {calc.inferredTip>0&&!ignoreTip&&<div className="rounded-xl bg-[#e0eadf] p-3 text-sm"><p>{money.format(calc.inferredTip)} difference. Add as tip?</p><div className="mt-2 flex gap-2"><Button size="sm" onClick={()=>edit({tip:unitsText((toUnits(draft.tip,draft.currency)??0)+calc.inferredTip,draft.currency),total:unitsText(calc.total+calc.inferredTip,draft.currency),paid:draft.paid})}>Add tip</Button><Button size="sm" variant="outline" onClick={()=>setIgnoreTip(true)}>Ignore</Button></div></div>}
   {needsReview&&<div role="alert" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{calc.warnings.map(w=><p key={w}>{w}</p>)}{(scanSource!==null||paymentMessage)&&<p>Verify all items and amounts against your receipt.</p>}<label className="mt-3 flex items-start gap-2"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>I checked the amounts</label></div>}
   </section>
   <div className="mt-5 grid grid-cols-2 gap-3"><Button disabled={!canContinue} onClick={()=>start("local")} className="h-14 rounded-2xl text-base"><Smartphone/>Single device</Button><Button disabled={!canContinue} onClick={()=>start("shared")} variant="outline" className="h-14 rounded-2xl border-[#628575] text-base text-[#527565]"><Users/>Share together</Button></div>
  </>}
 </div></main>;
}
