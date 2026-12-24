import { currencyOf, moneyFor, receiptSummary, type ReceiptItem } from "./receipt";

/** Format exactly the already-calculated final result; no money is recomputed. */
export function formatSplitText(items: ReceiptItem[], people: {name:string; amount:number}[]): string {
 const currency=currencyOf(items), money=moneyFor(currency), summary=receiptSummary(items);
 const lines=["Snaplit — Split result ("+currency+")", ...people.map(p=>p.name.replace(/[\r\n]+/g," ").trim()+": "+money.format(p.amount)), "", "Items: "+money.format(summary.subtotal)];
 if(summary.tax)lines.push("Tax: "+money.format(summary.tax));
 if(summary.service)lines.push("Service charge: "+money.format(summary.service));
 if(summary.tip)lines.push("Tips: "+money.format(summary.tip));
 lines.push("Total: "+money.format(summary.total));
 return lines.join("\n");
}

/** Include only the selected participant and their already-calculated share. */
export function formatPaymentReminder(items: ReceiptItem[], person: {name:string; amount:number}): string {
 const currency=currencyOf(items), money=moneyFor(currency);
 const name=person.name.replace(/[\r\n\u2028\u2029]+/g," ").trim();
 return "Hi "+name+"! Your share of our bill is "+currency+" "+money.format(person.amount)+". Please send it when you get a chance. Thanks!\n\n— Snaplit";
}
