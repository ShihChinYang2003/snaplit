// Tesseract TSV supplies word positions even when its plain-text line order is wrong.
type Word = {x:number;y:number;w:number;h:number;confidence:number;text:string};
type Row = {words:Word[];y:number;h:number};
export function reconstructReceipt(tsv:string|null|undefined):string {
 if(!tsv)return "";
 const words:Word[]=[];
 for(const line of tsv.split(/\r?\n/).slice(1)){
  const c=line.split("\t");if(c.length<12||c[0]!=="5")continue;
  const [x,y,w,h,confidence]=c.slice(6,11).map(Number);const text=c.slice(11).join("\t").trim();
  if(text&&[x,y,w,h,confidence].every(Number.isFinite)&&w>0&&h>0&&confidence>=0)words.push({x,y,w,h,confidence,text});
 }
 if(!words.length)return "";
 const sorted=words.map(w=>w.h).sort((a,b)=>a-b), typical=sorted[Math.floor(sorted.length/2)]||12;
 const rows:Row[]=[];
 for(const w of words.sort((a,b)=>a.y+a.h/2-b.y-b.h/2||a.x-b.x)){
  const cy=w.y+w.h/2;let candidate:Row|undefined;let best=Infinity;
  // Horizontal matching is independent of Tesseract's block/line breaks.
  for(let i=rows.length-1;i>=0;i--){const r=rows[i];const delta=Math.abs(cy-r.y);if(cy-r.y>Math.max(typical*1.8,w.h))break;
   if(delta<=Math.max(typical*.44,Math.min(r.h,w.h)*.58)&&delta<best){candidate=r;best=delta;}
  }
  if(candidate){candidate.words.push(w);candidate.y=(candidate.y*(candidate.words.length-1)+cy)/candidate.words.length;candidate.h=Math.min(typical*1.4,Math.max(candidate.h,w.h));}
  else rows.push({words:[w],y:cy,h:w.h});
 }
 return rows.sort((a,b)=>a.y-b.y).map(r=>r.words.sort((a,b)=>a.x-b.x).map(w=>w.text).join(" ")).join("\n");
}
