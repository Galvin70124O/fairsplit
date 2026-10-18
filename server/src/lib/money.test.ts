import {describe,it,expect} from "vitest";import {calculateSplit,optimizeSettlements} from "./money.js";
describe("money-safe splits",()=>{it("splits equal amounts and distributes remainder",()=>expect(calculateSplit(1001,"EQUAL",[1,1,1])).toEqual([334,334,333]));it("accepts percentages",()=>expect(calculateSplit(120000,"PERCENTAGE",[40,30,20,10])).toEqual([48000,36000,24000,12000]));it("accepts decimal percentages that total 100",()=>expect(calculateSplit(30000,"PERCENTAGE",[33.33,33.33,33.34]).reduce((a,b)=>a+b,0)).toBe(30000));it("rejects percentages that do not total 100",()=>expect(()=>calculateSplit(1000,"PERCENTAGE",[50,49.99])).toThrow());it("uses shares",()=>expect(calculateSplit(1000,"SHARES",[4,3,2,1])).toEqual([400,300,200,100]));it("rejects invalid exact values",()=>expect(()=>calculateSplit(100,"EXACT",[40,50])).toThrow());it("rejects negative exact values even when they total the amount",()=>expect(()=>calculateSplit(1000,"EXACT",[-500,1500])).toThrow());it("optimizes a net ledger",()=>{const r=optimizeSettlements({a:-300,b:200,c:100});expect(r).toEqual([{from:"a",to:"b",amountCents:200},{from:"a",to:"c",amountCents:100}])})});

import { groupBalances } from "./money.js";
describe("group balances with settlements", () => {
  // a paid 900 split equally between a, b, c: b and c each owe a 300.
  const expenses = [{ payerId: "a", amountCents: 900, participants: ["a", "b", "c"].map(userId => ({ userId, shareCents: 300 })) }];
  const sum = (net: Record<string, number>) => Object.values(net).reduce((x, y) => x + y, 0);
  const pay = (payerId: string, receiverId: string, amountCents: number, status = "CONFIRMED") => ({ payerId, receiverId, amountCents, status });

  it("sums to zero with and without settlements", () => {
    expect(sum(groupBalances(expenses))).toBe(0);
    expect(sum(groupBalances(expenses, [pay("b", "a", 300), pay("c", "a", 120), pay("c", "a", 50, "PENDING")]))).toBe(0);
  });
  it("a confirmed full payment removes that transfer", () => {
    const net = groupBalances(expenses, [pay("b", "a", 300)]);
    expect(net).toEqual({ a: 300, b: 0, c: -300 });
    expect(optimizeSettlements(net)).toEqual([{ from: "c", to: "a", amountCents: 300 }]);
  });
  it("a partial payment shrinks the transfer", () => {
    expect(optimizeSettlements(groupBalances(expenses, [pay("c", "a", 120)]))).toEqual([
      { from: "b", to: "a", amountCents: 300 }, { from: "c", to: "a", amountCents: 180 },
    ]);
  });
  it("pending and rejected payments are not applied", () => {
    expect(groupBalances(expenses, [pay("b", "a", 300, "PENDING"), pay("c", "a", 300, "REJECTED")])).toEqual(groupBalances(expenses));
  });
});

describe("optimizeSettlements is deterministic", () => {
  it("gives the same transfers whatever order the balances arrive in", () => {
    const net = { r: 69174, g: 152056, a: -140861, p: -105810, s: 25441 };
    const expected = optimizeSettlements(net);
    const keys = Object.keys(net);
    for (let i = 0; i < 20; i++) {
      const shuffled = Object.fromEntries([...keys].sort(() => Math.random() - 0.5).map(k => [k, (net as any)[k]]));
      expect(optimizeSettlements(shuffled)).toEqual(expected);
    }
    expect(expected.reduce((x, t) => x + t.amountCents, 0)).toBe(140861 + 105810);
    expect(expected.length).toBeLessThanOrEqual(keys.length - 1);
  });
});
