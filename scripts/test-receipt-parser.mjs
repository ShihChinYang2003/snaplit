import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import ts from 'typescript';
import fs from 'node:fs';
import path from 'node:path';
const modules=new Map();
function load(file){file=path.resolve(file);if(!path.extname(file))file+='.ts';if(modules.has(file))return modules.get(file).exports;const mod={exports:{}};modules.set(file,mod);const req=createRequire(file);const out=ts.transpile(fs.readFileSync(file,'utf8'),{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS});new Function('require','module','exports',out)(s=>s.startsWith('.')?load(path.resolve(path.dirname(file),s)):req(s),mod,mod.exports);return mod.exports;}
const {parseReceipt,buildReceipt,allocate,paymentSlipTotal,selectReceiptCandidate}=load('lib/receipt-parser.ts');
const {calculateSplit,receiptSummary,currencyOf,moneyFor}=load('lib/receipt.ts');
const d=parseReceipt('Example Restaurant\nFried Rice 15.00\nNoodles 20.00\nDumplings 10.00\nSubtotal 45.00\nTax 3.15\nService Charge 5.00\nTotal 53.15\nVISA CHARGE 53.15');
let b=buildReceipt(d);assert.equal(d.items.length,3);assert.equal(b.total,5315);assert.equal(b.tax,315);assert.equal(b.service,500);assert.deepEqual(b.warnings,[]);
d.paid='60.00';assert.equal(buildReceipt(d).inferredTip,685);
d.tip='6.85';d.paid='';d.total='';b=buildReceipt(d);assert.equal(b.total,6000);
const all=b.items.map(i=>i.id);const people=['a','b','c'].map(id=>({id,name:id,selections:all,done:true,revision:0}));
assert.equal(Object.values(calculateSplit(b.items,people,3).totals).reduce((a,b)=>a+b,0),6000);
assert.equal(receiptSummary(b.items).tip,685);
let tw=parseReceipt('TWD\nTea 50\nNoodles 120\nTotal 170');let built=buildReceipt(tw);assert.equal(built.total,170);assert.equal(built.tax,0);assert.equal(built.items.length,2);assert.equal(currencyOf(built.items),'TWD');assert.equal(moneyFor('TWD').format(170),'NT$170');
let jp=parseReceipt('JPY\nRamen 800\nTax included 80\nTotal 800');assert.equal(buildReceipt(jp).total,800);assert.equal(buildReceipt(jp).tax,0);
let g=parseReceipt('Tea 5.00\nGratuity 1.00\nTotal 6.00');assert.equal(buildReceipt(g).service,100);assert.equal(buildReceipt(g).tip,0);
let disc=parseReceipt('Milk 5.00\nBread 3.00\nDiscount 1.00\nSubtotal 7.00\nTax 0.50\nTotal 7.50');disc.items[1].taxable=false;assert.equal(buildReceipt(disc).total,750);assert.equal(buildReceipt(disc).items[1].beforeTax,263);assert.equal(buildReceipt(disc).items[1].afterTax,263);
assert.deepEqual(allocate(2,[1,1,1]),[1,1,0]);
const shifted=parseReceipt('Tea 10.00\nNoodles 20.00\nSubtotal\nSales Ta% 30.00\nTotal 2.40\n32.40');
assert.equal(shifted.subtotal,'30.00');assert.equal(shifted.tax,'2.40');assert.equal(shifted.total,'32.40');assert.deepEqual(buildReceipt(shifted).warnings,[]);
const balance=parseReceipt('Tea 5.00\nBread 3.00\nSales Tax 0.50\nBALANCE 8.50\nTOTAL COUPONS 1.00');
assert.equal(balance.total,'8.50');assert.equal(balance.discount,'');assert.equal(buildReceipt(balance).total,850);
assert.equal(paymentSlipTotal('Subtotal 50.00\nTotal 60.00\nTip Guide\nTotal 65.00','USD'),'60.00');
assert.equal(paymentSlipTotal('Subtotal 50.00\nTip 18% 9.00','USD'),'');
const {reconstructReceipt}=load('lib/receipt-layout.ts');
const tsv='level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext\n5\t1\t1\t1\t1\t1\t12\t20\t40\t10\t90\tTea\n5\t1\t1\t1\t2\t1\t12\t40\t40\t10\t90\tTotal\n5\t1\t2\t1\t1\t1\t160\t21\t30\t10\t90\t5.00\n5\t1\t2\t1\t2\t1\t160\t41\t30\t10\t90\t5.00';
assert.equal(reconstructReceipt(tsv),'Tea 5.00\nTotal 5.00');
const candidate=selectReceiptCandidate([{text:'Tea 5.00\nTotal 9.00',confidence:90,layout:'Tea 5.00\nTotal 5.00'}]);
assert.equal(candidate.draft.total,'5.00');
const mismatch=parseReceipt('Tea 5.00\nSubtotal 7.00\nTotal 8.00');mismatch.paid='10.00';assert.equal(buildReceipt(mismatch).inferredTip,0);
console.log('PASS: layout reconstruction, balance, coupons, shifted tax, supplemental payment, safe tip inference');
console.log('PASS: receipt parsing, optional fields, TWD/JPY minor units, included tax, gratuity, discount, taxable items, paid-difference suggestion, cent conservation');
if(process.argv[2]){const data=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));let found=0,reconciled=0,noitems=0;for(const sample of data){const draft=parseReceipt(sample.text),res=buildReceipt(draft);if(draft.total)found++;if(draft.total&&res.valid&&!res.warnings.length)reconciled++;if(!draft.items.length)noitems++;console.log(sample.file.slice(0,15), 'OCR confidence',sample.confidence,'items',draft.items.length,'printed',draft.total||'none','computed',res.total,'warnings',res.warnings.length);}console.log({photos:data.length,printedTotalDetected:found,reconciled,noitems});}

