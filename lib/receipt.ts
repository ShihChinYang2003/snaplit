// Integer minor units throughout. Legacy receipts without currency remain USD.
export type ReceiptItem = { id: string; name: string; detail: string; beforeTax: number; afterTax: number; splitEvenly?: true; currency?: Currency; chargeKind?: "service" | "tip" };
export const currencies = ["USD","TWD","JPY","HKD","EUR","GBP","CAD","AUD","KRW","SGD","CNY","THB","VND","MYR","INR","CHF","NZD","PHP","MXN"] as const;
export type Currency = typeof currencies[number];
export function currencyOf(items: ReceiptItem[]): Currency { return items.find(i => i.currency)?.currency ?? "USD"; }
export function minorDigits(currency: Currency) { return ["TWD","JPY","KRW","VND"].includes(currency) ? 0 : 2; }
export function moneyFor(currency: Currency) {
  const digits = minorDigits(currency);
  const fmt = new Intl.NumberFormat("en-US", {style:"currency",currency,minimumFractionDigits:digits,maximumFractionDigits:digits});
  return {format: (units:number) => fmt.format(units / 10**digits)};
}
export const money = moneyFor("USD");
function chargeKind(item:ReceiptItem) { return item.chargeKind ?? (/tip/i.test(item.name) ? "tip" : "service"); }
export function receiptSummary(items: ReceiptItem[]) {
 const product = items.filter(i=>!i.splitEvenly);
 return {subtotal:product.reduce((a,i)=>a+i.beforeTax,0),
 tax:product.reduce((a,i)=>a+i.afterTax-i.beforeTax,0),
 service:items.filter(i=>i.splitEvenly&&chargeKind(i)==="service").reduce((a,i)=>a+i.afterTax,0),
 tip:items.filter(i=>i.splitEvenly&&chargeKind(i)==="tip").reduce((a,i)=>a+i.afterTax,0),
 total:items.reduce((a,i)=>a+i.afterTax,0)};
}
export type SharedPerson = { id: string; name: string; selections: string[]; done: boolean; revision: number };
export type SplitView = {
  id: string; expected: number; revision: number; items: ReceiptItem[]; billName:string;
  people: SharedPerson[]; meId: string | null; isHost: boolean;
  allDone: boolean; unclaimed: string[]; totals: Record<string, number> | null;
};

export type ParticipantBreakdown = {
  items: {id:string; name:string; amount:number; shareCount:number}[];
  subtotal:number; tax:number; service:number; tip:number; total:number;
};

function minorShare(total:number,count:number,index:number) {
  const base=Math.floor(total/count);
  return base+(index<total-base*count?1:0);
}

/** Use the identical integer allocation for the amounts and their itemized breakdown.
 *  The selection order is always participant join/add order. Tax is the difference
 *  between the rounded after-tax and rounded pre-tax share of each item. */
export function calculateAllocations(items:ReceiptItem[],people:Pick<SharedPerson,"id"|"selections">[]) {
  const breakdowns:Record<string,ParticipantBreakdown>=Object.fromEntries(people.map(person=>[person.id,{items:[],subtotal:0,tax:0,service:0,tip:0,total:0}]));
  const unclaimed:string[]=[];
  for (const item of items) {
    const selected=item.splitEvenly?people:people.filter(person=>person.selections.includes(item.id));
    if(!selected.length){unclaimed.push(item.id);continue;}
    selected.forEach((person,index)=>{
      const entry=breakdowns[person.id];
      const amount=minorShare(item.afterTax,selected.length,index);
      entry.total+=amount;
      if(item.splitEvenly){
        entry[chargeKind(item)]+=amount;
      }else{
        const base=minorShare(item.beforeTax,selected.length,index);
        entry.items.push({id:item.id,name:item.name,amount:base,shareCount:selected.length});
        entry.subtotal+=base;
        entry.tax+=amount-base;
      }
    });
  }
  const totals:Record<string,number>=Object.fromEntries(people.map(person=>[person.id,breakdowns[person.id].total]));
  return {totals,breakdowns,unclaimed};
}

export function calculateSplit(items: ReceiptItem[], people: SharedPerson[], expected: number) {
  const allDone = people.length === expected && people.length > 0 && people.every(person => person.done);
  const {totals,unclaimed}=calculateAllocations(items,people);
  return { allDone, unclaimed, totals: allDone && unclaimed.length === 0 ? totals : null };
}
