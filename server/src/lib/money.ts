/** Money is always whole minor currency units (paise/cents). */
export const toCents = (value: number | string) => Math.round(Number(value) * 100);
export const fromCents = (cents: number) => cents / 100;
export const formatRupees = (paise: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(paise / 100);
export function splitCents(total: number, weights: number[]): number[] {
  if (!Number.isInteger(total) || total < 0 || !weights.length || weights.some(w => !Number.isFinite(w) || w < 0)) throw new Error("Invalid split");
  const sum = weights.reduce((a,b) => a+b, 0); if (sum <= 0) throw new Error("Split values must total above zero");
  const raw = weights.map(w => total * w / sum), base = raw.map(Math.floor);
  let remaining = total - base.reduce((a,b)=>a+b,0);
  raw.map((v,i)=>({i, f:v-base[i]})).sort((a,b)=>b.f-a.f || a.i-b.i).forEach(x=> { if (remaining-- > 0) base[x.i]++; });
  return base;
}
export function calculateSplit(total: number, method: string, values: number[]): number[] {
  if (!values.length) throw new Error("Choose at least one participant");
  if (method === "EQUAL") return splitCents(total, values.map(()=>1));
  if (method === "SHARES") return splitCents(total, values);
  if (method === "PERCENTAGE") { if (values.reduce((a,b)=>a+Math.round(b*100),0) !== 10000) throw new Error("Percentages must total 100"); return splitCents(total, values); }
  if (method === "EXACT" || method === "CUSTOM") { if (values.some(v => !Number.isInteger(v) || v < 0)) throw new Error("Exact amounts must be whole, non-negative paise"); if (values.reduce((a,b)=>a+b,0) !== total) throw new Error("Exact amounts must equal the expense amount"); return values; }
  throw new Error("Unknown split method");
}
export type LedgerExpense = { payerId: string; amountCents: number; participants: { userId: string; shareCents: number }[] };
export type LedgerSettlement = { payerId: string; receiverId: string; amountCents: number; status: string };
/**
 * Net balance per user in paise (positive = gets money back). Each expense credits its payer and
 * debits each participant's share; each CONFIRMED settlement credits the person who paid it and
 * debits the person who received it. PENDING/REJECTED settlements are ignored. Always sums to zero.
 */
export function groupBalances(expenses: LedgerExpense[], settlements: LedgerSettlement[] = []): Record<string, number> {
  const net: Record<string, number> = {};
  const add = (id: string, v: number) => { net[id] = (net[id] || 0) + v; };
  for (const e of expenses) { add(e.payerId, e.amountCents); for (const p of e.participants) add(p.userId, -p.shareCents); }
  for (const s of settlements) if (s.status === "CONFIRMED") { add(s.payerId, s.amountCents); add(s.receiverId, -s.amountCents); }
  return net;
}
export type Transfer = { from: string; to: string; amountCents: number };
/**
 * Greedy settlement: the largest debt pays the largest credit first. Sorting (amount desc, then id)
 * makes the result independent of key order, so every member always sees the same suggestions.
 */
export function optimizeSettlements(net: Record<string,number>): Transfer[] {
  const byAmount = (x:{id:string;amount:number}, y:{id:string;amount:number}) => y.amount - x.amount || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0);
  const debtors = Object.entries(net).filter(([,v])=>v<0).map(([id,v])=>({id,amount:-v})).sort(byAmount);
  const creditors = Object.entries(net).filter(([,v])=>v>0).map(([id,v])=>({id,amount:v})).sort(byAmount);
  const transfers: Transfer[]=[]; let d=0,c=0;
  while(d<debtors.length && c<creditors.length){ const amount=Math.min(debtors[d].amount,creditors[c].amount); if(amount) transfers.push({from:debtors[d].id,to:creditors[c].id,amountCents:amount}); debtors[d].amount-=amount; creditors[c].amount-=amount; if(!debtors[d].amount)d++; if(!creditors[c].amount)c++; }
  return transfers;
}
