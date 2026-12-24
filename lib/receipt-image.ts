// Conservative centered-paper detection. No network/model dependency.
// Rectifies row-wise perspective and removes the tabletop only where paper edges are reliable.
type Edge = {left:number;right:number};
export type Paper = {top:number;bottom:number;left:number;right:number;edges:Edge[];width:number;height:number};
const median=(v:number[])=>{const s=[...v].sort((a,b)=>a-b);return s[Math.floor(s.length/2)]??0;};
export function findPaper(pixels:Uint8ClampedArray|Uint8Array,w:number,h:number):Paper|null{
 const mw=160,mh=Math.max(1,Math.round(h*mw/w));if(mh<95||mh>650)return null;
 const mask=new Uint8Array(mw*mh), smooth=new Uint8Array(mask.length);
 for(let y=0;y<mh;y++)for(let x=0;x<mw;x++){
  let r=0,g=0,b=0,n=0;
  for(const dy of [.2,.5,.8])for(const dx of [.2,.5,.8]){const sx=Math.min(w-1,Math.floor((x+dx)*w/mw)),sy=Math.min(h-1,Math.floor((y+dy)*h/mh)),i=(sy*w+sx)*4;r+=pixels[i];g+=pixels[i+1];b+=pixels[i+2];n++;}
  mask[y*mw+x]=(Math.min(r,g,b)/n>125&&(Math.max(r,g,b)-Math.min(r,g,b))/n<52)?1:0;
 }
 for(let y=0;y<mh;y++)for(let x=0;x<mw;x++){
  let n=0,sum=0;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){if(x+dx>=0&&x+dx<mw&&y+dy>=0&&y+dy<mh){n++;sum+=mask[(y+dy)*mw+x+dx];}}
  smooth[y*mw+x]=sum/n>.50?1:0;
 }
 const seen=new Uint8Array(mask.length);let largest:number[]=[],second=0;
 for(let start=0;start<smooth.length;start++){
  if(!smooth[start]||seen[start])continue;
  const q=[start];seen[start]=1;
  for(let i=0;i<q.length;i++){const p=q[i],x=p%mw,y=Math.floor(p/mw);for(const v of [x>0?p-1:-1,x<mw-1?p+1:-1,y>0?p-mw:-1,y<mh-1?p+mw:-1])if(v>=0&&smooth[v]&&!seen[v]){seen[v]=1;q.push(v);}}
  if(q.length>largest.length){second=largest.length;largest=q;}else second=Math.max(second,q.length);
 }
 if(largest.length<mask.length*.12||second>largest.length*.33)return null;
 const left=new Array<number>(mh).fill(mw),right=new Array<number>(mh).fill(-1);
 for(const i of largest){const y=Math.floor(i/mw),x=i%mw;left[y]=Math.min(left[y],x);right[y]=Math.max(right[y],x);}
 const rows=left.map((l,y)=>({y,l,r:right[y],width:right[y]-l+1})).filter(v=>v.width>=25);
 if(rows.length<mh*.48)return null;
 const top=rows[0].y,bottom=rows.at(-1)!.y+1;
 const core=rows.filter(r=>r.y>=top+(bottom-top)*.12&&r.y<=bottom-(bottom-top)*.12);
 const width=median(core.map(r=>r.width));
 if(width<32||width>mw*.77)return null;
 // Avoid background/second receipts or wildly fluctuating silhouettes.
 if(median(core.map(r=>Math.abs(r.width-width)))>width*.16)return null;
 const edges:Edge[]=[];
 // Fit stable linear sides from the center of the document: avoid distortion
 // from wrinkled or locally occluded edges.
 const band=Math.max(5,Math.floor(core.length*.25));
 const upper=core.slice(0,band),lower=core.slice(-band);
 const y0=median(upper.map(r=>r.y)),y1=median(lower.map(r=>r.y));
 const l0=median(upper.map(r=>r.l)),l1=median(lower.map(r=>r.l));
 const r0=median(upper.map(r=>r.r)),r1=median(lower.map(r=>r.r));
 if(y1-y0<12||Math.abs(l1-l0)>width*.45||Math.abs(r1-r0)>width*.45)return null;
 for(let y=0;y<mh;y++){
   const t=(y-y0)/(y1-y0),l=l0+t*(l1-l0),r=r0+t*(r1-r0);
   edges.push({left:Math.max(0,(l-1.0)/mw),right:Math.min(1,(r+2.0)/mw)});
 }
 return {top:Math.max(0,(top-4)/mh),bottom:Math.min(1,(bottom+5)/mh),left:median(core.map(r=>r.l))/mw,right:(median(core.map(r=>r.r))+1)/mw,edges,width:mw,height:mh};
}
export function enhancePixels(pixels:Uint8ClampedArray|Uint8Array,w:number,h:number,paper:Paper|null){
 const sh=paper?Math.round((paper.bottom-paper.top)*h):h;
 const sw=paper?Math.round((paper.right-paper.left)*w):w;
 const scale=Math.min(paper?1.7:1,2800/Math.max(sw,sh),Math.sqrt(3500000/(sw*sh)));
 const width=Math.max(1,Math.round(sw*scale)),height=Math.max(1,Math.round(sh*scale));
 const output=new Uint8ClampedArray(width*height*4);
 for(let y=0;y<height;y++){
  const sy=Math.min(h-1,Math.max(0,(paper?paper.top+(y+.5)/height*(paper.bottom-paper.top):(y+.5)/height)*h-.5));
  const e=paper?.edges[Math.min(paper.height-1,Math.floor(sy/h*paper.height))];
  // Each row is normalized to the actual paper width; this removes perspective in the horizontal direction.
  const l=e?.left??0,r=e?.right??1;
  for(let x=0;x<width;x++){
   const sx=Math.min(w-1,Math.max(0,(l+(x+.5)/width*(r-l))*w-.5));
   const x0=Math.floor(sx),y0=Math.floor(sy),x1=Math.min(w-1,x0+1),y1=Math.min(h-1,y0+1),dx=sx-x0,dy=sy-y0;
   const lum=(x:number,y:number)=>{const p=(y*w+x)*4;return .299*pixels[p]+.587*pixels[p+1]+.114*pixels[p+2];};
   const g=(1-dy)*((1-dx)*lum(x0,y0)+dx*lum(x1,y0))+dy*((1-dx)*lum(x0,y1)+dx*lum(x1,y1));
   const v=Math.max(0,Math.min(255,(g-128)*1.28+128));const i=(y*width+x)*4;output[i]=output[i+1]=output[i+2]=v;output[i+3]=255;
  }
 }
 return {pixels:output,width,height};
}
// Locally adaptive threshold compensates for shadows and faded thermal ink.
// The original grayscale scan is always retained as another candidate.
export function adaptiveThreshold(source:{pixels:Uint8ClampedArray;width:number;height:number}){
 const {pixels,width:w,height:h}=source;const stride=w+1;
 const sum=new Float64Array((h+1)*stride),sq=new Float64Array(sum.length);
 for(let y=0;y<h;y++){let a=0,b=0;for(let x=0;x<w;x++){const v=pixels[(y*w+x)*4];a+=v;b+=v*v;const i=(y+1)*stride+x+1;sum[i]=sum[i-stride]+a;sq[i]=sq[i-stride]+b;}}
 const radius=Math.max(10,Math.round(w/35));const out=new Uint8ClampedArray(pixels.length);
 for(let y=0;y<h;y++){
  const t=Math.max(0,y-radius),b=Math.min(h,y+radius+1);
  for(let x=0;x<w;x++){
   const l=Math.max(0,x-radius),r=Math.min(w,x+radius+1),n=(b-t)*(r-l);
   const a=sum[b*stride+r]-sum[t*stride+r]-sum[b*stride+l]+sum[t*stride+l],s=sq[b*stride+r]-sq[t*stride+r]-sq[b*stride+l]+sq[t*stride+l];
   const mean=a/n,sd=Math.sqrt(Math.max(0,s/n-mean*mean)),threshold=mean*(1+.21*(sd/128-1));
   const p=(y*w+x)*4,v=pixels[p]<threshold?0:255;out[p]=out[p+1]=out[p+2]=v;out[p+3]=255;
  }
 }
 return {pixels:out,width:w,height:h};
}
