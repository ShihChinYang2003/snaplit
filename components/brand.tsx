import { ReceiptText } from "lucide-react";
export function Mark({size=40}:{size?:number}){
 return <span className="inline-grid shrink-0 place-items-center rounded-[28%] bg-[#628575] text-white" style={{width:size,height:size}} aria-hidden="true">
 <svg viewBox="0 0 80 80" width={size*.78} height={size*.78} fill="none" stroke="currentColor" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round"><path d="M25 12H12V25 M55 12H68V25 M12 55V68H25 M68 55V68H55"/><path d="M26 22H54V58L47 53L40 58L33 53L26 58Z"/><path d="M33 31H47 M33 38H47 M40 45V54" strokeDasharray="0"/><path d="M40 45V54" stroke="#cde4d1" strokeDasharray="2 5"/></svg></span>
}
export function Brand({large=false}:{large?:boolean}){return <div className="flex items-center gap-2.5"><Mark size={large?53:38}/><span className={large?"text-4xl font-bold tracking-[-.065em]":"text-[27px] font-bold tracking-[-.065em]"}>snaplit<span className="text-[#628575]">.</span></span></div>}
export function Splash(){return <div className="splash fixed inset-0 z-50 grid place-items-center bg-[#fdfdf9]"><div className="flex flex-col items-center gap-4"><Mark size={88}/><h1 className="text-5xl font-bold tracking-[-.065em]">snaplit<span className="text-[#628575]">.</span></h1><p className="text-lg font-medium text-[#527565]">Snap it. Split it.</p></div></div>}