// Smart Scan outputs are transcriptions, not calculated results.
const {extractTranscript}=load('lib/smart-ocr-response.ts');
const transcript=extractTranscript({choices:[{finish_reason:'stop',message:{content:'USD\nCoffee 10.00\nTea 20.00\nSubtotal 30.00\nTax 3.00\nGratuity 6.00\nTotal 39.00'}}]});
assert.equal(buildReceipt(parseReceipt(transcript)).total,3900);
assert.equal(extractTranscript({choices:[{finish_reason:'length',message:{content:'Coffee 10.00'}}]}),'');
assert.equal(extractTranscript({response:'NO_RECEIPT'}),'');
const {formatSplitText}=load('lib/split-export.ts');
const sample=buildReceipt(parseReceipt(transcript)).items;
const resultText=formatSplitText(sample,[{name:'A',amount:1300},{name:'B',amount:2600}]);
assert.equal(resultText,'Snaplit — Split result (USD)\nA: $13.00\nB: $26.00\n\nItems: $30.00\nTax: $3.00\nService charge: $6.00\nTotal: $39.00');
assert.ok(formatSplitText(built.items,[{name:'A',amount:170}]).includes('NT$170'));
console.log('PASS: smart transcription extraction, truncated response rejection, plaintext settlement export');

const {formatPaymentReminder}=load('lib/split-export.ts');
const reminder=formatPaymentReminder(sample,{name:'Alex',amount:2500});
assert.equal(reminder,'Hi Alex! Your share of our bill is USD $25.00. Please send it when you get a chance. Thanks!\n\n— Snaplit');
assert.ok(!reminder.includes('$39.00')&&!reminder.includes('You:'));
assert.ok(formatPaymentReminder(built.items,{name:'小林',amount:170}).includes('TWD NT$170'));
assert.ok(formatPaymentReminder(sample,{name:'A\nB',amount:1}).includes('Hi A B!'));
const {shareText}=load('lib/share-text.ts');
let sharedData, clipboardData;
const clipboard={writeText:async text=>{clipboardData=text;}};
assert.equal(await shareText({share:async data=>{sharedData=data;},clipboard},reminder),'shared');
assert.deepEqual(sharedData,{text:reminder});
assert.equal(clipboardData,undefined);
assert.equal(await shareText({share:async()=>{throw new DOMException('Cancelled','AbortError');},clipboard},reminder),'cancelled');
assert.equal(clipboardData,undefined);
assert.equal(await shareText({clipboard},reminder),'copied');
assert.equal(clipboardData,reminder);
assert.equal(await shareText({share:async()=>{throw Error('No share target');},clipboard},resultText),'copied');
assert.equal(clipboardData,resultText);
assert.equal(await shareText({},reminder),'manual');
assert.equal(await shareText({share:async()=>{throw Error('Must not open share');},clipboard},reminder,false),'copied');
console.log('PASS: individual payment reminders, native share, cancellation, clipboard and manual fallback');

