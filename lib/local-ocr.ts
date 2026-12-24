import {findPaper,enhancePixels,adaptiveThreshold} from "./receipt-image";
import {reconstructReceipt} from "./receipt-layout";
import {selectReceiptCandidate,buildReceipt,type Draft} from "./receipt-parser";
type Worker = {recognize:(img:Blob,options?:Record<string,unknown>,output?:Record<string,boolean>)=>Promise<{data:{text:string;confidence:number;tsv?:string|null}}>; setParameters:(params:Record<string,string>)=>Promise<unknown>; terminate:()=>Promise<unknown>};
type Tesseract = {createWorker:(language:string,oem:number,opts:Record<string,unknown>)=>Promise<Worker>};
let loadPromise:Promise<Tesseract>|null=null;
function load():Promise<Tesseract>{
 if(!loadPromise)loadPromise=new Promise((resolve,reject)=>{
  const ext=window as unknown as {Tesseract?:Tesseract};
  if(ext.Tesseract)return resolve(ext.Tesseract);
  const script=document.createElement("script");script.src="/ocr/tesseract.min.js";script.async=true;
  script.onload=()=>ext.Tesseract?resolve(ext.Tesseract):reject(new Error("Scanner unavailable."));
  script.onerror=()=>{script.remove();reject(new Error("Scanner could not load. Try again."));};
  document.head.appendChild(script);
 }).catch(e=>{loadPromise=null;throw e;}) as Promise<Tesseract>;
 return loadPromise;
}
export async function prepareImage(file:File,rotation=0,crop=0):Promise<Blob>{
 if(file.size>25*1024*1024)throw new Error("Choose a photo smaller than 25 MB.");
 const bmp=await createImageBitmap(file).catch(()=>{throw new Error("Cannot read this photo. Try JPEG or PNG.");});
 try{
  const trim=Math.max(0,Math.min(crop,35))/100;
  const sx=bmp.width*trim, sw=bmp.width*(1-trim*2),sh=bmp.height;
  const scale=Math.min(1,3000/Math.max(sw,sh),Math.sqrt(5000000/(sw*sh)));
  const width=Math.max(1,Math.round(sw*scale)),height=Math.max(1,Math.round(sh*scale));
  const canvas=document.createElement("canvas");const flip=rotation%180!==0;
  canvas.width=flip?height:width;canvas.height=flip?width:height;
  const ctx=canvas.getContext("2d",{willReadFrequently:true});if(!ctx)throw new Error("Image processing is unavailable.");
  ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.translate(canvas.width/2,canvas.height/2);ctx.rotate(rotation*Math.PI/180);
  ctx.drawImage(bmp,sx,0,sw,sh,-width/2,-height/2,width,height);
  const pix=ctx.getImageData(0,0,canvas.width,canvas.height);
  for(let i=0;i<pix.data.length;i+=4){const g=0.299*pix.data[i]+0.587*pix.data[i+1]+0.114*pix.data[i+2];const v=Math.max(0,Math.min(255,(g-128)*1.28+128));pix.data[i]=pix.data[i+1]=pix.data[i+2]=v;}
  ctx.putImageData(pix,0,0);
  return await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error("Cannot prepare image.")),"image/png"));
 }finally{bmp.close();}
}
async function paperImages(file:File,rotation:number,crop:number){
 const bmp=await createImageBitmap(file);
 try{
  const scale=Math.min(1,3000/Math.max(bmp.width,bmp.height),Math.sqrt(5000000/(bmp.width*bmp.height)));
  const w=Math.max(1,Math.round(bmp.width*scale)),h=Math.max(1,Math.round(bmp.height*scale)),flip=rotation%180!==0;
  const canvas=document.createElement("canvas");canvas.width=flip?h:w;canvas.height=flip?w:h;
  const ctx=canvas.getContext("2d",{willReadFrequently:true});if(!ctx)throw new Error("Image processing is unavailable.");
  ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.translate(canvas.width/2,canvas.height/2);ctx.rotate(rotation*Math.PI/180);ctx.drawImage(bmp,-w/2,-h/2,w,h);
  const {width:sw,height:sh}=canvas;const source=ctx.getImageData(0,0,sw,sh).data;
  const paper=findPaper(source,sw,sh);
  // A manual crop is preserved as another candidate, never the only one.
  const trim=Math.max(0,Math.min(Math.round(sw*crop/100),Math.floor(sw*.35))), cw=sw-trim*2;
  let cropped=source;if(trim){cropped=new Uint8ClampedArray(cw*sh*4);for(let y=0;y<sh;y++)cropped.set(source.subarray((y*sw+trim)*4,(y*sw+trim+cw)*4),y*cw*4);}
  const enhanced=paper?enhancePixels(source,sw,sh,paper):enhancePixels(cropped,cw,sh,null);
  const asBlob=async (image:{pixels:Uint8ClampedArray;width:number;height:number})=>{
   const c=document.createElement("canvas");c.width=image.width;c.height=image.height;const cx=c.getContext("2d");if(!cx)throw new Error("Image processing is unavailable.");
   const data=cx.createImageData(image.width,image.height);data.data.set(image.pixels);cx.putImageData(data,0,0);
   return await new Promise<Blob>((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(new Error("Cannot prepare image.")),"image/png"));
  };
  return {normal:await asBlob(enhanced),binary:()=>asBlob(adaptiveThreshold(enhanced)),paper:!!paper};
 }finally{bmp.close();}
}
type Pass={text:string;layout:string;confidence:number};
export async function scanReceipt(file:File, progress:(status:string,value:number)=>void,rotation=0,crop=0,signal?:AbortSignal,payment=false):Promise<{text:string;confidence:number;draft:Draft;paymentTexts:string[]}>{
 progress("Preparing photo",0);
 const blob=await prepareImage(file,rotation,crop);if(signal?.aborted)throw new Error("Scan cancelled.");

 const t=await load();if(signal?.aborted)throw new Error("Scan cancelled.");
 const root=window.location.origin+"/ocr";
 let worker:Worker|undefined,passIndex=0;
 const cancel=()=>{if(worker)void worker.terminate().catch(()=>{});};
 signal?.addEventListener("abort",cancel,{once:true});
 try{
  worker=await t.createWorker("eng",1,{workerPath:root+"/worker.min.js",corePath:root,langPath:root,workerBlobURL:false,cacheMethod:"write",logger:(m:{status:string;progress:number})=>progress(m.status==="recognizing text"?"Reading receipt":"Loading scanner",m.status==="recognizing text"?Math.min(.97,.12+.22*(passIndex+m.progress)):.04+.07*m.progress)});
  const passes:Pass[]=[];
  const run=async(img:Blob,psm:number)=>{
   if(signal?.aborted)throw new Error("Scan cancelled.");
   await worker!.setParameters({tessedit_pageseg_mode:String(psm),preserve_interword_spaces:"1"});
   const result=await worker!.recognize(img,{}, {text:true,tsv:true});
   if(signal?.aborted)throw new Error("Scan cancelled.");
   const {text,confidence,tsv}=result.data;passes.push({text,confidence,layout:reconstructReceipt(tsv)});passIndex++;
  };
  // Start with column-aware segmentation; use alternate image/layout only when needed.
  await run(blob,4);
  const sufficientlyClear=()=>{const best=selectReceiptCandidate(passes);if(!best)return false;const b=buildReceipt(best.draft);return !!best.draft.total&&best.draft.items.length>=2&&best.confidence>=84&&b.valid&&!b.warnings.length&&!best.draft.notes.length;};
  const enhanced=payment||!sufficientlyClear()?await paperImages(file,rotation,crop).catch(()=>null):null;
  if(payment||!sufficientlyClear())await run(enhanced?.normal??blob,6);
  if(payment||!sufficientlyClear())await run(blob,6);
  if(enhanced&&!sufficientlyClear())await run(await enhanced.binary(),6);
  if(enhanced&&!selectReceiptCandidate(passes)?.draft.total)await run(enhanced.normal,4);
  if(enhanced&&!selectReceiptCandidate(passes)?.draft.total)await run(await enhanced.binary(),4);
  const best=selectReceiptCandidate(passes);
  if(!best)throw new Error("No text detected. Try a clearer photo.");
  progress("Done",1);
  // Include primary/alternative text for supplemental payment slips; values are
  // only suggestions to be reviewed, never silently added to product rows.
  return {text:best.text,confidence:best.confidence,draft:best.draft,paymentTexts:passes.flatMap(p=>[p.text,p.layout]).filter(Boolean)};
 } finally {signal?.removeEventListener("abort",cancel);if(worker)await worker.terminate().catch(()=>{});}
}
// Conservative centering hint: find a bright neutral paper strip through the middle.
// Never crop more than one quarter of either side automatically.
export async function suggestCrop(file:File):Promise<number>{
 const bmp=await createImageBitmap(file);
 try{
  if(bmp.width>bmp.height*1.4)return 0;
  const canvas=document.createElement("canvas");canvas.width=160;canvas.height=160;
  const ctx=canvas.getContext("2d",{willReadFrequently:true});if(!ctx)return 0;
  ctx.drawImage(bmp,0,0,160,160);
  const data=ctx.getImageData(0,0,160,160).data, scores:number[]=[];
  for(let x=0;x<160;x++){let n=0,bright=0;for(let y=16;y<144;y+=2){const i=(y*160+x)*4;const r=data[i],g=data[i+1],b=data[i+2];if(Math.min(r,g,b)>155&&Math.max(r,g,b)-Math.min(r,g,b)<48)bright++;n++;}scores.push(bright/n);}
  const smooth=scores.map((v,i)=>scores.slice(Math.max(0,i-3),i+4).reduce((a,b)=>a+b,0)/scores.slice(Math.max(0,i-3),i+4).length);
  if(smooth[80]<.48)return 0;
  let l=80,r=80;
  while(l>0&&smooth[l-1]>.38)l--;while(r<159&&smooth[r+1]>.38)r++;
  if(r-l<45)return 0;
  const trim=Math.floor(Math.max(0,Math.min(l,159-r)-4)*100/160);
  return Math.min(24,trim);
 }finally{bmp.close();}
}
