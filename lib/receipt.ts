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
export function receiptSummary(items: ReceiptItem[]) {
 const product = items.filter(i=>!i.splitEvenly);
 return {subtotal:product.reduce((a,i)=>a+i.beforeTax,0),
 tax:product.reduce((a,i)=>a+i.afterTax-i.beforeTax,0),
 service:items.filter(i=>i.splitEvenly&&(i.chargeKind==="service"||(!i.chargeKind&&!/tip/i.test(i.name)))).reduce((a,i)=>a+i.afterTax,0),
 tip:items.filter(i=>i.splitEvenly&&(i.chargeKind==="tip"||(!i.chargeKind&&/tip/i.test(i.name)))).reduce((a,i)=>a+i.afterTax,0),
 total:items.reduce((a,i)=>a+i.afterTax,0)};
}
export type SharedPerson = { id: string; name: string; selections: string[]; done: boolean; revision: number };
export type SplitView = {
  id: string; expected: number; revision: number; items: ReceiptItem[];
  people: SharedPerson[]; meId: string | null; isHost: boolean;
  allDone: boolean; unclaimed: string[]; totals: Record<string, number> | null;
};

export function calculateSplit(items: ReceiptItem[], people: SharedPerson[], expected: number) {
  const allDone = people.length === expected && people.length > 0 && people.every(person => person.done);
  const totals: Record<string, number> = Object.fromEntries(people.map(person => [person.id, 0]));
  const unclaimed: string[] = [];
  for (const item of items) {
    const selected = item.splitEvenly ? people : people.filter(person => person.selections.includes(item.id));
    if (!selected.length) { unclaimed.push(item.id); continue; }
    const base = Math.floor(item.afterTax / selected.length);
    const remainder = item.afterTax % selected.length;
    selected.forEach((person, index) => { totals[person.id] += base + (index < remainder ? 1 : 0); });
  }
  return { allDone, unclaimed, totals: allDone && unclaimed.length === 0 ? totals : null };
}
