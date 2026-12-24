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
