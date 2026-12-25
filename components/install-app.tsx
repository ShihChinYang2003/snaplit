"use client";

import { useEffect, useState } from "react";
import { ChevronDown, Share, Smartphone } from "lucide-react";

type InstallEvent = Event & { prompt:()=>Promise<void>;userChoice:Promise<{outcome:"accepted"|"dismissed"}> };

export default function InstallApp() {
 const [prompt,setPrompt]=useState<InstallEvent|null>(null);
 const [installed,setInstalled]=useState(false),[help,setHelp]=useState(false),[ios,setIos]=useState(false);
 useEffect(()=>{
  const standalone=()=>window.matchMedia("(display-mode: standalone)").matches||Boolean((navigator as Navigator & {standalone?:boolean}).standalone);
  setInstalled(standalone());
  setIos(/iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1));
  const onPrompt=(event:Event)=>{event.preventDefault();setPrompt(event as InstallEvent);};
  const onInstalled=()=>{setInstalled(true);setPrompt(null);setHelp(false);};
  window.addEventListener("beforeinstallprompt",onPrompt);
  window.addEventListener("appinstalled",onInstalled);
  if("serviceWorker" in navigator&&window.isSecureContext)void navigator.serviceWorker.register("/sw.js").catch(()=>{});
  return()=>{window.removeEventListener("beforeinstallprompt",onPrompt);window.removeEventListener("appinstalled",onInstalled);};
 },[]);
 if(installed)return null;
 async function install(){
  if(!prompt){setHelp(v=>!v);return;}
  try{await prompt.prompt();const choice=await prompt.userChoice;if(choice.outcome==="accepted")setInstalled(true);}
  catch{setHelp(true);}finally{setPrompt(null);}
 }
 return <div className="mt-4 text-center">
  <button type="button" onClick={install} aria-expanded={prompt?undefined:help} className="mx-auto flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold text-[#527565]"><Smartphone aria-hidden className="size-4"/>{prompt?"Add to Home Screen":"How to add to Home Screen"}{!prompt&&<ChevronDown aria-hidden className={`size-3.5 transition-transform ${help?"rotate-180":""}`}/>}</button>
  {help&&<div role="status" className="mt-2 rounded-2xl border border-[#dce5db] bg-white p-4 text-sm text-[#526b5c] text-left">
   {ios?<p><Share className="mr-1 inline size-4"/>In Safari, tap Share → <strong>Add to Home Screen</strong> → Add.</p>:<p>In Chrome or Edge, open the browser menu and choose <strong>Add to Home screen</strong> or <strong>Install app</strong>, if available.</p>}
  </div>}
 </div>;
}
