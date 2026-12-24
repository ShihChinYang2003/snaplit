"use client";
import {useRef,useState} from "react";
import {Button} from "@/components/ui/button";
import {currencyOf, minorDigits,moneyFor,type ReceiptItem} from "@/lib/receipt";
import {toUnits,unitsText} from "@/lib/receipt-parser";
type Row={id:string;name:string;detail:string;price:string;tax:string;kind:"item"|"service"|"tip"};
const field="mt-1 h-11 w-full rounded-xl border border-[#d8e0d6] bg-white px-3 text-base";
export default function ItemEditor({items,onSave,disabled=false}:{items:ReceiptItem[];onSave:(next:ReceiptItem[],original:ReceiptItem[])=>boolean|Promise<boolean>;disabled?:boolean}){
 const original=useRef(items),[rows,setRows]=useState<Row[]|null>(null),[error,setError]=useState("");
 const c=currencyOf(items),money=moneyFor(c);
 const update=(id:string,key:keyof Row,value:string)=>setRows(old=>old!.map(r=>r.id===id?{...r,[key]:value}:r));
 const add=(kind:Row["kind"])=>setRows(old=>[...old!,{id:crypto.randomUUID(),name:kind==="service"?"Service charge":kind==="tip"?"Tip":"",detail:"",price:"",tax:"",kind}]);
 if(!rows)return <Button variant="outline" className="mb-5 rounded-xl" disabled={disabled} onClick={()=>{setError("");original.current=items;setRows(items.map(i=>({id:i.id,name:i.name,detail:i.detail,price:unitsText(i.splitEvenly?i.afterTax:i.beforeTax,c),tax:i.splitEvenly?"":i.afterTax===i.beforeTax?"":unitsText(i.afterTax-i.beforeTax,c),kind:i.splitEvenly?(i.chargeKind??(/tip/i.test(i.name)?"tip":"service")):"item"})));}}>Edit items</Button>;
 return <section className="mb-5 rounded-3xl border border-[#c5d7c8] bg-[#eef4eb] p-4 sm:p-5"><h2 className="text-lg font-bold">Edit receipt</h2><p className="mt-1 text-sm text-[#526b5c]">Saving clears selections for changed receipt items.</p>
 <form className="mt-4 space-y-4" onSubmit={async e=>{e.preventDefault();setError("");if(!rows.length||rows.length>100||!rows.some(r=>r.kind==="item")||rows.some(r=>!r.name.trim()||toUnits(r.price,c)===null||(r.tax&&toUnits(r.tax,c)===null))){setError("Check item names and amounts.");return;}
 const next:ReceiptItem[]=rows.map(r=>{const price=toUnits(r.price,c)!;const tax=toUnits(r.tax,c)??0;return {id:r.id,name:r.name.trim(),detail:r.detail.trim(),currency:c,beforeTax:r.kind==="item"?price:0,afterTax:r.kind==="item"?price+tax:price,...(r.kind!=="item"?{splitEvenly:true as const,chargeKind:r.kind}:{})};});
 if(await onSave(next,original.current))setRows(null);}}>
 <fieldset disabled={disabled} className="space-y-3">{rows.map((r,i)=><div key={r.id} className="rounded-2xl border border-[#d8e0d6] bg-white p-4"><div className="flex items-center justify-between"><strong>{r.kind==="item"?"Item":r.kind==="tip"?"Tips":"Service charge"}</strong><Button variant="ghost" type="button" onClick={()=>setRows(rows.filter(x=>x.id!==r.id))}>Remove</Button></div>
 <div className="grid gap-3 sm:grid-cols-2"><label className="text-sm">Name<input className={field} required maxLength={120} value={r.name} onChange={e=>update(r.id,"name",e.target.value)}/></label><label className="text-sm">Amount ({c})<input inputMode="decimal" required className={field} value={r.price} onChange={e=>update(r.id,"price",e.target.value)}/></label>
 {r.kind==="item"&&<><label className="text-sm">Details<input className={field} maxLength={200} value={r.detail} onChange={e=>update(r.id,"detail",e.target.value)}/></label><label className="text-sm">Extra tax (optional)<input inputMode="decimal" className={field} value={r.tax} onChange={e=>update(r.id,"tax",e.target.value)}/></label></>}
 </div></div>)}
 <div className="flex flex-wrap gap-2"><Button variant="outline" type="button" disabled={rows.length>=100} onClick={()=>add("item")}>Add item</Button><Button variant="outline" type="button" disabled={rows.length>=100} onClick={()=>add("service")}>Add service fee</Button><Button variant="outline" type="button" disabled={rows.length>=100} onClick={()=>add("tip")}>Add tip</Button></div>
 <p className="font-semibold">Total: {money.format(rows.reduce((a,r)=>a+(toUnits(r.price,c)??0)+(r.kind==="item"?(toUnits(r.tax,c)??0):0),0))}</p><div className="flex gap-2"><Button type="submit">Save items</Button><Button variant="outline" type="button" onClick={()=>setRows(null)}>Cancel</Button></div>
 </fieldset>{error&&<p role="alert" className="text-red-700">{error}</p>}</form></section>
}