// Expandable details must reconcile to the exact (already rounded) payable amounts.
const {calculateAllocations}=load('lib/receipt.ts');
const allocItems=[
 {id:'shared',name:'Shared food',detail:'',beforeTax:1000,afterTax:1102},
 {id:'solo',name:'Tea',detail:'',beforeTax:300,afterTax:330},
 {id:'fee',name:'Gratuity',detail:'',beforeTax:0,afterTax:101,splitEvenly:true,chargeKind:'service'},
 {id:'tip',name:'Tip',detail:'',beforeTax:0,afterTax:100,splitEvenly:true,chargeKind:'tip'}
];
const allocPeople=['a','b','c'].map((id,i)=>({id,name:id,selections:i===1?['shared','solo']:['shared'],done:true,revision:0}));
const allocations=calculateAllocations(allocItems,allocPeople);
assert.deepEqual(allocations.totals,calculateSplit(allocItems,allocPeople,3).totals);
assert.deepEqual(allocations.totals,{a:436,b:764,c:433});
for(const d of Object.values(allocations.breakdowns)){
 assert.equal(d.items.reduce((a,i)=>a+i.amount,0),d.subtotal);
 assert.equal(d.subtotal+d.tax+d.service+d.tip,d.total);
}
assert.deepEqual(allocations.breakdowns.b.items.map(i=>[i.name,i.amount,i.shareCount]),[['Shared food',333,3],['Tea',300,1]]);
assert.equal(Object.values(allocations.breakdowns).reduce((a,d)=>a+d.tax,0),132);
assert.equal(Object.values(allocations.breakdowns).reduce((a,d)=>a+d.service,0),101);
assert.equal(Object.values(allocations.breakdowns).reduce((a,d)=>a+d.tip,0),100);
assert.equal(calculateAllocations(built.items,[{id:'one',selections:built.items.map(i=>i.id)}]).breakdowns.one.tax,0);
assert.deepEqual(calculateAllocations([{id:'left',name:'Unclaimed',detail:'',beforeTax:100,afterTax:100}],[{id:'one',selections:[]}]).unclaimed,['left']);
console.log('PASS: participant itemized shares, exact rounded tax and fees, TWD without tax, unclaimed items');

// Real reported receipt failure: a cash-payment footer must not erase a real tax.
const ccCase=parseReceipt('USD\nMeal 99.73\nFried ice cream 8.00\nSUBTOTAL 107.73\nCC fee 3.58\nTAX 11.74\nTOTAL $123.05\nPay in Cash Total 119.47\n(DISCOUNTS excluded - TAX included)');
assert.equal(ccCase.tax,'11.74');
assert.equal(ccCase.includedTax,false);
assert.equal(ccCase.service,'3.58');
assert.equal(ccCase.total,'123.05');
assert.equal(buildReceipt(ccCase).total,12305);
assert.equal(buildReceipt(ccCase).inferredTip,0);
assert.deepEqual(buildReceipt(ccCase).warnings,[]);
assert.ok(ccCase.notes.some(n=>n.includes('alternative cash total')));
const cashFirst=parseReceipt('Meal 107.73\nSUBTOTAL 107.73\nPay in Cash Total 119.47\nCC fee 3.58\nTAX 11.74\nTOTAL 123.05\nTAX included');
assert.equal(cashFirst.total,'123.05');assert.equal(cashFirst.tax,'11.74');assert.equal(cashFirst.includedTax,false);
const includedCase=parseReceipt('JPY\nRamen 800\nTax included 80\nTotal 800');
assert.equal(includedCase.tax,'80');
assert.equal(includedCase.includedTax,true);
assert.equal(buildReceipt(includedCase).tax,0);
assert.equal(buildReceipt(includedCase).total,800);
const includedSummary=parseReceipt('Lunch 11.00\nSubtotal 11.00\nTax 1.00\nTotal 11.00');
assert.equal(includedSummary.tax,'1.00');assert.equal(includedSummary.includedTax,true);
assert.equal(buildReceipt(includedSummary).total,1100);
const taxAfterTotal=parseReceipt('Lunch 10.00\nSubtotal 10.00\nTotal 11.00\nTax 1.00');
assert.equal(taxAfterTotal.tax,'1.00');assert.equal(taxAfterTotal.includedTax,false);
assert.equal(buildReceipt(taxAfterTotal).total,1100);
const noTax=parseReceipt('TWD\n茶 30\n總計 30');
assert.equal(noTax.tax,'');assert.equal(buildReceipt(noTax).total,30);
console.log('PASS: tax-included footer reconciliation, alternate cash total, printed inclusive tax, tax after total, tax optional');
