import {parseReceipt,type Draft} from "./receipt-parser";

/** Crop and rotate on-device, preserving color; JPEG strips original metadata. */
export async function smartPhoto(file:File,rotation:number,crop:number):Promise<Blob>{
 if(file.size>25*1024*1024)throw new Error("Choose a photo smaller than 25 MB.");
 const bmp=await createImageBitmap(file).catch(()=>{throw new Error("Cannot read this photo. Try JPEG or PNG.");});
 try{
  const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d");
  if(!ctx)throw new Error("Image processing is unavailable.");
  const trim=Math.max(0,Math.min(crop,35))/100;
  const sx=bmp.width*trim,sw=bmp.width*(1-2*trim),sh=bmp.height;
  const flip=rotation%180!==0;
  for(const max of [2304,1800,1400]){
   const scale=Math.min(1,max/Math.max(sw,sh),Math.sqrt(3400000/(sw*sh)));
   const width=Math.max(1,Math.round(sw*scale)),height=Math.max(1,Math.round(sh*scale));
   canvas.width=flip?height:width;canvas.height=flip?width:height;
   ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);
   ctx.translate(canvas.width/2,canvas.height/2);ctx.rotate(rotation*Math.PI/180);
   ctx.drawImage(bmp,sx,0,sw,sh,-width/2,-height/2,width,height);
   const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error("Could not prepare photo.")),"image/jpeg",.88));
   if(blob.size<=2*1024*1024)return blob;
  }
  throw new Error("Photo too large. Try a smaller image.");
 }finally{bmp.close();}
}
export async function scanSmart(file:File,progress:(status:string,value:number)=>void,rotation:number,crop:number,signal:AbortSignal):Promise<{text:string;confidence:null;draft:Draft;paymentTexts:string[]}>{
 progress("Preparing photo",.1);
 const image=await smartPhoto(file,rotation,crop);
 if(signal.aborted)throw new Error("Scan cancelled.");
 progress("Reading with Smart Scan",.4);
 const response=await fetch("/api/scan",{method:"POST",headers:{"Content-Type":"image/jpeg","X-Snaplit-Scan":"1"},body:image,cache:"no-store",credentials:"same-origin",signal:AbortSignal.any([signal,AbortSignal.timeout(45000)])});
 const data=await response.json().catch(()=>null) as {text?:unknown;error?:unknown}|null;
 if(!response.ok||typeof data?.text!=="string")throw new Error(typeof data?.error==="string"?data.error:"Smart Scan unavailable. Try Local Scan.");
 progress("Review receipt",1);
 return {text:data.text,confidence:null,draft:parseReceipt(data.text),paymentTexts:[data.text]};
}
