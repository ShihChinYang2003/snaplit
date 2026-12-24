import { env } from "cloudflare:workers";
import { Buffer } from "node:buffer";
import { extractTranscript, RECEIPT_TRANSCRIPTION_PROMPT, SMART_OCR_MODEL } from "@/lib/smart-ocr-response";

export const dynamic="force-dynamic";
const MAX_IMAGE_BYTES=2*1024*1024;
type AiBinding={run:(model:string,input:unknown)=>Promise<unknown>};
type Limiter={limit:(options:{key:string})=>Promise<{success:boolean}>};
function reply(body:unknown,status=200){
 return Response.json(body,{status,headers:{"Cache-Control":"no-store, private","Referrer-Policy":"no-referrer"}});
}
async function readImage(request:Request):Promise<Uint8Array|null>{
 const reader=request.body?.getReader();if(!reader)return null;
 const chunks:Uint8Array[]=[];let size=0;
 try {while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_IMAGE_BYTES){await reader.cancel();return null;}chunks.push(value);}}
 finally{reader.releaseLock();}
 if(size<4)return null;
 const result=new Uint8Array(size);let offset=0;for(const chunk of chunks){result.set(chunk,offset);offset+=chunk.length;}
 return result;
}
export async function POST(request:Request){
 // Only the fixed OCR inference is exposed, not an arbitrary AI proxy.
 const origin=request.headers.get("Origin");
 if(request.headers.get("X-Snaplit-Scan")!=="1"||request.headers.get("Sec-Fetch-Site")==="cross-site"||(origin&&origin!==new URL(request.url).origin))return reply({error:"Open Snaplit to scan a receipt."},403);
 if(request.headers.get("Content-Type")?.split(";")[0]!=="image/jpeg")return reply({error:"Choose a JPEG receipt photo."},415);
 if(Number(request.headers.get("Content-Length")??0)>MAX_IMAGE_BYTES)return reply({error:"Photo too large. Try a smaller photo."},413);
 const bindings=env as unknown as {AI?:AiBinding;SCAN_LIMIT?:Limiter};
 if(!bindings.AI||!bindings.SCAN_LIMIT)return reply({error:"Smart Scan is unavailable. Try Local Scan."},503);
 try{
  const bytes=await readImage(request);
  if(!bytes)return reply({error:"Photo is empty or too large."},413);
  if(bytes[0]!==0xff||bytes[1]!==0xd8||bytes[2]!==0xff)return reply({error:"Invalid receipt photo."},400);
  const key=request.headers.get("CF-Connecting-IP")||"unknown";
  if(!(await bindings.SCAN_LIMIT.limit({key})).success)return reply({error:"Smart Scan is busy. Try again in a minute or use Local Scan."},429);
  const data="data:image/jpeg;base64,"+Buffer.from(bytes).toString("base64");
  const answer=await bindings.AI.run(SMART_OCR_MODEL,{
   messages:[{role:"user",content:[{type:"text",text:RECEIPT_TRANSCRIPTION_PROMPT},{type:"image_url",image_url:{url:data}}]}],
   chat_template_kwargs:{enable_thinking:false},temperature:0.1,max_tokens:2400,stream:false
  });
  const text=extractTranscript(answer);
  if(!text)return reply({error:"Could not read a complete receipt. Try a clearer photo or Local Scan."},422);
  return reply({text});
 }catch{
  // Do not log the photo, model response, or OCR text. Free-plan quota and other
  // upstream errors fail closed; the user can still scan locally or enter manually.
  return reply({error:"Smart Scan is temporarily unavailable or its free daily quota has been reached. Try Local Scan."},503);
 }
}
