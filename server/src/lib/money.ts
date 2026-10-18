/** Money is always whole minor currency units (paise/cents). */
export const toCents = (value: number | string) => Math.round(Number(value) * 100);
export const fromCents = (cents: number) => cents / 100;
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
export type Transfer = { from: string; to: string; amountCents: number };
export function optimizeSettlements(net: Record<string,number>): Transfer[] {
  const debtors = Object.entries(net).filter(([,v])=>v<0).map(([id,v])=>({id,amount:-v}));
  const creditors = Object.entries(net).filter(([,v])=>v>0).map(([id,v])=>({id,amount:v}));
  const transfers: Transfer[]=[]; let d=0,c=0;
  while(d<debtors.length && c<creditors.length){ const amount=Math.min(debtors[d].amount,creditors[c].amount); if(amount) transfers.push({from:debtors[d].id,to:creditors[c].id,amountCents:amount}); debtors[d].amount-=amount; creditors[c].amount-=amount; if(!debtors[d].amount)d++; if(!creditors[c].amount)c++; }
  return transfers;
}
