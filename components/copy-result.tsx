"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function CopyResult({text,disabled=false}:{text:string;disabled?:boolean}) {
 const [copied,setCopied]=useState(false),[show,setShow]=useState(false);
 const timer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const field=useRef<HTMLTextAreaElement>(null);
 useEffect(()=>{setCopied(false);setShow(false);return()=>{if(timer.current)clearTimeout(timer.current);};},[text]);
 useEffect(()=>{if(show){field.current?.focus();field.current?.select();}},[show]);
 async function copy() {
  try {
   if(!navigator.clipboard?.writeText)throw new Error("Clipboard unavailable");
   await navigator.clipboard.writeText(text);
   setCopied(true);setShow(false);
   if(timer.current)clearTimeout(timer.current);
   timer.current=setTimeout(()=>setCopied(false),2200);
  } catch {setShow(true);}
 }
 return <div className="mt-4">
  <Button variant="outline" disabled={disabled} onClick={copy} className="h-12 w-full rounded-2xl border-white/35 bg-transparent text-white hover:bg-white/10 hover:text-white">
   {copied?<Check className="size-4"/>:<Copy className="size-4"/>}{copied?"Copied!":"Copy result"}
  </Button>
  <span role="status" className="sr-only">{copied?"Result copied to clipboard":""}</span>
  {show&&<div className="mt-2 text-sm">
   <p className="mb-2 text-white/80">Select and copy the text below.</p>
   <textarea ref={field} readOnly aria-label="Split result text" value={text} className="h-44 w-full rounded-xl bg-white p-3 text-[#263d34] text-base"/>
  </div>}
 </div>;
}
