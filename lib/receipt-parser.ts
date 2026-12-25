import { currencies, minorDigits, type Currency, type ReceiptItem } from "./receipt";
export type DraftLine = { id:string; name:string; amount:string; taxable:boolean; detail:string };
export type Draft = { currency:Currency; items:DraftLine[]; tax:string; service:string; tip:string; discount:string; subtotal:string; total:string; paid:string; includedTax:boolean; notes:string[] };
export const blankDraft = (currency:Currency="USD"): Draft => ({currency,items:[],tax:"",service:"",tip:"",discount:"",subtotal:"",total:"",paid:"",includedTax:false,notes:[]});
export const toUnits=(value:string,currency:Currency):number|null=>{
 const n=value.trim(); if(!n) return null;
 if(!/^\d+(\.\d{1,2})?$/.test(n)) return null;
 const scale=10**minorDigits(currency); const num=Number(n)*scale;
 return Number.isFinite(num)&&Math.abs(num-Math.round(num))<0.00001&&num<=10000000?Math.round(num):null;
};
export const unitsText=(amount:number,currency:Currency)=> (amount/10**minorDigits(currency)).toFixed(minorDigits(currency));
const clean=(s:string)=>s.normalize("NFKC").replace(/[‘’]/g,"'").replace(/\s+/g," ").trim();
export function inferCurrency(text:string):Currency {
 const t=text.normalize("NFKC").toUpperCase();
 for(const c of currencies)if(new RegExp("(?:^|\\n)\\s*"+c+"\\s*(?:$|\\n)|\\b"+c+"\\s*[$€£]?\\s*\\d|\\d[.,]\\d{2}\\s*"+c+"\\b").test(t))return c;
 if(/NT\$|新台幣|新臺幣|統一發票/.test(t))return "TWD";
 if(/HK\$/.test(t))return "HKD";
 // Isolated currency-like symbols in background noise must not override actual price symbols.
 const usd=(t.match(/\$\s*\d+[.,]\s*\d{2}\b/g)||[]).length;
 const eur=(t.match(/€\s*\d+[.,]\s*\d{2}\b/g)||[]).length;
 const gbp=(t.match(/£\s*\d+[.,]\s*\d{2}\b/g)||[]).length;
 if(eur>usd&&eur>=1&&eur>=gbp)return "EUR";
 if(gbp>usd&&gbp>=1)return "GBP";
 if(/₩\s*\d+/.test(t)&&!usd)return "KRW";
 if(/(?:¥\s*\d{2,}|\d+\s*円)/.test(t)&&!usd)return "JPY";
 return "USD";
}
type Field="tax"|"service"|"tip"|"discount"|"subtotal"|"total"|"paid";
type Amount={value:number;negative:boolean;index:number;end:number;text:string};
function amountsOf(line:string,currency:Currency):Amount[]{
 const decimal=/(?:[$€£¥₩]\s*)?(-?(?:\d{1,3}(?:,\d{3})+|\d+)\s*[.,]\s*\d{2})(?!\d)/g;
 const integer=/(?:[$¥₩]\s*)?(-?\d{1,3}(?:,\d{3})+|-?\d+)(?=\s*(?:[元円]|[A-Z])?\s*$)/g;
 const tokens=[...line.matchAll(minorDigits(currency)===0?integer:decimal)];
 return tokens.flatMap(m=>{
  const tail=line.slice(m.index!+m[0].length);if(/^\s*%/.test(tail)&&!/[\$€£¥₩]/.test(m[0]))return [];
  let x=m[1].replace(/\s/g,"").replace(/^-/, "");
  if(minorDigits(currency)>0){const split=Math.max(x.lastIndexOf("."),x.lastIndexOf(","));x=x.slice(0,split).replace(/,/g,"")+"."+x.slice(split+1);}else x=x.replace(/,/g,"");
  const value=toUnits(x,currency);return value===null?[]:[{value,negative:m[1].startsWith("-"),index:m.index!,end:m.index!+m[0].length,text:m[0]}];
 });
}
function classify(label:string):Field|"ignore"|"included"|null{
 const low=label.toLowerCase().replace(/\b(?:ta[%kx]|t[a4]x)\b/g,"tax").replace(/\bta%/g,"tax");
 if(/\b(?:(?:tax|vat|gst|hst)\s+(?:included|inclusive)|(?:included|incl\.?|inclusive)\s+(?:tax|vat|gst|hst))\b|內含稅|含稅/.test(low))return "included";
 if(/\b(?:suggest(?:ed|ions?)?|recommend(?:ed|ation)?|tip guide|tip options|total (?:coupons?|savings?|items?|number|discounts?|points)|items? total|(?:you|total) saved|potential savings|regular price|change(?: due)?|cash back|cash tender|discounts? applied|payment method)\b/.test(low))return "ignore";
 if(/\b(?:sub\s*[- ]?\s*total|ubtotal|net sales|net amount)\b|小計/.test(low))return "subtotal";
 if(/\b(?:total paid|amount paid|cash paid|paid amount|payment amount|charge total)\b|實付/.test(low))return "paid";
 if(/\b(?:tax|vat|gst|hst|pst|qst|sales tax)\b|稅額|消費稅|營業稅/.test(low))return /taxable|tax rate|before tax/.test(low)?"ignore":"tax";
 if(/service\s*(?:charge|fee)|gratuity|(?:^|\s)(?:cc\s+|card\s+|credit\s+)?fees?\b|服務費/.test(low))return "service";
 if(/\b(?:tip|tips)\b|小費/.test(low))return "tip";
 if(/\b(?:discount|coupon|savings|promotion|saving|member disc|student disc|student (?:event|evnet)|markdown)\b|折扣|折讓/.test(low))return "discount";
 if(/\b(?:grand total|total due|amount due|total|net total|balance|balance due|balance payable|amount payable)\b|合計|總計|應付|總額/.test(low))return "total";
 return null;
}
const paymentLine=/\b(?:visa|mastercard|amex|discover|debit|credit card|card no|authorization|approval|auth code|account|ref\s*#|terminal|transaction|register|cashier|barcode|receipt no|invoice no|tender|thank you|cash sale|card entry|signature)\b/i;
const dateLine=/\d{1,4}[/-]\d{1,2}[/-]\d{1,4}|\b\d{1,2}:\d{2}\b|\b\d{3}[- ]\d{3}[- ]\d{4}\b/;
function hasMoneyLine(str:string,currency:Currency){return amountsOf(str,currency).length>0;}
function normalizeRows(raw:string,currency:Currency,draft:Draft){
 const rows=raw.split(/\r?\n/).map(clean).filter(Boolean);
 // In US grocery receipts, B is often read as 8 immediately after the price.
 // Only repair this when the receipt independently contains several tax-code rows.
 if(rows.filter(r=>/\d[.,]\d{2}\s*\.?\s*[BT]\b/i.test(r)).length>=3){
   for(let i=0;i<rows.length;i++)rows[i]=rows[i].replace(/(\d[.,]\d{2})8(?=\s*(?:[.);|]|$))/g,"$1 B");
 }

 // OCR can offset the amount column by one text row: verify a complete arithmetic
 // sequence, never manufacture a missing value to make a total match.
 for(let i=0;i+3<rows.length;i++){
  const a=rows.slice(i,i+4),first=classify(a[0]),second=classify(a[1]),third=classify(a[2]);
  const av=amountsOf(a[1],currency).at(-1),bv=amountsOf(a[2],currency).at(-1),cv=amountsOf(a[3],currency).at(-1);
  if(first==="subtotal"&&!hasMoneyLine(a[0],currency)&&second==="tax"&&third==="total"&&av&&bv&&cv&&av.value+bv.value===cv.value&&!/\p{L}/u.test(a[3])){
   rows.splice(i,4,"Subtotal "+unitsText(av.value,currency),"Tax "+unitsText(bv.value,currency),"Total "+unitsText(cv.value,currency));draft.notes.push("Matched amounts from adjacent rows. Check the receipt."); 
  }
 }
 return rows;
}
function parseSingleReceipt(raw:string, override?:Currency):Draft{
 const currency=override??inferCurrency(raw),draft=blankDraft(currency);
 let lastName="",seenSummary=false,seenTotal=false,suggestedTips=false,lastItem:DraftLine|undefined;
 let taxParts:number[]=[],postTotalTaxParts:number[]=[],includedTaxAmounts:number[]=[],taxTotal:number|null=null,discount=0,lineDiscount=0,discountTotal:number|null=null;
 let includedWording=false;
 const cashTotals:number[]=[];
 let itemSection=false;
 const totals:{value:number;rank:number}[]=[];
 const lines=normalizeRows(raw,currency,draft);
 const set=(field:Field,value:number)=>{draft[field]=unitsText(value,currency);};
 const add=(field:"service"|"tip",amount:number)=>set(field,(toUnits(draft[field],currency)??0)+amount);
 const pushTotal=(value:number,rank:number)=>{if(value>0)totals.push({value,rank});};
 for(let index=0;index<lines.length;index++){
  let line=lines[index];
  if(/(?:suggested|recommended)\s+(?:gratuity|tip)|tip\s*(?:guide|suggestions|options)|suggested amounts|tip suing/i.test(line)){suggestedTips=true;continue;}
  if(/\b(?:thank you|change due|return any item|payment method|card entry|authorization|approval code|customer signature|cashier)\b/i.test(line)&&seenTotal){suggestedTips=true;continue;}
  if(dateLine.test(line))continue;
  const money=amountsOf(line,currency);
  let m=money.at(-1);
  let label=m?clean(line.slice(0,m.index)).replace(/^[^\p{L}\p{N}]+/u,""):line;
  let field=classify(label);
  if(field==="included"){
   includedWording=true;
   // A printed "Tax included 1.00" is informational, not a reason to erase an
   // independently recognized tax. Footer text may describe an alternative tender.
   if(m&&!suggestedTips&&!/cash|discount|total|payment|card/i.test(label))includedTaxAmounts.push(m.value);
   continue;
  }
  if(!m){
   // A label followed by an amount-only line occurs on narrow/column receipts.
   const next=lines[index+1]??"",nextMoney=amountsOf(next,currency);
   if(field&&field!=="ignore"&&nextMoney.length===1&&!/\p{L}/u.test(next)){
    m=nextMoney[0];index++;label=line;
   }else{
    if(!field&&/\p{L}{2}/u.test(line)&&line.length<100&&!seenSummary&&!paymentLine.test(line)&&!/^\s*(?:qty|quantity|description|price|items?|grocery|produce|meat|bakery)\b/i.test(line))lastName=line;
    continue;
   }
  }
  if(!m)continue;
  const amount=m.value,low=label.toLowerCase();
  // Tip suggestions are never items and never actual tips.
  if(suggestedTips&&(/%/.test(label)||field==="tip"||field==="service"))continue;
  if(/^\s*\d+(?:\.\d+)?\s*%\s*$/.test(label))continue;
  if(field==="ignore"){
   if(/\btotal (?:discounts?|coupons?)\b/i.test(label)&&!seenTotal)discountTotal=amount;
   continue;
  }
  if(field==="paid"){if(!suggestedTips)set("paid",amount);continue;}
  if(field==="subtotal"){
   if(!draft.subtotal&&!seenTotal)set("subtotal",amount);seenSummary=true;lastName="";continue;
  }
  if(field==="tax"){
   if(!suggestedTips){if(/\btotal\s+tax\b|\btax\s+total\b/i.test(label))taxTotal=amount;else if(!seenTotal)taxParts.push(amount);else postTotalTaxParts.push(amount);}continue;
  }
  if(field==="service"){if(!suggestedTips&&!seenTotal)add("service",amount);continue;}
  if(field==="tip"){if(!suggestedTips)add("tip",amount);continue;}
  if(field==="discount"){
   if(!seenTotal&&!seenSummary){
    if(/student disc|member disc|markdown/i.test(label)&&lastItem)lineDiscount+=amount;
    else discount+=amount;
   }
   continue;
  }
  if(field==="total"){
   if(!/\b(?:balance|total)\s+(?:savings|coupons|items|number|discount|points|tax)\b/i.test(label)&&!(/\bbalance\b/i.test(label)&&amount===0)){
    // Explicit printed Total outranks a balance, which outranks a card/transaction fallback.
    const alternateCash=/\b(?:pay(?:ing)?\s+in\s+cash|cash\s+(?:payment\s+)?total|total\s+(?:if\s+paying\s+|in\s+)?cash|cash\s+price)\b/i.test(label);
    if(alternateCash){cashTotals.push(amount);pushTotal(amount,2);seenSummary=true;lastName="";continue;}
    const rank=/\b(?:grand total|total due|total sales|total amt|total amount|amount due)\b/i.test(label)?4:/\bbalance\b/i.test(label)?3:paymentLine.test(label)?1:4;
    pushTotal(amount,rank);seenSummary=true;seenTotal=true;lastName="";
   }
   continue;
  }
  if(paymentLine.test(label)){
   // A payment reference with explicit total is handled above. Other payment lines
   // can corroborate a total but never become an item or replace a stronger total.
   if(/\b(?:visa|mastercard|amex|discover|cash sale)\b/i.test(label)&&amount>0&&seenSummary)pushTotal(amount,1);
   continue;
  }
  if(/^\s*(?:amount|amt)\s*:?\s*$/i.test(label)&&seenSummary){pushTotal(amount,1);continue;}
  if(seenSummary)continue;
  if(/\b(?:price (?:you|yo) pay|price to pay)\b/i.test(label)){
   if(lastItem){const old=toUnits(lastItem.amount,currency)??0;
    if(old>=amount){lastItem.amount=unitsText(amount,currency);lineDiscount=Math.max(0,lineDiscount-(old-amount));}
   }continue;
  }
  if(/\b(?:qty|quantity|unit price|regular price|each|price you pay)\b|\d+\s*(?:lb|1b|ib|kg)\b|\bper\s*(?:lb|kg)\b|\d+\s*@/i.test(label)){
   // Quantity and net line total may appear below the item's title.
   // A single unit-price line is never an extra item unless a pending title and an explicit integer quantity exist.
   const q=line.match(/^\s*(\d{1,3})\s*@\s*[$€£]?\s*\d+[.,]\s*\d{2}\s*(?:ea|each)\b/i);
   if(lastName&&/\p{L}{2}/u.test(lastName)&&draft.items.length<97&&(money.length>=2||q)){
    let name=lastName.replace(/^\s*(?:\d{5,}\s+)+/,"").trim();
    if(name.length<=120&&name.length>2&&!/\b(?:receipt|store|balance|price|discount|markdown)\b/i.test(name)){
     const value=money.length>=2?amount:Number(q![1])*amount;
     if(value>0&&value<=10000000){lastItem={id:"scan-"+draft.items.length,name,amount:unitsText(value,currency),taxable:true,detail:""};draft.items.push(lastItem);itemSection=true;}
     lastName="";
    }
   }
   continue;
  }
  if(/\b(?:item count|number of items|fuel points|sales associate|store|phone|server|table|order|guests|check #|member|balance|receipt|date|auth|tender|payment|cash|subtotal|total)\b/i.test(label)&&!itemSection)continue;
  let name=label.replace(/^\s*(?:\d{5,}\s+)+/,"").replace(/\s+[A-Z](?:F|T|B)?\s*$/,"").trim();
  if(!/[\p{L}]{2}/u.test(name)&&!lastName&&/^\s*[$€£¥₩]?\s*\d+[.,]\s*\d{2}\s*$/.test(line)){
   const next=lines[index+1]??"";
   if(/^\d{5,}\s+\p{L}/u.test(next)&&!hasMoneyLine(next,currency)){name=next.replace(/^\d{5,}\s+/,"").replace(/\s+[A-Z]{1,2}$/,"").trim();index++;}
  }
  // SKU/quantity/unit-price-only rows should belong to the previous product title.
  if(!/[\p{L}]{2}/u.test(name)&&lastName){name=lastName;lastName="";}
  if(!name||!/[\p{L}]{2}/u.test(name)||name.length>120||/\b(?:suggested|change|phone|receipt|cash|total|date|number|visa|mastercard|debit|balance)\b/i.test(name))continue;
  if(m.negative){discount+=amount;continue;}
  if(draft.items.length<97){lastItem={id:"scan-"+draft.items.length,name,amount:unitsText(amount,currency),taxable:true,detail:""};draft.items.push(lastItem);itemSection=true;}
  lastName="";
 }
 if(taxTotal!==null)set("tax",taxTotal);
 else if(taxParts.length)set("tax",taxParts.reduce((a,b)=>a+b,0));
 else if(postTotalTaxParts.length)set("tax",postTotalTaxParts.reduce((a,b)=>a+b,0));
 else if(includedTaxAmounts.length)set("tax",includedTaxAmounts.reduce((a,b)=>a+b,0));
 if(totals.length){
  const highest=Math.max(...totals.map(t=>t.rank)), candidates=totals.filter(t=>t.rank===highest);
  const counts=new Map<number,number>();for(const t of totals)counts.set(t.value,(counts.get(t.value)??0)+1);
  const chosen=[...candidates].sort((a,b)=>(counts.get(b.value)??0)-(counts.get(a.value)??0))[0];
  set("total",chosen.value);
  if(new Set(candidates.map(t=>t.value)).size>1)draft.notes.push("Multiple printed totals detected. Confirm which total belongs to this receipt.");
  if(cashTotals.some(v=>v!==chosen.value))draft.notes.push("An alternative cash total is printed. Confirm the total and fees for your payment method.");
 }
 const gross=draft.items.reduce((s,i)=>s+(toUnits(i.amount,currency)??0),0),sub=toUnits(draft.subtotal,currency);
 // Discard informational savings if the displayed item prices already match the printed subtotal.
 const discounts=discountTotal??(discount+lineDiscount);
 if(discounts>0&&sub!==gross&&sub!==gross+(toUnits(draft.service,currency)??0))set("discount",discounts);
 // Reconcile the inclusion flag against independently printed amounts before
 // applying tax. Never invent an amount or clear recognized tax, even when it
 // is already included in the prices. Compare exact minor units.
 const observedTax=toUnits(draft.tax,currency),expected=toUnits(draft.total,currency);
 const service=toUnits(draft.service,currency)??0,tip=toUnits(draft.tip,currency)??0,disc=toUnits(draft.discount,currency)??0;
 const net=gross-Math.min(disc,gross);
 const bases=new Set<number>();
 if(sub!==null){
  // Subtotals can be net or before a separately printed discount.
  bases.add(sub+service+tip);
  if(disc&&sub===gross)bases.add(sub-disc+service+tip);
  // Some receipts include the service charge in the printed subtotal.
  if(service&&gross>0&&(sub===gross+service||sub===net+service))bases.add(sub+tip-(disc&&sub===gross+service?disc:0));
 }
 if(draft.items.length&& (sub===null||[gross,net,gross+service,net+service].includes(sub)))bases.add(net+service+tip);
 const extraMatches=observedTax!==null&&observedTax>0&&expected!==null&&[...bases].some(v=>v+observedTax===expected);
 const includedMatches=observedTax!==null&&observedTax>0&&expected!==null&&bases.has(expected);
 draft.includedTax=includedWording;
 if(extraMatches&&!includedMatches)draft.includedTax=false;
 else if(includedMatches&&!extraMatches)draft.includedTax=true;
 if(includedWording&&observedTax!==null&&observedTax>0&&!extraMatches&&!includedMatches)draft.notes.push("Tax inclusion is unclear. Check whether the printed tax is already included in the prices.");

 if(!draft.items.length)draft.notes.push("No items detected. Enter items manually or rescan.");
 if(!draft.total)draft.notes.push("Receipt total not detected. Check all items.");
 return draft;
}

// Explicit document boundaries are emitted by Smart Scan. A plainly printed
// PAYMENT SLIP title is also supported for local OCR and pasted transcripts.
// Never separate two sheets by guessing from repeated Total/Tax lines alone.
type ReceiptDocument={kind:"receipt"|"payment";text:string};
export function splitReceiptDocuments(raw:string):ReceiptDocument[]{
 const docs:ReceiptDocument[]=[];
 let kind:ReceiptDocument["kind"]="receipt",rows:string[]=[];
 const flush=()=>{const text=rows.join("\n").trim();if(text&&(!/^[A-Z]{3}$/.test(text)||!currencies.includes(text as Currency)))docs.push({kind,text});rows=[];};
 for(const row of raw.split(/\r?\n/)){
  const line=clean(row);
  const marker=line.match(/^(?:#{1,6}\s*)?(?:\*\*)?\[\s*(ITEMIZED RECEIPT|PAYMENT SLIP)\s*\](?:\*\*)?\s*(?:[:\-]\s*)?([A-Z]{3})?$/i);
  const paymentHeading=/^(?:CARD |CREDIT CARD )?PAYMENT SLIP$/i.test(line);
  if(marker||(paymentHeading&&kind!=="payment")){
   flush();kind=(marker?.[1]?.toUpperCase()==="ITEMIZED RECEIPT")?"receipt":"payment";
   const inlineCurrency=marker?.[2]?.toUpperCase();if(inlineCurrency&&currencies.includes(inlineCurrency as Currency))rows.push(inlineCurrency);continue;
  }
  rows.push(row);
 }
 flush();return docs;
}
// A payment slip is independent evidence, not a second source of item rows,
// tax, discounts or service charges. Suggested tips are never actual charges.
type SlipReading={base:number|null;final:number|null;tip:number|null;ambiguous:boolean;tax:number[];service:number[]};
function readPaymentSlip(text:string,currency:Currency):SlipReading{
 const rows=text.split(/\r?\n/).map(clean).filter(Boolean);
 const base=new Set<number>(),subtotals=new Set<number>(),totals=new Set<number>(),paid=new Set<number>(),tips=new Set<number>(),tax=new Set<number>(),service=new Set<number>();
 for(let i=0;i<rows.length;i++){
  const line=rows[i];
  if(/(?:suggested|recommended)\s+(?:gratuity|tip)|tip\s*(?:guide|suggestions|options)|suggested amounts/i.test(line))break;
  if(dateLine.test(line))continue;
  let m=amountsOf(line,currency).at(-1);
  const label=(m?line.slice(0,m.index):line).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu,"").trim();
  if(/%|suggest|recommend|savings|discount|coupon|change|cash back|balance|alternative|pay in cash|cash total|total cash/i.test(label))continue;
  if(/tax|vat|gst|hst|稅額/i.test(label)){if(m)tax.add(m.value);continue;}
  if(/gratuity|service charge|service fee|\b(?:cc|card) fee|服務費/i.test(label)){if(m)service.add(m.value);continue;}
  const group=/^\s*(?:amount paid|total paid|paid amount|payment amount|charge total|final total|total charged|charged amount|實付)\s*$/i.test(label)?paid:
   /^\s*(?:total|grand total|total amount|total amt|總計|總額|合計)\s*$/i.test(label)?totals:
   /^\s*(?:amount|amt|base amount|sale amount|purchase amount|check total|amount before tip|total before tip)\s*$/i.test(label)?base:
   /^\s*(?:tip|tips|小費)\s*$/i.test(label)?tips:/^\s*(?:subtotal|sub total)\s*$/i.test(label)?subtotals:null;
  if(!group)continue;
  if(!m&&i+1<rows.length&&!/\p{L}/u.test(rows[i+1]))m=amountsOf(rows[i+1],currency).at(-1);
  if(m&&!m.negative)group.add(m.value);
 }
 // Explicit paid/charged values outrank a printed pre-tip total. A different
 // total may corroborate the base, but may not be counted a second time.
 const final=paid.size===1?[...paid][0]:paid.size===0&&totals.size===1?[...totals][0]:null;
 if(paid.size===1&&totals.size===1&&[...totals][0]!==final)base.add([...totals][0]);
 if(!base.size&&!tax.size&&!service.size)for(const value of subtotals)base.add(value);
 const ambiguous=base.size>1||tips.size>1||paid.size>1||totals.size>1;
 return {base:base.size===1?[...base][0]:null,final,tip:tips.size===1?[...tips][0]:null,ambiguous,tax:[...tax],service:[...service]};
}
type PaymentMerge={draft:Draft;matched:boolean;message:string};
export function mergePaymentSlip(receipt:Draft,text:string,supplemental=false):PaymentMerge{
 const currency=receipt.currency;
 const docs=splitReceiptDocuments(text);
 const slipDocs=docs.filter(d=>d.kind==="payment");
 // An explicitly selected supplemental scan may be unmarked. Multiple slip
 // sections are not silently combined (two card copies or split tenders).
 const reject=(message:string):PaymentMerge=>({draft:{...receipt,notes:[...new Set([...receipt.notes,message])]},matched:false,message});
 if(slipDocs.length>1)return reject("Multiple payment slips detected. Confirm the final paid amount manually.");
 const slipText=slipDocs[0]?.text??text;
 const explicitCurrency=slipText.split(/\r?\n/).map(s=>s.trim().toUpperCase()).find(s=>currencies.includes(s as Currency));
 if(explicitCurrency&&explicitCurrency!==currency)return reject("The payment slip currency does not match the receipt.");
 const slip=readPaymentSlip(slipText,currency);
 if(slip.ambiguous||slip.final===null||slip.final<=0)return reject("Payment slip amount is unclear. Enter the final paid amount manually.");
 const calc=buildReceipt(receipt),expected=toUnits(receipt.total,currency),alreadyPaid=toUnits(receipt.paid,currency);
 // First reconcile the itemized receipt. A difference due to missing items,
 // tax or a discount must never be disguised as a payment-slip tip.
 if(!calc.valid||(!supplemental&&expected===null)||(expected!==null&&calc.total!==expected)||calc.warnings.some(w=>w!=="Paid amount is below the calculated total."))return reject("Check the itemized receipt total before applying the payment slip.");
 if(receipt.notes.some(n=>n.startsWith("Multiple printed totals")||n.startsWith("Tax inclusion is unclear")))return reject("Confirm the itemized receipt total before applying the payment slip.");
 if(alreadyPaid!==null&&alreadyPaid!==slip.final)return reject("The receipt and payment slip show different paid amounts. Check both.");
 // Receipts can already contain part or all of a printed tip. Compare with
 // the pre-tip amount as well as the complete itemized total.
 const originalTip=toUnits(receipt.tip,currency)??0,delta=slip.final-calc.total;
 if(delta<0)return reject("Payment slip is below the itemized total. Check cash discounts or partial payments.");
 const baseMatch=slip.base===calc.total||slip.base===calc.total-originalTip;
 if(slip.base!==null&&!baseMatch)return reject("Payment slip base amount does not match the itemized receipt.");
 const explicitTipMatches=slip.tip!==null&&(slip.tip===delta||slip.tip===originalTip+delta);
 const compatible=delta===0?slip.tip===null||slip.tip===0||slip.tip===originalTip||slip.tip===(toUnits(receipt.service,currency)??0):slip.tip===null||explicitTipMatches;
 if(!compatible)return reject("Payment slip tip and total do not reconcile. Verify the amounts.");
 if(delta>0&&!explicitTipMatches&&(slip.tax.some(t=>t!==(toUnits(receipt.tax,currency)??0))||slip.service.some(t=>t!==(toUnits(receipt.service,currency)??0))))return reject("Payment slip shows different taxes or fees. Verify those charges before adding a tip.");
 if(delta>0&&!baseMatch&&!explicitTipMatches&&!supplemental)return reject("Could not match the payment slip to this receipt. Confirm the paid amount manually.");
 const draft={...receipt,paid:unitsText(slip.final,currency),notes:[...receipt.notes]};
 if(delta>0&&explicitTipMatches){
  draft.tip=unitsText(originalTip+delta,currency);
  draft.total=unitsText(slip.final,currency); // independently printed final total
 }
 const message="Receipt and payment slip matched. Verify the final paid amount.";
 if(!supplemental)draft.notes.push(message);
 return {draft,matched:true,message};
}
export function parseReceipt(raw:string,override?:Currency):Draft{
 const docs=splitReceiptDocuments(raw);
 const receipts=docs.filter(d=>d.kind==="receipt"),slips=docs.filter(d=>d.kind==="payment");
 const currency=override??inferCurrency(receipts[0]?.text??raw);
 if(!slips.length&&receipts.length<=1)return parseSingleReceipt(receipts[0]?.text??raw,currency);
 if(!receipts.length){const draft=blankDraft(currency);draft.notes.push("No itemized receipt detected. Scan the receipt with the purchased items.");return draft;}
 const draft=parseSingleReceipt(receipts[0].text,currency);
 if(receipts.length>1){draft.notes.push("Multiple itemized receipts detected. Scan one bill at a time.");return draft;}
 if(slips.length!==1){draft.notes.push("Multiple payment slips detected. Confirm the final paid amount manually.");return draft;}
 return mergePaymentSlip(draft,slips[0].text).draft;
}

// Candidate ranking prioritizes observed totals and independently read subtotal/fee
// reconciliation. It never inserts new prices or fills a discrepancy silently.
export function receiptQuality(d:Draft,confidence=0):number{
 const b=buildReceipt(d),total=toUnits(d.total,d.currency),sub=toUnits(d.subtotal,d.currency);
 const diff=total===null?1:Math.abs(b.total-total)/Math.max(total,1);
 let score=(total!==null?55:0)+(d.items.length?12:0)+Math.min(d.items.length,14)*.8+confidence*.22;
 if(total!==null)score+=Math.max(-30,35-70*diff);
 if(sub!==null)score+=b.warnings.some(w=>w.startsWith("Subtotal"))?-8:12;
 if(!b.valid)score-=25;
 if(d.notes.some(n=>n.startsWith("Multiple printed totals")))score-=15;
 if(d.notes.some(n=>n.startsWith("Receipt and payment slip matched")))score+=8;
 return score;
}
type Candidate={text:string;confidence:number;draft:Draft;layout:boolean;source:number};
const nameKey=(name:string)=>name.toLowerCase().replace(/\b\d{5,}\b/g,"").replace(/[^\p{L}\p{N}]+/gu," ").trim();
function similarity(a:string,b:string):number{
 const x=nameKey(a),y=nameKey(b);if(x===y&&x.length>=3)return 1;if(x.length<3||y.length<3)return 0;
 const aa=x.split(" ").filter(s=>s.length>1),bb=y.split(" ").filter(s=>s.length>1);
 const shared=aa.filter(t=>bb.includes(t)).length, tokens=2*shared/Math.max(aa.length+bb.length,1);
 const s=(v:string)=>new Set(Array.from({length:Math.max(1,v.length-2)},(_,i)=>v.slice(i,i+3)));
 const xs=s(x),ys=s(y),same=[...xs].filter(k=>ys.has(k)).length;
 const tri=2*same/Math.max(xs.size+ys.size,1);
 return Math.max(tokens,tri);
}
// Align only independently observed item labels; sequence ordering avoids treating
// repeated product names as one product. No synthetic prices are generated.
function alignItems(a:DraftLine[],b:DraftLine[]){
 const dp=Array.from({length:a.length+1},()=>new Float64Array(b.length+1)),directions=Array.from({length:a.length+1},()=>new Uint8Array(b.length+1));
 for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++){
  const sim=similarity(a[i-1].name,b[j-1].name);
  const same=a[i-1].amount===b[j-1].amount;
  const match=sim>=.62||(same&&sim>=.35)?dp[i-1][j-1]+sim+(same?.6:0):-1;
  const up=dp[i-1][j],left=dp[i][j-1];
  if(match>0&&match>=up&&match>=left){dp[i][j]=match;directions[i][j]=1;}
  else if(up>=left){dp[i][j]=up;directions[i][j]=2;}else{dp[i][j]=left;directions[i][j]=3;}
 }
 const pairs:{a:number;b:number}[]=[];let i=a.length,j=b.length;
 while(i&&j){const v=directions[i][j];if(v===1){pairs.push({a:--i,b:--j});}else if(v===2)i--;else j--;}
 return pairs.reverse();
}
function reconcileObserved(base:Candidate,others:Candidate[]):Candidate|null{
 const d=base.draft,c=d.currency,target=toUnits(d.total,c);
 if(splitReceiptDocuments(base.text).length>1||target===null||d.items.length<3||d.items.length>60||d.notes.some(n=>n.startsWith("Multiple printed totals")))return null;
 const usable=others.filter(x=>splitReceiptDocuments(x.text).length===1&&x.source!==base.source&&x.draft.currency===c&&(!x.draft.total||x.draft.total===d.total)&&x.draft.items.length>=3);
 const aligned=usable.map(o=>({o,pairs:alignItems(d.items,o.draft.items)})).filter(o=>o.pairs.length>=Math.max(2,Math.ceil(Math.min(d.items.length,o.o.draft.items.length)*.55)));
 if(!aligned.length)return null;
 // Summary amounts must themselves have been read by OCR, and a subtotal must
 // corroborate the total after any actual taxes/fees are applied.
 const fields=["subtotal","tax","service","tip","discount"] as const;
 const options=fields.map(k=>{
  const counts=new Map<string,Set<number>>();
  for(const a of [base,...aligned.map(x=>x.o)])if(a.draft.total===d.total&&a.draft[k]){const v=a.draft[k];if(!counts.has(v))counts.set(v,new Set());counts.get(v)!.add(a.source);}
  return [...counts.entries()].sort((a,b)=>b[1].size-a[1].size).slice(0,2).map(x=>x[0]);
 });
 let candidates:Draft[]=[{...d,items:[]}];
 for(let f=0;f<fields.length;f++){const k=fields[f],values=options[f].length?options[f]:[""];candidates=candidates.flatMap(x=>values.map(v=>({...x,[k]:v}))).slice(0,32);}
 const choices=d.items.map(item=>new Map<string,DraftLine>([[item.amount,item]]));
 // A missing line is accepted only if its name+price is observed by two separate OCR passes,
 // between the same matched neighboring rows, rather than invented from the residual.
 const extras=new Map<string,{at:number;item:DraftLine;sources:Set<number>}>();
 for(const {o,pairs} of aligned){
  for(const p of pairs){const x=d.items[p.a],y=o.draft.items[p.b];if(similarity(x.name,y.name)>=.62)choices[p.a].set(y.amount,{...x,amount:y.amount});}
  for(let i=0;i<pairs.length-1;i++){
   const a=pairs[i],b=pairs[i+1];if(b.a!==a.a+1||b.b!==a.b+2)continue;
   const it=o.draft.items[a.b+1];if(!it.amount||toUnits(it.amount,c)===0||similarity(it.name,d.items[a.a].name)>.85||similarity(it.name,d.items[b.a].name)>.85)continue;
   const key=a.a+":"+nameKey(it.name)+":"+it.amount,found=extras.get(key);
   if(found)found.sources.add(o.source);else extras.set(key,{at:a.a+1,item:it,sources:new Set([o.source])});
  }
 }
 const inserts=[...extras.values()].filter(v=>v.sources.size>=2);
 const slots: {item:DraftLine;cost:number}[][]=[];
 for(let i=0;i<d.items.length;i++){
  for(const ex of inserts.filter(x=>x.at===i).slice(0,1))slots.push([{item:{...ex.item,amount:""},cost:0},{item:ex.item,cost:1}]);
  slots.push([...choices[i].values()].slice(0,4).map((item,j)=>({item,cost:j?1:0})));
 }
 // Solve at most two observed row differences; ambiguous matches stay unresolved.
 const matches=new Map<string,Draft>();let operations=0;
 for(const summary of candidates){
  const tax=summary.includedTax?0:(toUnits(summary.tax,c)??0),service=toUnits(summary.service,c)??0,tip=toUnits(summary.tip,c)??0,disc=toUnits(summary.discount,c)??0;
  const grossTarget=target-tax-service-tip+disc,sub=toUnits(summary.subtotal,c);
  if(grossTarget<0||sub!==null&&![grossTarget,grossTarget-disc,grossTarget+service,grossTarget-disc+service].includes(sub))continue;
  type State={cost:number;items:DraftLine[];ambiguous:boolean};
  let states=new Map<number,State>([[0,{cost:0,items:[],ambiguous:false}]]);
  for(const slot of slots){const next=new Map<number,State>();
   for(const [sum,state] of states)for(const option of slot){
    if(++operations>100000)return null;const cost=state.cost+option.cost;if(cost>2)continue;
    const amt=toUnits(option.item.amount,c)??0,value=sum+amt;if(value>grossTarget)continue;
    const items=option.item.amount?[...state.items,option.item]:state.items;
    const existing=next.get(value);if(!existing||cost<existing.cost)next.set(value,{cost,items,ambiguous:state.ambiguous});else if(cost===existing.cost&&existing.items.map(x=>x.amount).join(",")!==items.map(x=>x.amount).join(","))existing.ambiguous=true;
   }
   states=next;
  }
  const state=states.get(grossTarget);if(!state||state.ambiguous||!state.items.length)continue;
  const merged={...summary,items:state.items.map((item,i)=>({...item,id:"scan-"+i})),notes:[...d.notes,"Cross-checked alternative OCR readings. Verify every item and amount."]};
  const b=buildReceipt(merged);if(!b.valid||b.warnings.length)continue;
  const key=merged.items.map(x=>x.amount).join(",")+":"+fields.map(k=>merged[k]).join(":");
  matches.set(key,merged);
 }
 if(matches.size!==1)return null;
 return {...base,draft:[...matches.values()][0]};
}
export function selectReceiptCandidate(passes:{text:string;confidence:number;layout?:string}[]){
 const candidates=passes.flatMap((p,source)=>[p.text,p.layout].filter((s):s is string=>!!s).map(text=>({text,confidence:p.confidence,draft:parseReceipt(text),layout:p.layout===text,source})));
 const sorted=candidates.sort((a,b)=>receiptQuality(b.draft,b.confidence)-receiptQuality(a.draft,a.confidence));
 const best=sorted[0];if(!best)return undefined;
 const initial=buildReceipt(best.draft);if(best.draft.total&&initial.valid&&!initial.warnings.length)return best;
 // Try only a small number of strong candidate layouts, never add a residual
 // "missing item" or infer a missing price without supporting OCR text.
 const merged=sorted.slice(0,6).flatMap(a=>{const b=reconcileObserved(a,sorted);return b?[b]:[];});
 return [...sorted,...merged].sort((a,b)=>receiptQuality(b.draft,b.confidence)-receiptQuality(a.draft,a.confidence))[0];
}
// Payment slips are supplemental: never parse their amounts into product rows.
export function paymentSlipTotal(text:string, currency:Currency):string{
 const slip=readPaymentSlip(text,currency);
 return slip.ambiguous||slip.final===null||slip.final<=0?"":unitsText(slip.final,currency);
}
export function allocate(total:number, weights:number[]):number[]{
 const sum=weights.reduce((a,b)=>a+b,0);
 if(!sum) return weights.map(()=>0);
 const exact=weights.map(w=>total*w/sum);
 const result=exact.map(Math.floor);
 let remainder=total-result.reduce((a,b)=>a+b,0);
 const order=exact.map((x,i)=>({i,r:x-result[i]})).sort((a,b)=>b.r-a.r||a.i-b.i);
 for(const {i} of order){if(remainder--<=0)break;result[i]++;}
 return result;
}
export function buildReceipt(draft:Draft){
 const c=draft.currency; const parse=(v:string)=>toUnits(v,c);
 const amounts=draft.items.map(i=>parse(i.amount));
 const numeric=[draft.tax,draft.service,draft.tip,draft.discount,draft.subtotal,draft.total,draft.paid];
 const valid=draft.items.length>0&&draft.items.length<=97&&!draft.items.some((i,n)=>!i.name.trim()||amounts[n]===null)&&!numeric.some(v=>v.trim()&&parse(v)===null);
 const base=amounts.map(a=>a??0), gross=base.reduce((a,b)=>a+b,0);
 const discount=parse(draft.discount)??0, tax=draft.includedTax?0:parse(draft.tax)??0, service=parse(draft.service)??0, printedTip=parse(draft.tip)??0;
 const disc=allocate(Math.min(discount,gross),base);
 const net=base.map((x,i)=>x-disc[i]);
 const weights=net.map((x,i)=>draft.items[i].taxable?x:0), taxShares=allocate(tax,weights);
 const subtotal=gross-Math.min(discount,gross);
 const computed=subtotal+tax+service+printedTip;
 const expected=parse(draft.total), paid=parse(draft.paid);
 const printedSubtotal=parse(draft.subtotal);
 const subtotalMatches=printedSubtotal!==null&&[gross,subtotal,gross+service,subtotal+service].includes(printedSubtotal);
 const inferredTip=paid!==null&&paid>computed&&(printedSubtotal===null||subtotalMatches)&&(expected===null||expected===computed||(expected===paid&&subtotalMatches))?paid-computed:
  paid===null&&expected!==null&&expected>computed&&subtotalMatches&&!printedTip?expected-computed:0;
 const warnings:string[]=[];
 if(discount>gross)warnings.push("Discount exceeds the item total.");
 if(tax>0&&!weights.some(Boolean))warnings.push("Select which items are taxable.");
 if(draft.subtotal&&!subtotalMatches)warnings.push("Subtotal does not match the items.");
 if(expected!==null&&expected!==computed)warnings.push("Receipt total does not match. Check the amounts.");
 if(paid!==null&&paid<computed)warnings.push("Paid amount is below the calculated total.");
 const items:ReceiptItem[]=draft.items.map((i,n)=>({id:i.id,name:i.name.trim(),detail:i.detail.trim(),beforeTax:net[n],afterTax:net[n]+taxShares[n],currency:c}));
 if(service)items.push({id:"fee-service",name:"Service charge",detail:"Split equally",beforeTax:0,afterTax:service,splitEvenly:true,currency:c,chargeKind:"service"});
 if(printedTip)items.push({id:"fee-tip",name:"Tip",detail:"Split equally",beforeTax:0,afterTax:printedTip,splitEvenly:true,currency:c,chargeKind:"tip"});
 return {items,subtotal,tax,service,tip:printedTip,total:computed,inferredTip,warnings,valid:valid&&discount<=gross&&!(tax>0&&!weights.some(Boolean))};
}
