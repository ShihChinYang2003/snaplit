import {receiptSummary,currencyOf,moneyFor,type ReceiptItem} from "@/lib/receipt";
export default function BillSummary({items,dark=false}:{items:ReceiptItem[];dark?:boolean}){
 const s=receiptSummary(items),money=moneyFor(currencyOf(items));
 return <div className={"mt-5 space-y-2 border-t pt-4 text-sm "+(dark?"border-white/15 text-white/75":"border-[#dce5db] text-[#526b5c]")}>
 <div className="flex justify-between gap-2"><span>Items</span><span>{money.format(s.subtotal)}</span></div>
 {s.tax>0&&<div className="flex justify-between gap-2"><span>Tax</span><span>{money.format(s.tax)}</span></div>}
 {s.service>0&&<div className="flex justify-between gap-2"><span>Service charge</span><span>{money.format(s.service)}</span></div>}
 {s.tip>0&&<div className="flex justify-between gap-2"><span>Tips</span><span>{money.format(s.tip)}</span></div>}
 <div className={"flex justify-between gap-2 pt-2 font-bold text-base "+(dark?"text-white":"text-[#263d34]")}><span>Total</span><span>{money.format(s.total)}</span></div>
 </div>
}
