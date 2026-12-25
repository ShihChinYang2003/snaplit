import { currencyOf, moneyFor, type ReceiptItem } from "./receipt";

/** Format exactly the already-calculated final result; no money is recomputed. */
export function formatSplitText(items: ReceiptItem[], people: {name:string; amount:number}[], billName?:string): string {
 const currency=currencyOf(items), money=moneyFor(currency);
 const title=cleanBillName(billName);
 return [...(title?[title]:[]),"Snaplit — Split result ("+currency+")",...people.map(p=>p.name.replace(/[\r\n\u2028\u2029]+/g," ").trim()+": "+money.format(p.amount))].join("\n");
}

/** A name is optional; do not include participant names or other shares. */
export function cleanBillName(value:unknown):string {
 return typeof value==="string"?value.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g," ").trim().slice(0,80):"";
}
export function formatPaymentReminder(items: ReceiptItem[], person: {amount:number; name?:string}, billName?:string): string {
 const currency=currencyOf(items), money=moneyFor(currency);
 const label=cleanBillName(billName)||"bill";
 return "Hi! Your share of our "+label+" is "+currency+" "+money.format(person.amount)+". Please send it when you get a chance. Thanks!\n\n— Snaplit";
}
