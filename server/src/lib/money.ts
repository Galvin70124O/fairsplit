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
 * Settles n people in at most n-1 payments, but on its own it can miss smaller groups that cancel out.
 */
function largestFirst(net: Record<string,number>): Transfer[] {
  const byAmount = (x:{id:string;amount:number}, y:{id:string;amount:number}) => y.amount - x.amount || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0);
  const debtors = Object.entries(net).filter(([,v])=>v<0).map(([id,v])=>({id,amount:-v})).sort(byAmount);
  const creditors = Object.entries(net).filter(([,v])=>v>0).map(([id,v])=>({id,amount:v})).sort(byAmount);
  const transfers: Transfer[]=[]; let d=0,c=0;
  while(d<debtors.length && c<creditors.length){ const amount=Math.min(debtors[d].amount,creditors[c].amount); if(amount) transfers.push({from:debtors[d].id,to:creditors[c].id,amountCents:amount}); debtors[d].amount-=amount; creditors[c].amount-=amount; if(!debtors[d].amount)d++; if(!creditors[c].amount)c++; }
  return transfers;
}
/**
 * Most people with a non-zero balance that get the exact answer. Time doubles per person: 15 took ~2 ms and
 * 20 ~60 ms on a laptop. It blocks the server on every Settle up load, and the free host is far slower.
 */
export const MAX_EXACT_PEOPLE = 15;
/**
 * Splits balances that total zero into as many zero-sum groups as possible; returns indexes into `amounts`.
 * Each bit of `mask` is one person. best[mask] = the most zero-sum groups found by adding those people one at a
 * time and counting each moment the running total is back at zero.
 */
function zeroSumGroups(amounts: number[]): number[][] {
  const size = 1 << amounts.length;
  const sum = new Float64Array(size); // paise totals can pass the 32-bit range; whole numbers stay exact here
  const best = new Uint8Array(size);
  for (let mask = 1; mask < size; mask++) {
    const top = 31 - Math.clz32(mask);
    sum[mask] = sum[mask ^ (1 << top)] + amounts[top];
    for (let i = 0; i <= top; i++) if (mask & (1 << i)) best[mask] = Math.max(best[mask], best[mask ^ (1 << i)]);
    if (sum[mask] === 0) best[mask]++;
  }
  // Walk back from everyone, removing people along a best path. A zero total marks the start of the next group.
  const groups: number[][] = [];
  for (let mask = size - 1; mask;) {
    const closed = sum[mask] === 0 ? 1 : 0;
    if (closed) groups.push([]);
    const i = amounts.findIndex((_, k) => mask & (1 << k) && best[mask ^ (1 << k)] === best[mask] - closed);
    groups[groups.length - 1].push(i);
    mask ^= 1 << i;
  }
  return groups;
}
/**
 * Who should pay whom. `exact` is true when no smaller number of payments can settle the group.
 * k people linked by payments need at least k-1 of them and must total zero among themselves, so the minimum is
 * (people who owe or are owed) - (the most zero-sum groups they split into). largestFirst then settles each group
 * in k-1. Sorting by id makes the result the same whatever order the balances arrive in.
 */
export function settlementPlan(net: Record<string,number>): { transfers: Transfer[]; exact: boolean } {
  const open = Object.entries(net).filter(([,v]) => v !== 0).sort(([a],[b]) => (a < b ? -1 : 1));
  const amounts = open.map(([,v]) => v);
  if (open.length > MAX_EXACT_PEOPLE || amounts.reduce((a,b) => a+b, 0) !== 0) return { transfers: largestFirst(net), exact: false };
  return { transfers: zeroSumGroups(amounts).flatMap(g => largestFirst(Object.fromEntries(g.map(i => open[i])))), exact: true };
}
export const optimizeSettlements = (net: Record<string,number>): Transfer[] => settlementPlan(net).transfers;
