/**
 * API integration tests: real Express app + real Postgres (TEST_DATABASE_URL only, see guard.ts).
 * Every run creates fresh, uniquely named users and groups, so it can run repeatedly on the same database.
 */
import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { apiTestsEnabled } from "./guard.js";

describe.skipIf(!apiTestsEnabled)("FairSplit API", () => {
  let app: any, prisma: any, materialiseDue: any;
  const run = Date.now().toString(36);
  const cat: Record<string, string> = {};
  // Real users are signed in by the session cookie; demo users by a Bearer token (their own tab).
  type U = { id: string; name: string; cookie?: string; token?: string };
  const users: Record<string, U> = {};
  const ORIGIN = "http://localhost:5173";
  /** What the web client sends on every request: the CSRF header and its origin. */
  const web = (r: request.Test) => r.set("X-Requested-With", "fairsplit").set("Origin", ORIGIN);
  /** "fs_session=<jwt>" from a response's Set-Cookie header. */
  const cookieOf = (r: request.Response) => ([] as string[]).concat(r.headers["set-cookie"] ?? []).find(c => c.startsWith("fs_session="))?.split(";")[0];
  const anon = { post: (p: string, b?: object) => web(request(app).post(p)).send(b ?? {}) };
  const as = (u: U) => {
    const auth = (r: request.Test) => web(u.token ? r.set("Authorization", `Bearer ${u.token}`) : r.set("Cookie", u.cookie ?? ""));
    return {
      get: (p: string) => auth(request(app).get(p)),
      post: (p: string, b?: object) => auth(request(app).post(p)).send(b ?? {}),
      put: (p: string, b: object) => auth(request(app).put(p)).send(b),
      patch: (p: string, b: object) => auth(request(app).patch(p)).send(b),
      del: (p: string, b?: object) => auth(request(app).delete(p)).send(b ?? {}),
    };
  };
  const today = () => new Date().toISOString().slice(0, 10);
  async function register(name: string) {
    const r = await anon.post("/api/auth/register", { name, email: `${name.toLowerCase()}.${run}@test.local`, password: "password123" });
    expect(r.status).toBe(201);
    return (users[name] = { id: r.body.user.id, cookie: cookieOf(r), name });
  }
  async function groupWith(owner: U, members: U[], name = `Group ${run} ${Math.random().toString(36).slice(2, 6)}`) {
    const g = (await as(owner).post("/api/groups", { name })).body;
    for (const m of members) expect((await as(m).post("/api/groups/join", { inviteCode: g.inviteCode })).status).toBe(200);
    return g;
  }
  const equalExpense = (groupId: string, payer: U, people: U[], amount: string, extra: object = {}) => ({
    description: `Bill ${Math.random().toString(36).slice(2, 7)}`, amount, date: today(), categoryId: cat.Food, groupId, payerId: payer.id,
    splitMethod: "EQUAL", participants: people.map(p => ({ userId: p.id, value: 1 })), ...extra,
  });
  const balances = async (u: U, groupId: string) => (await as(u).get(`/api/groups/${groupId}/settlements`)).body;

  beforeAll(async () => {
    ({ app } = await import("../src/app.js"));
    ({ prisma } = await import("../src/lib/prisma.js"));
    ({ materialiseDue } = await import("../src/lib/recurring.js"));
    for (const name of ["Food", "Transport", "Rent", "Utilities", "Entertainment", "Projects"])
      cat[name] = (await prisma.category.upsert({ where: { name }, update: {}, create: { name } })).id;
    for (const n of ["Owner", "Member", "Other", "Outsider"]) await register(n);
  });

  describe("auth", () => {
    it("logs in with the right password only", async () => {
      expect((await anon.post("/api/auth/login", { email: `owner.${run}@test.local`, password: "password123" })).status).toBe(200);
      const bad = await anon.post("/api/auth/login", { email: `owner.${run}@test.local`, password: "wrong-password" });
      expect(bad.status).toBe(401);
      expect(bad.body.error).toBe("Invalid email or password");
    });
    it("rejects duplicate emails and protects /me", async () => {
      expect((await anon.post("/api/auth/register", { name: "Owner", email: `owner.${run}@test.local`, password: "password123" })).status).toBe(409);
      expect((await request(app).get("/api/auth/me")).status).toBe(401);
      expect((await request(app).get("/api/auth/me").set("Authorization", "Bearer not-a-token")).status).toBe(401);
    });
    it("validates the UPI ID and requires the current password to change it", async () => {
      expect((await as(users.Owner).patch("/api/auth/me", { name: "Owner", upiId: "not-a-upi" })).status).toBe(400);
      const ok = await as(users.Owner).patch("/api/auth/me", { name: "Owner", upiId: "Owner.Test@okhdfc" });
      expect(ok.status).toBe(200);
      expect(ok.body.upiId).toBe("owner.test@okhdfc");
      expect((await as(users.Other).post("/api/auth/password", { currentPassword: "nope-nope", newPassword: "password456" })).status).toBe(400);
      expect((await as(users.Other).post("/api/auth/password", { currentPassword: "password123", newPassword: "password456" })).status).toBe(204);
      expect((await anon.post("/api/auth/login", { email: `other.${run}@test.local`, password: "password456" })).status).toBe(200);
    });
  });

  describe("cookie session and CSRF", () => {
    it("login sets an httpOnly, SameSite=Lax session cookie and returns no token", async () => {
      const r = await anon.post("/api/auth/login", { email: `member.${run}@test.local`, password: "password123" });
      expect(r.status).toBe(200);
      expect(r.body.token).toBeUndefined();
      const set = ([] as string[]).concat(r.headers["set-cookie"] ?? []).find(c => c.startsWith("fs_session="))!;
      expect(set).toMatch(/HttpOnly/);
      expect(set).toMatch(/SameSite=Lax/);
      expect(set).toMatch(/Path=\//);
      expect(set).toMatch(/Max-Age=2592000/);
      // The readable hint cookie holds only "1" and is not httpOnly; it carries no secret.
      const hint = ([] as string[]).concat(r.headers["set-cookie"] ?? []).find(c => c.startsWith("fs_signed_in="))!;
      expect(hint).toMatch(/^fs_signed_in=1;/);
      expect(hint).not.toMatch(/HttpOnly/);
      expect((await request(app).get("/api/auth/me").set("Cookie", "fs_signed_in=1")).status).toBe(401);
    });
    it("the hint cookie lives as long as the session, comes back on /me and on page loads, and goes on logout", async () => {
      const login = await anon.post("/api/auth/login", { email: `member.${run}@test.local`, password: "password123" });
      const set = ([] as string[]).concat(login.headers["set-cookie"] ?? []);
      const age = (name: string) => set.find(c => c.startsWith(`${name}=`))?.match(/Max-Age=(\d+)/)?.[1];
      expect(age("fs_session")).toBe("2592000");
      expect(age("fs_signed_in")).toBe(age("fs_session"));
      const session = cookieOf(login)!;
      const exp = JSON.parse(Buffer.from(session.split(".")[1], "base64url").toString()).exp * 1000;
      const hintFrom = (r: request.Response) => ([] as string[]).concat(r.headers["set-cookie"] ?? []).find(c => c.startsWith("fs_signed_in="));
      const expiresOf = (c?: string) => new Date(c?.match(/Expires=([^;]+)/)?.[1] ?? 0).getTime();
      // A successful /me (cookie session) sets the hint again, expiring with the session token.
      const me = await request(app).get("/api/auth/me").set("Cookie", session);
      expect(me.status).toBe(200);
      expect(hintFrom(me)).toMatch(/^fs_signed_in=1;/);
      expect(Math.abs(expiresOf(hintFrom(me)) - exp)).toBeLessThan(1000);
      // A page load with a valid session but no hint gets the hint back...
      const page = await request(app).get("/groups").set("Accept", "text/html").set("Cookie", session);
      expect(hintFrom(page)).toMatch(/^fs_signed_in=1;/);
      expect(Math.abs(expiresOf(hintFrom(page)) - exp)).toBeLessThan(1000);
      // ...one with the hint already set is left alone...
      expect(hintFrom(await request(app).get("/").set("Accept", "text/html").set("Cookie", `${session}; fs_signed_in=1`))).toBeUndefined();
      // ...and a leftover hint (or a bad session cookie) without a valid session is cleared.
      expect(hintFrom(await request(app).get("/").set("Accept", "text/html").set("Cookie", "fs_signed_in=1"))).toMatch(/^fs_signed_in=;.*Expires=Thu, 01 Jan 1970/);
      expect(hintFrom(await request(app).get("/").set("Accept", "text/html").set("Cookie", "fs_session=forged; fs_signed_in=1"))).toMatch(/^fs_signed_in=;/);
      // Assets and API calls don't touch it.
      expect(hintFrom(await request(app).get("/assets/x.js").set("Accept", "*/*").set("Cookie", session))).toBeUndefined();
    });
    it("/me works with the cookie and is 401 without it", async () => {
      expect((await as(users.Member).get("/api/auth/me")).body.id).toBe(users.Member.id);
      expect((await request(app).get("/api/auth/me")).status).toBe(401);
    });
    it("blocks writes without the X-Requested-With header or from another origin", async () => {
      const g = { name: `CSRF ${run}` };
      const noHeader = await request(app).post("/api/groups").set("Cookie", users.Member.cookie!).set("Origin", ORIGIN).send(g);
      expect(noHeader.status).toBe(403);
      const evil = await request(app).post("/api/groups").set("Cookie", users.Member.cookie!).set("X-Requested-With", "fairsplit").set("Origin", "https://evil.example").send(g);
      expect(evil.status).toBe(403);
      const noOrigin = await request(app).post("/api/groups").set("Cookie", users.Member.cookie!).set("X-Requested-With", "fairsplit").send(g);
      expect(noOrigin.status).toBe(403);
      expect((await request(app).post("/api/auth/login").send({ email: `member.${run}@test.local`, password: "password123" })).status).toBe(403);
      // A same-origin Referer is accepted when Origin is missing.
      const viaReferer = await request(app).post("/api/groups").set("Cookie", users.Member.cookie!).set("X-Requested-With", "fairsplit").set("Referer", `${ORIGIN}/groups`).send(g);
      expect(viaReferer.status).toBe(201);
    });
    it("refuses a real user's JWT sent as a Bearer token", async () => {
      const jwt = users.Member.cookie!.slice("fs_session=".length);
      expect((await request(app).get("/api/auth/me").set("Authorization", `Bearer ${jwt}`)).status).toBe(401);
    });
    it("logout clears the cookie", async () => {
      const r = await anon.post("/api/auth/logout");
      expect(r.status).toBe(204);
      const set = ([] as string[]).concat(r.headers["set-cookie"] ?? []).find(c => c.startsWith("fs_session="))!;
      expect(set).toMatch(/^fs_session=;/);
      expect(set).toMatch(/Expires=Thu, 01 Jan 1970/);
      expect(([] as string[]).concat(r.headers["set-cookie"] ?? []).some(c => /^fs_signed_in=;.*Expires=Thu, 01 Jan 1970/.test(c))).toBe(true);
    });
  });

  describe("expenses: create, edit and delete permissions", () => {
    let g: any, expenseId: string;
    beforeAll(async () => {
      g = await groupWith(users.Owner, [users.Member, users.Other]);
      const r = await as(users.Member).post("/api/expenses", equalExpense(g.id, users.Member, [users.Owner, users.Member, users.Other], "300"));
      expect(r.status).toBe(201);
      expenseId = r.body.id;
    });
    it("splits exactly and keeps the group balanced", async () => {
      const s = await balances(users.Owner, g.id);
      expect(Object.values(s.balances).reduce((a: number, b: any) => a + b, 0)).toBe(0);
      expect(s.balances[users.Member.id]).toBe(20000);
      expect(s.exact).toBe(true); // small group: the suggested payments are the true minimum
    });
    it("rejects an invalid split without crashing the API", async () => {
      const r = await as(users.Member).post("/api/expenses", { ...equalExpense(g.id, users.Member, [users.Owner, users.Member], "100"), splitMethod: "EXACT", participants: [{ userId: users.Owner.id, value: 40 }, { userId: users.Member.id, value: 50 }] });
      expect(r.status).toBe(400);
      expect(r.body.error).toMatch(/Exact amounts/);
      expect((await request(app).get("/health")).status).toBe(200);
    });
    it("lets only the payer or the group owner edit", async () => {
      const body = equalExpense(g.id, users.Member, [users.Owner, users.Member, users.Other], "330");
      expect((await as(users.Other).put(`/api/expenses/${expenseId}`, body)).status).toBe(403);
      expect((await as(users.Outsider).put(`/api/expenses/${expenseId}`, body)).status).toBe(403);
      expect((await as(users.Member).put(`/api/expenses/${expenseId}`, body)).status).toBe(200);
      expect((await as(users.Owner).put(`/api/expenses/${expenseId}`, body)).status).toBe(200);
    });
    it("lets only the payer or the group owner delete", async () => {
      expect((await as(users.Other).del(`/api/expenses/${expenseId}`)).status).toBe(403);
      expect((await as(users.Owner).del(`/api/expenses/${expenseId}`)).status).toBe(204);
      expect((await as(users.Member).get(`/api/expenses/${expenseId}`)).status).toBe(404);
    });
    it("keeps personal expenses private", async () => {
      const r = await as(users.Outsider).post("/api/expenses", { ...equalExpense("", users.Outsider, [users.Outsider], "50"), groupId: null });
      expect(r.status).toBe(201);
      expect((await as(users.Member).get(`/api/expenses/${r.body.id}`)).status).toBe(404);
      expect((await as(users.Member).del(`/api/expenses/${r.body.id}`)).status).toBe(403);
    });
  });

  describe("overview totals after a save", () => {
    it("Spent this month, the forecast and recent activity all include a new or edited expense", async () => {
      const u = await register("Totals");
      const before = (await as(u).get("/api/dashboard")).body.myShareCents;
      const trendBefore = (await as(u).get("/api/dashboard/trend")).body.current.spentCents;
      const r = await as(u).post("/api/expenses", { ...equalExpense("", u, [u], "1"), groupId: null });
      expect(r.status).toBe(201);
      const d = await as(u).get("/api/dashboard");
      expect(d.headers["cache-control"]).toBe("no-store");
      expect(d.body.myShareCents).toBe(before + 100);
      expect(d.body.recent.map((e: any) => e.id)).toContain(r.body.id);
      expect((await as(u).get("/api/dashboard/trend")).body.current.spentCents).toBe(trendBefore + 100);
      // Edits change the totals too.
      expect((await as(u).put(`/api/expenses/${r.body.id}`, { ...equalExpense("", u, [u], "2.50"), groupId: null })).status).toBe(200);
      expect((await as(u).get("/api/dashboard")).body.myShareCents).toBe(before + 250);
      expect((await as(u).get("/api/dashboard/trend")).body.current.spentCents).toBe(trendBefore + 250);
    });
  });

  describe("settlements: confirm and reject rules", () => {
    let g: any;
    beforeAll(async () => {
      g = await groupWith(users.Owner, [users.Member]);
      await as(users.Owner).post("/api/expenses", equalExpense(g.id, users.Owner, [users.Owner, users.Member], "200")); // Member owes Owner ₹100
    });
    it("only the receiver can confirm, and only once", async () => {
      const p = (await as(users.Member).post(`/api/groups/${g.id}/settlements`, { receiverId: users.Owner.id, amount: "40", method: "UPI" })).body;
      expect((await balances(users.Owner, g.id)).transfers[0].amountCents).toBe(10000); // pending isn't applied
      expect((await as(users.Member).post(`/api/settlements/${p.id}/confirm`)).status).toBe(403);
      expect((await as(users.Owner).post(`/api/settlements/${p.id}/confirm`)).status).toBe(200);
      expect((await as(users.Owner).post(`/api/settlements/${p.id}/confirm`)).status).toBe(409);
      expect((await balances(users.Owner, g.id)).transfers[0].amountCents).toBe(6000); // partial payment shrinks it
      expect((await as(users.Member).del(`/api/settlements/${p.id}`)).status).toBe(409); // confirmed can't be cancelled
    });
    it("a rejected payment doesn't change balances; the payer can cancel a pending one", async () => {
      const r = (await as(users.Member).post(`/api/groups/${g.id}/settlements`, { receiverId: users.Owner.id, amount: "10", method: "CASH" })).body;
      expect((await as(users.Owner).post(`/api/settlements/${r.id}/reject`)).status).toBe(200);
      expect((await balances(users.Owner, g.id)).transfers[0].amountCents).toBe(6000);
      const c = (await as(users.Member).post(`/api/groups/${g.id}/settlements`, { receiverId: users.Owner.id, amount: "10", method: "CASH" })).body;
      expect((await as(users.Owner).del(`/api/settlements/${c.id}`)).status).toBe(403);
      expect((await as(users.Member).del(`/api/settlements/${c.id}`)).status).toBe(204);
    });
    it("validates amount, receiver and method", async () => {
      expect((await as(users.Member).post(`/api/groups/${g.id}/settlements`, { receiverId: users.Owner.id, amount: 0, method: "UPI" })).status).toBe(400);
      expect((await as(users.Member).post(`/api/groups/${g.id}/settlements`, { receiverId: users.Member.id, amount: 5, method: "UPI" })).status).toBe(400);
      expect((await as(users.Member).post(`/api/groups/${g.id}/settlements`, { receiverId: users.Outsider.id, amount: 5, method: "UPI" })).status).toBe(400);
      expect((await as(users.Member).post(`/api/groups/${g.id}/settlements`, { receiverId: users.Owner.id, amount: 5, method: "CARD" })).status).toBe(400);
    });
  });

  describe("group shares (split ring and fairness meter)", () => {
    let g: any;
    // A date N UTC months before today, mid-month so it can't straddle a month boundary.
    const monthsAgo = (n: number) => { const d = new Date(); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - n, 15)).toISOString().slice(0, 10); };
    beforeAll(async () => {
      g = await groupWith(users.Owner, [users.Member, users.Other]);
      const all = [users.Owner, users.Member, users.Other];
      for (const [payer, people, amount, extra] of [
        [users.Owner, all, "300", {}],                                     // 100 each
        [users.Member, [users.Owner, users.Member], "90.50", {}],          // 45.25 each
        [users.Other, all, "600", { date: monthsAgo(5) }],                 // outside 3 months, inside 6
      ] as const) expect((await as(payer).post("/api/expenses", equalExpense(g.id, payer, [...people], amount, extra))).status).toBe(201);
    });
    const byUser = (body: any) => Object.fromEntries(body.members.map((m: any) => [m.userId, m]));

    it("is for members only and validates months", async () => {
      expect((await as(users.Outsider).get(`/api/groups/${g.id}/shares`)).status).toBe(403);
      expect((await request(app).get(`/api/groups/${g.id}/shares`)).status).toBe(401);
      for (const m of ["0", "13", "1.5", "abc"]) expect((await as(users.Owner).get(`/api/groups/${g.id}/shares?months=${m}`)).status).toBe(400);
    });

    it("totals paid and share per member over every expense in the window", async () => {
      const r = await as(users.Member).get(`/api/groups/${g.id}/shares`);
      expect(r.status).toBe(200);
      expect(r.body.months).toBe(3);
      expect(r.body.expenseCount).toBe(2);
      expect(r.body.totalCents).toBe(39050);
      const u = byUser(r.body);
      expect([u[users.Owner.id].paidCents, u[users.Member.id].paidCents, u[users.Other.id].paidCents]).toEqual([30000, 9050, 0]);
      expect([u[users.Owner.id].shareCents, u[users.Member.id].shareCents, u[users.Other.id].shareCents]).toEqual([14525, 14525, 10000]);
      const sum = (k: string) => r.body.members.reduce((a: number, m: any) => a + m[k], 0);
      expect(sum("paidCents")).toBe(r.body.totalCents);
      expect(sum("shareCents")).toBe(r.body.totalCents);
      expect(r.body.formerMembers).toEqual({ paidCents: 0, shareCents: 0 });
    });

    it("totals people who have left as formerMembers", async () => {
      const h = await groupWith(users.Owner, [users.Member, users.Other]);
      const post = async (payer: U, people: U[], amount: string) =>
        expect((await as(payer).post("/api/expenses", equalExpense(h.id, payer, people, amount))).status).toBe(201);
      await post(users.Other, [users.Owner, users.Other], "100");    // Other paid 100, share 50; Owner owes Other 50
      await post(users.Owner, [users.Owner, users.Member], "60");    // 30 each
      // Other can only leave once settled: Owner pays the 50 and Other confirms.
      const pay = (await as(users.Owner).post(`/api/groups/${h.id}/settlements`, { receiverId: users.Other.id, amount: "50", method: "CASH" })).body;
      expect((await as(users.Other).post(`/api/settlements/${pay.id}/confirm`)).status).toBe(200);
      expect((await as(users.Other).post(`/api/groups/${h.id}/leave`)).status).toBe(204);

      const r = await as(users.Owner).get(`/api/groups/${h.id}/shares`);
      expect(r.body.members.map((m: any) => m.userId).sort()).toEqual([users.Owner.id, users.Member.id].sort());
      expect(r.body.formerMembers).toEqual({ paidCents: 10000, shareCents: 5000 });
      const u = byUser(r.body);
      expect(u[users.Owner.id]).toMatchObject({ paidCents: 6000, shareCents: 8000 });
      expect(u[users.Member.id]).toMatchObject({ paidCents: 0, shareCents: 3000 });
      const sum = (k: string) => r.body.members.reduce((a: number, m: any) => a + m[k], 0) + r.body.formerMembers[k];
      expect(sum("paidCents")).toBe(r.body.totalCents);
      expect(sum("shareCents")).toBe(r.body.totalCents);
    });

    it("widens the window with months", async () => {
      const r = await as(users.Owner).get(`/api/groups/${g.id}/shares?months=6`);
      expect(r.body.expenseCount).toBe(3);
      expect(r.body.totalCents).toBe(99050);
      expect(byUser(r.body)[users.Other.id]).toMatchObject({ paidCents: 60000, shareCents: 30000 });
      expect(r.body.members.reduce((a: number, m: any) => a + m.shareCents, 0)).toBe(99050);
    });
  });

  describe("group management", () => {
    it("issues random, unambiguous invite codes and can regenerate them", async () => {
      const g = await groupWith(users.Owner, []);
      expect(g.inviteCode).toMatch(/^[A-HJ-KM-NP-Z2-9]{4}-[A-HJ-KM-NP-Z2-9]{6}$/);
      expect((await as(users.Member).post(`/api/groups/${g.id}/invite-code`)).status).toBe(404); // not a member
      const r = await as(users.Owner).post(`/api/groups/${g.id}/invite-code`);
      expect(r.status).toBe(200);
      expect(r.body.inviteCode).not.toBe(g.inviteCode);
      expect((await as(users.Member).post("/api/groups/join", { inviteCode: g.inviteCode })).status).toBe(404);
      expect((await as(users.Member).post("/api/groups/join", { inviteCode: r.body.inviteCode })).status).toBe(200);
    });
    it("blocks leaving and removal until the balance is zero and nothing is pending", async () => {
      const g = await groupWith(users.Owner, [users.Member]);
      await as(users.Owner).post("/api/expenses", equalExpense(g.id, users.Owner, [users.Owner, users.Member], "150")); // Member owes ₹75
      const leave = await as(users.Member).post(`/api/groups/${g.id}/leave`);
      expect(leave.status).toBe(409);
      expect(leave.body.error).toMatch(/Settle ₹75\.00 first/);
      const remove = await as(users.Owner).del(`/api/groups/${g.id}/members/${users.Member.id}`);
      expect(remove.status).toBe(409);
      expect(remove.body.error).toMatch(/owes ₹75\.00/);
      const p = (await as(users.Member).post(`/api/groups/${g.id}/settlements`, { receiverId: users.Owner.id, amount: "75", method: "UPI" })).body;
      expect((await as(users.Member).post(`/api/groups/${g.id}/leave`)).body.error).toMatch(/pending/);
      await as(users.Owner).post(`/api/settlements/${p.id}/confirm`);
      expect((await as(users.Owner).post(`/api/groups/${g.id}/leave`)).status).toBe(400); // the owner can't leave
      expect((await as(users.Member).post(`/api/groups/${g.id}/leave`)).status).toBe(204);
      expect((await as(users.Member).get(`/api/groups/${g.id}`)).status).toBe(404);
    });
    it("only the owner renames or deletes, and deleting needs the exact name", async () => {
      const name = `Doomed ${run}`;
      const g = await groupWith(users.Owner, [users.Member], name);
      await as(users.Member).post("/api/expenses", equalExpense(g.id, users.Member, [users.Owner, users.Member], "90"));
      expect((await as(users.Member).patch(`/api/groups/${g.id}`, { name: "Hijacked" })).status).toBe(403);
      expect((await as(users.Owner).patch(`/api/groups/${g.id}`, { name: `${name} 2` })).body.name).toBe(`${name} 2`);
      expect((await as(users.Member).del(`/api/groups/${g.id}`, { confirmName: `${name} 2` })).status).toBe(403);
      expect((await as(users.Owner).del(`/api/groups/${g.id}`, { confirmName: name })).status).toBe(400);
      expect((await as(users.Owner).del(`/api/groups/${g.id}`, { confirmName: `${name} 2` })).status).toBe(204);
      // Its expenses are gone, not turned into "personal" ones.
      expect(await prisma.expense.count({ where: { groupId: g.id } })).toBe(0);
      expect((await as(users.Member).get("/api/expenses")).body.some((e: any) => e.groupId === null && e.amountCents === 9000)).toBe(false);
    });
  });

  describe("admin-only demo mode", () => {
    let admin: U;
    const demoMe = (token: string) => request(app).get("/api/auth/me").set("Authorization", `Bearer ${token}`);
    const asToken = (token: string) => as({ token, id: "", name: "demo" });
    beforeAll(async () => {
      // Same admin account on every run (fresh or reused test database).
      const reg = await anon.post("/api/auth/register", { name: "Admin", email: "api-admin@test.local", password: "password123" });
      const signedIn = reg.status === 201 ? reg : await anon.post("/api/auth/login", { email: "api-admin@test.local", password: "password123" });
      admin = { cookie: cookieOf(signedIn), id: signedIn.body.user.id, name: "Admin" };
    });

    it("admin routes are 404 for non-admins and 401 for anonymous users", async () => {
      expect((await as(admin).get("/api/auth/me")).body.isAdmin).toBe(true);
      expect((await as(users.Owner).get("/api/auth/me")).body.isAdmin).toBe(false);
      expect((await as(users.Owner).get("/api/admin/stats")).status).toBe(404);
      expect((await as(users.Owner).get("/api/admin/demos")).status).toBe(404);
      expect((await as(users.Owner).post("/api/admin/demo")).status).toBe(404);
      expect((await as(users.Owner).del("/api/admin/demos/x")).status).toBe(404);
      expect((await request(app).get("/api/admin/stats")).status).toBe(401);
    });

    it("creates a complete workspace with zero-sum balances, and stats exclude it", async () => {
      const before = (await as(admin).get("/api/admin/stats")).body;
      const r = await as(admin).post("/api/admin/demo");
      expect(r.status).toBe(201);
      expect(r.body.counts).toMatchObject({ users: 7, groups: 3, members: 12, expenses: 91, templates: 3, budgets: 4 });
      const me = (await demoMe(r.body.token)).body;
      expect(me).toMatchObject({ name: "Galvin (Demo)", isDemo: true, isAdmin: false, upiId: "galvin.demo@fairsplit" });
      expect(new Date(me.demoExpiresAt).getTime() - Date.now()).toBeGreaterThan(23.9 * 3600e3);
      const groups = (await asToken(r.body.token).get("/api/groups")).body;
      expect(groups.map((g: any) => g.name).sort()).toEqual(["CSE Project Team", "Goa Trip – Sept", "Room 214"]);
      for (const g of groups) {
        const st = (await asToken(r.body.token).get(`/api/groups/${g.id}/settlements`)).body;
        expect(Object.values(st.balances).reduce((x: number, y: any) => x + y, 0)).toBe(0);
        if (g.name.startsWith("Goa")) expect(st.transfers).toEqual([]); // fully settled
      }
      expect((await as(admin).get("/api/admin/stats")).body).toMatchObject({ users: before.users, groups: before.groups, expenses: before.expenses });
      expect((await as(admin).get("/api/admin/demos")).body.some((d: any) => d.userId === me.id)).toBe(true);
    });

    it("keeps two workspaces apart", async () => {
      const a = (await as(admin).post("/api/admin/demo")).body.token, b = (await as(admin).post("/api/admin/demo")).body.token;
      const ga = (await asToken(a).get("/api/groups")).body, gb = (await asToken(b).get("/api/groups")).body;
      expect(ga.some((g: any) => gb.some((x: any) => x.id === g.id))).toBe(false);
      expect((await asToken(b).get(`/api/groups/${ga[0].id}`)).status).toBe(404);
      expect((await asToken(b).post("/api/groups/join", { inviteCode: ga[0].inviteCode })).status).toBe(403);
    });

    it("blocks demo users from real groups, real users from demo groups, and demo password/UPI changes", async () => {
      const real = await groupWith(users.Owner, []);
      const demo = (await as(admin).post("/api/admin/demo")).body.token;
      expect((await asToken(demo).post("/api/groups/join", { inviteCode: real.inviteCode })).status).toBe(403);
      const demoGroup = (await asToken(demo).get("/api/groups")).body[0];
      expect((await as(users.Member).post("/api/groups/join", { inviteCode: demoGroup.inviteCode })).status).toBe(404);
      expect((await asToken(demo).patch("/api/auth/me", { name: "Galvin (Demo)", upiId: "me@okhdfc" })).status).toBe(403);
      expect((await asToken(demo).post("/api/auth/password", { currentPassword: "x", newPassword: "whatever123" })).status).toBe(403);
      expect((await anon.post("/api/auth/register", { name: "Sneaky", email: `x-${run}@demo.fairsplit`, password: "password123" })).status).toBe(400);
    });

    it("a demo user is never an admin, even if their email is listed", async () => {
      const demo = (await as(admin).post("/api/admin/demo")).body.token;
      const email = (await demoMe(demo)).body.email;
      const saved = process.env.ADMIN_EMAILS;
      process.env.ADMIN_EMAILS = `${saved},${email}`;
      try {
        expect((await demoMe(demo)).body.isAdmin).toBe(false);
        expect((await asToken(demo).get("/api/admin/stats")).status).toBe(404);
      } finally { process.env.ADMIN_EMAILS = saved; }
    });

    it("a demo tab's Bearer token wins over the admin's cookie in the same browser", async () => {
      const demo = (await as(admin).post("/api/admin/demo")).body.token;
      const both = await request(app).get("/api/auth/me").set("Cookie", admin.cookie!).set("Authorization", `Bearer ${demo}`);
      expect(both.status).toBe(200);
      expect(both.body.isDemo).toBe(true);
      expect(both.body.id).not.toBe(admin.id);
    });

    it("reset replaces the workspace and returns a working token", async () => {
      const first = (await as(admin).post("/api/admin/demo")).body.token;
      const oldId = (await demoMe(first)).body.id;
      const r = await asToken(first).post("/api/demo/reset");
      expect(r.status).toBe(200);
      expect((await demoMe(first)).status).toBe(401); // the old workspace is gone
      const now = (await demoMe(r.body.token)).body;
      expect(now.isDemo).toBe(true);
      expect(now.id).not.toBe(oldId);
      expect((await as(users.Owner).post("/api/demo/reset")).status).toBe(403); // real users can't reset
    });

    it("cleanup removes only expired demo workspaces, never real data", async () => {
      const { cleanupExpiredDemos } = await import("../src/lib/demoWorkspace.js");
      const keep = (await as(admin).post("/api/admin/demo")).body.token, gone = (await as(admin).post("/api/admin/demo")).body.token;
      const suffix = (await demoMe(gone)).body.email.replace(/^demo/, ""); // "-<key>@demo.fairsplit"
      await prisma.user.updateMany({ where: { email: { endsWith: suffix } }, data: { demoExpiresAt: new Date(Date.now() - 1000) } });
      // A real user with an ancient expiry date must still never be touched (isDemo stays false).
      await prisma.user.update({ where: { id: users.Owner.id }, data: { demoExpiresAt: new Date(0) } });
      const realExpenses = await prisma.expense.count({ where: { payer: { isDemo: false } } });
      const r = await cleanupExpiredDemos(prisma);
      expect(r.users).toBeGreaterThanOrEqual(7);
      expect((await demoMe(gone)).status).toBe(401);
      expect(await prisma.user.count({ where: { email: { endsWith: suffix } } })).toBe(0);
      expect((await demoMe(keep)).status).toBe(200);
      expect((await as(users.Owner).get("/api/auth/me")).status).toBe(200);
      expect(await prisma.expense.count({ where: { payer: { isDemo: false } } })).toBe(realExpenses);
      await prisma.user.update({ where: { id: users.Owner.id }, data: { demoExpiresAt: null } });
    });

    it("the admin can delete a workspace, but not a real user", async () => {
      const t = (await as(admin).post("/api/admin/demo")).body.token;
      const id = (await demoMe(t)).body.id;
      expect((await as(admin).del(`/api/admin/demos/${id}`)).body.removedUsers).toBe(7);
      expect((await demoMe(t)).status).toBe(401);
      expect((await as(admin).del(`/api/admin/demos/${users.Owner.id}`)).status).toBe(404);
    });
  });

  describe("public demo (Try a demo)", () => {
    const start = (ip: string, body: object = {}) => web(request(app).post("/api/demo")).set("X-Forwarded-For", ip).send(body);
    const asDemo = (token: string) => as({ token, id: "", name: "demo" });
    const activeDemos = () => prisma.user.count({ where: { isDemo: true, email: { startsWith: "demo-", endsWith: "@demo.fairsplit" }, demoExpiresAt: { gt: new Date() } } });
    const statuses = (rs: request.Response[]) => rs.map(r => r.status).sort();

    it("needs the app's own CSRF header", async () => {
      expect((await request(app).post("/api/demo").set("X-Forwarded-For", "203.0.113.1")).status).toBe(403);
    });
    it("opens a fresh sample group without sign-up, ignoring anything sent with the request", async () => {
      const real = await groupWith(users.Owner, [users.Member]);
      const r = await start("203.0.113.2", { userId: users.Owner.id, groupId: real.id, role: "OWNER", email: `owner.${run}@test.local`, expiresAt: "2099-01-01" });
      expect(r.status).toBe(201);
      const me = (await asDemo(r.body.token).get("/api/auth/me")).body;
      expect(me).toMatchObject({ isDemo: true, isAdmin: false });
      expect(me.id).not.toBe(users.Owner.id);
      const groups = (await asDemo(r.body.token).get("/api/groups")).body;
      expect(groups.map((g: any) => g.id)).not.toContain(real.id);
      expect(groups.find((g: any) => g.id === r.body.groupId)?.name).toBe("Room 214");
      expect(new Date(r.body.expiresAt).getTime() - Date.now()).toBeLessThan(24.1 * 3600e3);
    });
    it("lets one address start 5 demos an hour, then says to wait", async () => {
      for (let i = 0; i < 5; i++) expect((await start("203.0.113.3")).status).toBe(201);
      const r = await start("203.0.113.3");
      expect(r.status).toBe(429);
      expect(r.body.error).toMatch(/wait/i);
      expect((await start("203.0.113.4")).status).toBe(201); // other addresses aren't affected
    });
    it("counts several requests at once from one address, and builds only one demo", async () => {
      const before = await activeDemos();
      const rs = await Promise.all(Array.from({ length: 8 }, () => start("203.0.113.5")));
      expect(statuses(rs)).toEqual([201, 409, 409, 409, 409, 409, 409, 409]);
      expect(await activeDemos()).toBe(before + 1);
    });
    it("gives a double click one demo", async () => {
      const before = await activeDemos();
      const rs = await Promise.all([start("203.0.113.6"), start("203.0.113.6")]);
      expect(statuses(rs)).toEqual([201, 409]);
      expect(await activeDemos()).toBe(before + 1);
    });
    it("never goes over the active-demo cap, even when many arrive at once", async () => {
      const cap = (await activeDemos()) + 2;
      process.env.DEMO_MAX_ACTIVE = String(cap);
      try {
        const rs = await Promise.all(Array.from({ length: 6 }, (_, i) => start(`198.51.100.${i + 1}`)));
        expect(statuses(rs)).toEqual([201, 201, 503, 503, 503, 503]);
        expect(rs.some(r => /demo is full/i.test(r.body.error))).toBe(true);
        expect(await activeDemos()).toBe(cap);
        // Resetting replaces a demo, so it still works when every slot is taken.
        const token = rs.find(r => r.status === 201)!.body.token;
        expect((await asDemo(token).post("/api/demo/reset").set("X-Forwarded-For", "198.51.100.50")).status).toBe(200);
        expect(await activeDemos()).toBe(cap);
      } finally { process.env.DEMO_MAX_ACTIVE = "10000"; }
    });
    it("can't be multiplied by resetting several times at once", async () => {
      const token = (await start("203.0.113.7")).body.token, before = await activeDemos();
      const rs = await Promise.all(Array.from({ length: 4 }, () => asDemo(token).post("/api/demo/reset").set("X-Forwarded-For", "203.0.113.8")));
      expect(rs.filter(r => r.status === 200)).toHaveLength(1);
      expect(rs.filter(r => ![200, 401, 409].includes(r.status)).map(r => `${r.status} ${JSON.stringify(r.body)}`)).toEqual([]);
      expect(await activeDemos()).toBe(before);
    });
    it("limits resets per address too", async () => {
      let token = (await start("203.0.113.9")).body.token;
      for (let i = 0; i < 5; i++) token = (await asDemo(token).post("/api/demo/reset").set("X-Forwarded-For", "203.0.113.10")).body.token;
      expect((await asDemo(token).post("/api/demo/reset").set("X-Forwarded-For", "203.0.113.10")).status).toBe(429);
    });
    it("stops accepting a token the moment its demo expires, before the cleanup runs", async () => {
      const token = (await start("203.0.113.11")).body.token;
      const { id } = (await asDemo(token).get("/api/auth/me")).body;
      await prisma.user.update({ where: { id }, data: { demoExpiresAt: new Date(Date.now() - 1000) } });
      expect((await asDemo(token).get("/api/groups")).status).toBe(401);
      expect((await asDemo(token).post("/api/demo/reset")).status).toBe(401);
    });
    it("can't upload photos into the database", async () => {
      const r = await start("203.0.113.12");
      const g = (await asDemo(r.body.token).get(`/api/groups/${r.body.groupId}?take=1`)).body;
      const me = (await asDemo(r.body.token).get("/api/auth/me")).body;
      const mine = (await prisma.expense.findFirst({ where: { groupId: g.id } })).id;
      await prisma.expense.update({ where: { id: mine }, data: { payerId: me.id } });
      const up = await web(request(app).put(`/api/expenses/${mine}/receipt`)).set("Authorization", `Bearer ${r.body.token}`).set("Content-Type", "image/jpeg").send(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]));
      expect(up.status).toBe(403);
      expect(await prisma.receipt.count({ where: { expenseId: mine } })).toBe(0);
    });
    it("builds at most 3 at a time, so a burst can't take every database connection", async () => {
      const rs = await Promise.all(Array.from({ length: 6 }, (_, i) => start(`192.0.2.${i + 1}`)));
      expect(statuses(rs)).toEqual([201, 201, 201, 503, 503, 503]);
    });
    it("won't take a demo token as a session cookie", async () => {
      const token = (await start("203.0.113.14")).body.token;
      const asCookie = () => as({ cookie: `fs_session=${token}`, id: "", name: "demo" });
      expect((await asCookie().get("/api/groups")).status).toBe(401);
      expect((await asCookie().post("/api/groups", { name: "Via cookie" })).status).toBe(401);
    });
    it("refuses repeat bills that would break or flood the hourly job", async () => {
      const g = await groupWith(users.Owner, []);
      const bill = (extra: object) => as(users.Owner).post("/api/expenses", equalExpense(g.id, users.Owner, [users.Owner], "10", { repeatMonthly: { dayOfMonth: 5 }, ...extra }));
      expect((await bill({ splitMethod: "SHARES", participants: [{ userId: users.Owner.id, value: 0.001 }] })).status).toBe(400);
      expect((await bill({ date: "1970-01-01" })).status).toBe(400);
      expect(await prisma.recurringExpense.count({ where: { groupId: g.id } })).toBe(0);
    });
    it("one broken template doesn't stop the others", async () => {
      const g = await groupWith(users.Owner, []);
      const template = (description: string, value: number) => prisma.recurringExpense.create({ data: { description, amountCents: 1000, frequency: "MONTHLY", startDate: new Date(), nextRunAt: new Date(Date.now() - 1000), dayOfMonth: 5,
        splitMethod: "SHARES", groupId: g.id, categoryId: cat.Food, payerId: users.Owner.id, participantIds: [users.Owner.id], participantValues: [value] } });
      const bad = await template("Broken", 0);
      await template("Fine", 100);
      await materialiseDue(prisma, { groupId: g.id });
      expect(await prisma.expense.count({ where: { groupId: g.id, description: "Fine" } })).toBe(1);
      await prisma.recurringExpense.delete({ where: { id: bad.id } });
    });
    it("one demo that can't be deleted doesn't stop the cleanup of others", async () => {
      const { cleanupExpiredDemos } = await import("../src/lib/demoWorkspace.js");
      const stuck = (await start("203.0.113.15")).body.token, gone = (await start("203.0.113.16")).body.token;
      const a = (await asDemo(stuck).get("/api/auth/me")).body, b = (await asDemo(gone).get("/api/auth/me")).body;
      // A real member in a demo group makes deleteDemoUsers refuse that workspace.
      const g = await prisma.group.findFirst({ where: { ownerId: a.id } });
      await prisma.groupMember.create({ data: { groupId: g.id, userId: users.Outsider.id } });
      await prisma.user.updateMany({ where: { id: { in: [a.id, b.id] } }, data: { demoExpiresAt: new Date(Date.now() - 1000) } });
      await cleanupExpiredDemos(prisma);
      expect(await prisma.user.findUnique({ where: { id: b.id } })).toBeNull();
      expect(await prisma.user.findUnique({ where: { id: a.id } })).not.toBeNull();
      await prisma.groupMember.delete({ where: { groupId_userId: { groupId: g.id, userId: users.Outsider.id } } });
    });
    it("can't read or change a real user's data", async () => {
      const g = await groupWith(users.Owner, [users.Member]);
      const e = (await as(users.Owner).post("/api/expenses", equalExpense(g.id, users.Owner, [users.Owner, users.Member], "200", { repeatMonthly: { dayOfMonth: 5 } }))).body;
      const pay = (await as(users.Member).post(`/api/groups/${g.id}/settlements`, { receiverId: users.Owner.id, amount: "10", method: "CASH" })).body;
      const rec = (await prisma.recurringExpense.findFirst({ where: { groupId: g.id } })).id;
      const snapshot = async () => JSON.stringify(await Promise.all([
        prisma.group.findUnique({ where: { id: g.id }, include: { members: { orderBy: { userId: "asc" } } } }),
        prisma.expense.findMany({ where: { groupId: g.id }, include: { participants: { orderBy: { userId: "asc" } } }, orderBy: { id: "asc" } }),
        prisma.settlement.findMany({ where: { groupId: g.id }, orderBy: { id: "asc" } }),
        prisma.recurringExpense.findMany({ where: { groupId: g.id } }),
        prisma.notification.count({ where: { userId: { in: [users.Owner.id, users.Member.id] } } }),
      ]));
      const before = await snapshot();

      const r = await start("203.0.113.13");
      const d = asDemo(r.body.token), demoGroup = r.body.groupId as string;
      const me: U = { id: (await d.get("/api/auth/me")).body.id, name: "demo" };
      const attempts: [string, request.Response, number[]][] = [
        ["read group", await d.get(`/api/groups/${g.id}`), [404]],
        ["read settle up", await d.get(`/api/groups/${g.id}/settlements`), [404]],
        ["read shares", await d.get(`/api/groups/${g.id}/shares`), [403]],
        ["read recurring", await d.get(`/api/recurring?groupId=${g.id}`), [404]],
        ["read expense", await d.get(`/api/expenses/${e.id}`), [404]],
        ["read receipt", await d.get(`/api/expenses/${e.id}/receipt`), [404]],
        ["invite preview", await d.get(`/api/groups/invite/${g.inviteCode}`), [403]],
        ["join", await d.post("/api/groups/join", { inviteCode: g.inviteCode }), [403]],
        ["admin stats", await d.get("/api/admin/stats"), [404]],
        ["admin delete", await d.del(`/api/admin/demos/${users.Owner.id}`), [404]],
        ["add expense to real group", await d.post("/api/expenses", equalExpense(g.id, me, [me], "5")), [403]],
        ["private expense on a real user", await d.post("/api/expenses", { ...equalExpense("", users.Owner, [users.Owner], "5"), groupId: null }), [403]],
        ["real participant in demo group", await d.post("/api/expenses", equalExpense(demoGroup, me, [me, users.Owner], "5")), [400]],
        ["pay a real user from demo group", await d.post(`/api/groups/${demoGroup}/settlements`, { receiverId: users.Owner.id, amount: "1", method: "CASH" }), [400]],
        ["hand demo group to a real user", await d.post(`/api/groups/${demoGroup}/owner`, { userId: users.Owner.id, confirmName: "Room 214" }), [400]],
        ["edit expense", await d.put(`/api/expenses/${e.id}`, equalExpense(g.id, me, [me], "1")), [403]],
        ["delete expense", await d.del(`/api/expenses/${e.id}`), [403]],
        ["delete receipt", await d.del(`/api/expenses/${e.id}/receipt`), [403]],
        ["confirm payment", await d.post(`/api/settlements/${pay.id}/confirm`), [403]],
        ["cancel payment", await d.del(`/api/settlements/${pay.id}`), [403]],
        ["pause recurring", await d.patch(`/api/recurring/${rec}`, { active: false }), [403]],
        ["remind", await d.post(`/api/groups/${g.id}/reminders`, { userId: users.Member.id }), [404]],
        ["rename group", await d.patch(`/api/groups/${g.id}`, { name: "Mine now" }), [404]],
        ["remove member", await d.del(`/api/groups/${g.id}/members/${users.Member.id}`), [404]],
        ["delete group", await d.del(`/api/groups/${g.id}`, { confirmName: g.name }), [404]],
      ];
      for (const [what, res, allowed] of attempts) expect(allowed, `${what} answered ${res.status}`).toContain(res.status);
      expect((await d.get(`/api/expenses?groupId=${g.id}`)).body).toEqual([]);
      expect(await snapshot()).toBe(before);
    });
  });

  describe("invite links (/join/<code>)", () => {
    const preview = (u: U, code: string) => as(u).get(`/api/groups/invite/${code}`);
    let demoToken: string;
    beforeAll(async () => {
      const a = await anon.post("/api/auth/login", { email: "api-admin@test.local", password: "password123" });
      const admin = { cookie: cookieOf(a), id: a.body.user.id, name: "Admin" };
      demoToken = (await as(admin).post("/api/admin/demo")).body.token;
    });

    it("shows a valid invite's group before joining, then joins it", async () => {
      const g = await groupWith(users.Owner, [], `Invite ${run}`);
      const r = await preview(users.Member, g.inviteCode);
      expect(r.status).toBe(200);
      expect(r.body).toEqual({ id: g.id, name: `Invite ${run}`, ownerName: "Owner", memberCount: 1, member: false });
      expect((await as(users.Member).get(`/api/groups/${g.id}`)).status).toBe(404); // previewing doesn't join
      const joined = await as(users.Member).post("/api/groups/join", { inviteCode: g.inviteCode });
      expect(joined.status).toBe(200);
      expect(joined.body).toMatchObject({ id: g.id, name: `Invite ${run}` });
      expect(joined.body.owner).toBeUndefined();
      expect((await preview(users.Member, g.inviteCode)).body).toMatchObject({ member: true, memberCount: 2 });
    });
    it("is 404 for unknown and regenerated codes, and 401 signed out", async () => {
      const g = await groupWith(users.Owner, []);
      expect((await preview(users.Member, "NOPE234567")).status).toBe(404);
      await as(users.Owner).post(`/api/groups/${g.id}/invite-code`);
      const old = await preview(users.Member, g.inviteCode);
      expect(old.status).toBe(404);
      expect(old.body.error).toBe("Invite code not found");
      expect((await request(app).get(`/api/groups/invite/${g.inviteCode}`)).status).toBe(401);
    });
    it("joining again as a member changes nothing", async () => {
      const g = await groupWith(users.Owner, [users.Member]);
      expect((await preview(users.Member, g.inviteCode)).body).toMatchObject({ member: true, memberCount: 2 });
      expect((await as(users.Member).post("/api/groups/join", { inviteCode: g.inviteCode })).status).toBe(200);
      expect((await as(users.Owner).post("/api/groups/join", { inviteCode: g.inviteCode })).status).toBe(200);
      const after = (await as(users.Owner).get(`/api/groups/${g.id}`)).body;
      expect(after.members).toHaveLength(2);
      expect(after.members.find((m: any) => m.userId === users.Owner.id).role).toBe("OWNER");
    });
    it("keeps demo workspaces sealed: no previews either way", async () => {
      const real = await groupWith(users.Owner, []);
      const demo = as({ token: demoToken, id: "", name: "demo" });
      const r = await demo.get(`/api/groups/invite/${real.inviteCode}`);
      expect(r.status).toBe(403);
      expect(r.body.error).toBe("Demo workspaces can't join other groups");
      const demoGroup = (await demo.get("/api/groups")).body[0];
      expect((await preview(users.Member, demoGroup.inviteCode)).status).toBe(404);
      // Even another member of the same demo workspace can't use links: demo users never join.
      expect((await demo.get(`/api/groups/invite/${demoGroup.inviteCode}`)).status).toBe(403);
    });
  });

  describe("ownership transfer", () => {
    const transfer = (from: U, groupId: string, to: string, confirmName: string) => as(from).post(`/api/groups/${groupId}/owner`, { userId: to, confirmName });

    it("only the owner can transfer, to a current member, with the exact name", async () => {
      const g = await groupWith(users.Owner, [users.Member], `Own ${run} a`);
      const notMine = await transfer(users.Member, g.id, users.Member.id, g.name);
      expect(notMine.status).toBe(403);
      expect(notMine.body.error).toBe("Only the group owner can do that");
      expect((await transfer(users.Outsider, g.id, users.Outsider.id, g.name)).status).toBe(404); // not even a member
      const outsider = await transfer(users.Owner, g.id, users.Outsider.id, g.name);
      expect(outsider.status).toBe(400);
      expect(outsider.body.error).toBe("The new owner must be a current member of this group");
      expect((await transfer(users.Owner, g.id, "no-such-user", g.name)).status).toBe(400);
      expect((await transfer(users.Owner, g.id, users.Owner.id, g.name)).status).toBe(400);
      expect((await transfer(users.Owner, g.id, users.Member.id, "wrong name")).status).toBe(400);
      expect((await as(users.Owner).get(`/api/groups/${g.id}`)).body.ownerId).toBe(users.Owner.id); // nothing changed
    });

    it("every owner-only action follows the new owner at once; the old owner stays a member", async () => {
      const g = await groupWith(users.Owner, [users.Member, users.Other], `Own ${run} b`);
      const ownersBill = (await as(users.Owner).post("/api/expenses", equalExpense(g.id, users.Owner, [users.Owner, users.Member], "100"))).body;
      const othersBill = (await as(users.Other).post("/api/expenses", equalExpense(g.id, users.Other, [users.Other, users.Member], "60"))).body;
      const r = await transfer(users.Owner, g.id, users.Member.id, ` ${g.name} `);
      expect(r.status).toBe(200);
      expect(r.body).toEqual({ id: g.id, ownerId: users.Member.id });

      const after = (await as(users.Owner).get(`/api/groups/${g.id}`)).body;
      expect(after.ownerId).toBe(users.Member.id);
      expect(Object.fromEntries(after.members.map((m: any) => [m.userId, m.role]))).toEqual({ [users.Owner.id]: "MEMBER", [users.Member.id]: "OWNER", [users.Other.id]: "MEMBER" });
      const note = await prisma.notification.findFirst({ where: { userId: users.Member.id, message: { contains: `made you the owner of ${g.name}` } } });
      expect(note?.message).toBe(`Owner made you the owner of ${g.name}. You can now rename it, manage the invite code and members, and edit anyone's expenses there.`);

      // Rename, invite code: new owner yes, old owner no.
      expect((await as(users.Owner).patch(`/api/groups/${g.id}`, { name: `Own ${run} b2` })).status).toBe(403);
      expect((await as(users.Member).patch(`/api/groups/${g.id}`, { name: `Own ${run} b2` })).status).toBe(200);
      expect((await as(users.Owner).post(`/api/groups/${g.id}/invite-code`)).status).toBe(403);
      expect((await as(users.Member).post(`/api/groups/${g.id}/invite-code`)).status).toBe(200);
      // Editing someone else's expense: the new owner can, the old owner can't (but still can edit their own).
      const edit = (e: any) => ({ ...equalExpense(g.id, users.Other, [users.Other, users.Member], "61"), description: e.description });
      expect((await as(users.Owner).put(`/api/expenses/${othersBill.id}`, edit(othersBill))).status).toBe(403);
      expect((await as(users.Member).put(`/api/expenses/${othersBill.id}`, edit(othersBill))).status).toBe(200);
      expect((await as(users.Owner).put(`/api/expenses/${ownersBill.id}`, { ...equalExpense(g.id, users.Owner, [users.Owner, users.Member], "100"), description: ownersBill.description })).status).toBe(200);
      // Transferring again, removing members and deleting are the new owner's now.
      expect((await transfer(users.Owner, g.id, users.Owner.id, `Own ${run} b2`)).status).toBe(403);
      expect((await as(users.Owner).del(`/api/groups/${g.id}/members/${users.Other.id}`)).status).toBe(403);
      expect((await as(users.Owner).del(`/api/groups/${g.id}`, { confirmName: `Own ${run} b2` })).status).toBe(403);
      // The new owner can't leave; the old owner can, once settled.
      expect((await as(users.Member).post(`/api/groups/${g.id}/leave`)).body.error).toBe("The owner can't leave. Transfer ownership to another member first, or delete the group.");
      expect((await as(users.Owner).post(`/api/groups/${g.id}/leave`)).status).toBe(409); // Member still owes them ₹50
      expect((await as(users.Member).del(`/api/expenses/${ownersBill.id}`)).status).toBe(204);
      expect((await as(users.Owner).post(`/api/groups/${g.id}/leave`)).status).toBe(204);
    });

    it("two racing transfers apply once", async () => {
      const g = await groupWith(users.Owner, [users.Member, users.Other], `Own ${run} c`);
      const rs = await Promise.all([transfer(users.Owner, g.id, users.Member.id, g.name), transfer(users.Owner, g.id, users.Other.id, g.name)]);
      expect(rs.map(r => r.status).sort()).toEqual([200, 409]);
      const after = (await as(users.Owner).get(`/api/groups/${g.id}`)).body;
      expect(after.members.filter((m: any) => m.role === "OWNER").map((m: any) => m.userId)).toEqual([after.ownerId]);
    });

    it("demo workspaces stay sealed: transfers only between members of the same demo group", async () => {
      const a = await anon.post("/api/auth/login", { email: "api-admin@test.local", password: "password123" });
      const admin = { cookie: cookieOf(a), id: a.body.user.id, name: "Admin" };
      const token = (await as(admin).post("/api/admin/demo")).body.token;
      const demo = as({ token, id: "", name: "demo" });
      const g = (await demo.get("/api/groups")).body.find((x: any) => x.name === "Room 214");
      const other = g.members.find((m: any) => m.userId !== g.ownerId).userId;
      expect((await demo.post(`/api/groups/${g.id}/owner`, { userId: users.Member.id, confirmName: g.name })).status).toBe(400); // a real user isn't a member
      expect((await transfer(users.Member, g.id, users.Member.id, g.name)).status).toBe(404); // real users can't see it
      expect((await demo.post(`/api/groups/${g.id}/owner`, { userId: other, confirmName: g.name })).status).toBe(200);
      expect((await demo.patch(`/api/groups/${g.id}`, { name: "Room 214 renamed" })).status).toBe(403);
    });
  });

  describe("settle-up reminders", () => {
    let g: any;
    const remind = (from: U, to: U) => as(from).post(`/api/groups/${g.id}/reminders`, { userId: to.id });
    const inbox = async (u: U) => (await prisma.notification.findMany({ where: { userId: u.id, message: { startsWith: `Reminder from Owner in ${g.name}:` } } }));
    beforeAll(async () => {
      g = await groupWith(users.Owner, [users.Member, users.Other], `Remind ${run}`);
      expect((await as(users.Owner).post("/api/expenses", equalExpense(g.id, users.Owner, [users.Owner, users.Member, users.Other], "900"))).status).toBe(201);
    });

    it("sends one in-app reminder per person per 24 hours", async () => {
      const first = await remind(users.Owner, users.Member);
      expect(first.status).toBe(201);
      expect(first.body.sent).toBe(true);
      expect((await inbox(users.Member)).map(n => n.message)).toEqual([`Reminder from Owner in ${g.name}: you owe them ₹300.00. Settle up on the group page.`]);
      const again = await remind(users.Owner, users.Member);
      expect(again.status).toBe(200);
      expect(again.body).toEqual({ sent: false, sentAt: first.body.sentAt });
      expect(await inbox(users.Member)).toHaveLength(1);
      // The limit is per person: Other can still be reminded.
      expect((await remind(users.Owner, users.Other)).body.sent).toBe(true);
      const st = (await balances(users.Owner, g.id)).reminders;
      expect(Object.keys(st).sort()).toEqual([users.Member.id, users.Other.id].sort());
    });
    it("quick double presses still make only one", async () => {
      const g2 = await groupWith(users.Member, [users.Owner], `Remind race ${run}`);
      expect((await as(users.Member).post("/api/expenses", equalExpense(g2.id, users.Member, [users.Member, users.Owner], "100"))).status).toBe(201);
      const rs = await Promise.all([1, 2, 3].map(() => as(users.Member).post(`/api/groups/${g2.id}/reminders`, { userId: users.Owner.id })));
      expect(rs.filter(r => r.body.sent).length).toBe(1);
      expect(await prisma.notification.count({ where: { userId: users.Owner.id, message: { startsWith: `Reminder from Member in ${g2.name}:` } } })).toBe(1);
    });
    it("allows another reminder once 24 hours have passed", async () => {
      await prisma.notification.updateMany({ where: { userId: users.Member.id, message: { startsWith: `Reminder from Owner in ${g.name}:` } }, data: { createdAt: new Date(Date.now() - 24 * 3600e3 - 1000) } });
      expect((await balances(users.Owner, g.id)).reminders[users.Member.id]).toBeUndefined();
      expect((await remind(users.Owner, users.Member)).body.sent).toBe(true);
      expect(await inbox(users.Member)).toHaveLength(2);
    });
    it("only reminds people who owe you, in groups you're in", async () => {
      expect((await remind(users.Member, users.Owner)).status).toBe(400); // Member owes Owner, not the other way round
      expect((await remind(users.Owner, users.Owner)).status).toBe(400);
      expect((await remind(users.Outsider, users.Member)).status).toBe(404);
      expect((await balances(users.Member, g.id)).reminders).toEqual({});
    });
  });

  describe("receipt photos", () => {
    const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("fake jpeg body")]);
    const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("fake png body")]);
    const upload = (u: U, id: string, body: Buffer, type = "image/jpeg") =>
      web(request(app).put(`/api/expenses/${id}/receipt`)).set("Cookie", u.cookie ?? "").set("Content-Type", type).send(body);
    const view = (u: U, id: string) => as(u).get(`/api/expenses/${id}/receipt`);
    let g: any, bill: any;
    beforeAll(async () => {
      // Owner owns the group; Member pays a bill split with Other. Outsider isn't in the group.
      g = await groupWith(users.Owner, [users.Member, users.Other], `Receipts ${run}`);
      bill = (await as(users.Member).post("/api/expenses", equalExpense(g.id, users.Member, [users.Member, users.Other], "240"))).body;
    });

    it("the payer uploads; the type comes from the bytes, not the name or header", async () => {
      const r = await upload(users.Member, bill.id, PNG, "image/jpeg");
      expect(r.status).toBe(201);
      expect(r.body).toMatchObject({ mimeType: "image/png", size: PNG.length });
      const got = await view(users.Other, bill.id);
      expect(got.status).toBe(200);
      expect(got.headers["content-type"]).toBe("image/png");
      expect(got.headers["cache-control"]).toBe("no-store");
      expect(Buffer.compare(got.body, PNG)).toBe(0);
      // Lists say there is one (size and date only, never the bytes).
      const listed = (await as(users.Other).get(`/api/groups/${g.id}`)).body.expenses.find((e: any) => e.id === bill.id);
      expect(listed.receipt).toEqual({ size: PNG.length, createdAt: expect.any(String) });
      expect((await as(users.Other).get(`/api/expenses/${bill.id}`)).body.receipt.size).toBe(PNG.length);
    });
    it("rejects non-images, empty bodies and anything over 400 KB", async () => {
      const pdf = await upload(users.Member, bill.id, Buffer.from("%PDF-1.7 pretending"), "image/jpeg");
      expect(pdf.status).toBe(415);
      expect(pdf.body.error).toBe("That file isn't a JPEG, PNG or WebP photo");
      expect((await upload(users.Member, bill.id, Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>"), "image/svg+xml")).status).toBe(415);
      expect((await upload(users.Member, bill.id, Buffer.alloc(0))).status).toBe(400);
      const big = await upload(users.Member, bill.id, Buffer.concat([JPEG, Buffer.alloc(400 * 1024)]));
      expect(big.status).toBe(413);
      expect(big.body).toEqual({ error: "Request body is too large" });
      expect((await view(users.Other, bill.id)).headers["content-type"]).toBe("image/png"); // the earlier photo is untouched
    });
    it("only the payer or the group owner can replace or remove it", async () => {
      expect((await upload(users.Other, bill.id, JPEG)).status).toBe(403); // in the split, but not the payer
      expect((await upload(users.Outsider, bill.id, JPEG)).status).toBe(403);
      expect((await as(users.Other).del(`/api/expenses/${bill.id}/receipt`)).status).toBe(403);
      const replaced = await upload(users.Owner, bill.id, JPEG); // group owner, not in the split
      expect(replaced.status).toBe(201);
      expect(replaced.body.mimeType).toBe("image/jpeg");
      expect(await prisma.receipt.count({ where: { expenseId: bill.id } })).toBe(1); // replaced, not added
    });
    it("only people in the split, the payer and the group owner can view it", async () => {
      const bill2 = (await as(users.Member).post("/api/expenses", equalExpense(g.id, users.Member, [users.Other], "50"))).body; // payer not in the split
      expect((await upload(users.Member, bill2.id, JPEG)).status).toBe(201);
      expect((await view(users.Member, bill2.id)).status).toBe(200); // payer
      expect((await view(users.Other, bill2.id)).status).toBe(200); // in the split
      expect((await view(users.Owner, bill2.id)).status).toBe(200); // group owner
      const bill3 = (await as(users.Member).post("/api/expenses", equalExpense(g.id, users.Member, [users.Member], "20"))).body;
      expect((await upload(users.Member, bill3.id, JPEG)).status).toBe(201);
      expect((await view(users.Other, bill3.id)).status).toBe(404); // in the group, not in the split
      expect((await view(users.Outsider, bill3.id)).status).toBe(404);
      expect((await request(app).get(`/api/expenses/${bill3.id}/receipt`)).status).toBe(401);
    });
    it("removing the photo or deleting the expense deletes it", async () => {
      expect((await as(users.Member).del(`/api/expenses/${bill.id}/receipt`)).status).toBe(204);
      expect((await view(users.Other, bill.id)).status).toBe(404);
      expect((await upload(users.Member, bill.id, JPEG)).status).toBe(201);
      expect((await as(users.Member).del(`/api/expenses/${bill.id}`)).status).toBe(204);
      expect(await prisma.receipt.count({ where: { expenseId: bill.id } })).toBe(0);
      // Deleting the whole group removes its expenses' receipts too.
      const g2 = await groupWith(users.Owner, [], `Receipts del ${run}`);
      const e = (await as(users.Owner).post("/api/expenses", equalExpense(g2.id, users.Owner, [users.Owner], "10"))).body;
      expect((await upload(users.Owner, e.id, JPEG)).status).toBe(201);
      expect((await as(users.Owner).del(`/api/groups/${g2.id}`, { confirmName: g2.name })).status).toBe(204);
      expect(await prisma.receipt.count({ where: { expenseId: e.id } })).toBe(0);
    });
    it("admin stats show the total receipt storage", async () => {
      const a = await anon.post("/api/auth/login", { email: "api-admin@test.local", password: "password123" });
      const stats = (await as({ cookie: cookieOf(a), id: "", name: "Admin" }).get("/api/admin/stats")).body;
      const total = await prisma.receipt.aggregate({ _count: true, _sum: { size: true } });
      expect(stats.receipts).toEqual({ count: total._count, bytes: total._sum.size ?? 0 });
      expect(stats.receipts.count).toBeGreaterThan(0);
    });
    it("the old not-configured /api/receipts stub is gone", async () => {
      expect((await as(users.Member).post("/api/receipts")).status).toBe(404);
    });
  });

  describe("insights", () => {
    let me: U, friend: U, g: any;
    const SECRETS = ["Zephyrine", "Quillon", "zephyrine.", "quillon.", "Secret Society", "Birthday for", "private note"];
    beforeAll(async () => {
      me = await register(`Ins${run}`);
      const fr = await anon.post("/api/auth/register", { name: "Zephyrine Quillon", email: `zephyrine.quillon.${run}@test.local`, password: "password123" });
      expect(fr.status).toBe(201);
      friend = { id: fr.body.user.id, cookie: cookieOf(fr), name: "Zephyrine Quillon" };
      g = await groupWith(me, [friend], `Zephyrine's Secret Society ${run}`);
      for (const [payer, amount] of [[me, "1800"], [friend, "600"]] as const)
        { const r = await as(payer).post("/api/expenses", { ...equalExpense(g.id, payer, [me, friend], amount), description: "Birthday for Zephyrine Quillon", notes: "private note about Quillon" }); expect(r.body.error ?? r.status).toBe(201); }
      // A recurring bill whose description names someone too.
      const rent = await as(me).post("/api/expenses", { ...equalExpense(g.id, me, [me, friend], "4000", { categoryId: cat.Rent }), description: "Rent to Quillon", repeatMonthly: { dayOfMonth: 5 } });
      expect(rent.body.error ?? rent.status).toBe(201);
      await as(me).post("/api/budgets", { categoryId: cat.Food, limit: "1000", month: `${today().slice(0, 7)}-01` });
    });

    it("the summary holds my numbers only: no one's names, emails, group names or descriptions", async () => {
      const { buildSummary } = await import("../src/lib/insights/summary.js");
      const s = await buildSummary(prisma, me.id);
      const text = JSON.stringify(s);
      for (const secret of [...SECRETS, me.name, "@", "test.local", g.id, friend.id, me.id]) expect(text).not.toContain(secret);
      expect(s.categories.find(c => c.category === "Food")?.thisMonthCents).toBe(120000); // ₹900 + ₹300, my shares
      expect(s.recurring).toEqual([{ category: "Rent", myShareCents: 200000, dayOfMonth: 5 }]);
      // Galvin-style balance: I paid ₹1,800 + ₹4,000 (shares ₹900 + ₹2,000), friend paid ₹600 (my share ₹300).
      expect(s.balances).toEqual({ owedToMeCents: 260000, iOweCents: 0, groups: 1 });
    });
    it("works with no AI key: three tips labelled Based on your numbers", async () => {
      const r = await as(me).get("/api/insights");
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ source: "rules", label: "Based on your numbers", refreshesLeft: 5 });
      expect(r.body.tips).toHaveLength(3);
      for (const secret of SECRETS) expect(r.body.tips.join(" ")).not.toContain(secret);
      expect((await request(app).get("/api/insights")).status).toBe(401);
    });
    it("falls back to the rules when the AI provider fails", async () => {
      const saved = { ...process.env };
      Object.assign(process.env, { AI_PROVIDER: "custom", AI_API_KEY: "test-key", AI_BASE_URL: "http://127.0.0.1:9/v1", AI_MODEL: "nothing-listens-here" });
      try {
        const r = await as(friend).post("/api/insights/refresh");
        expect(r.status).toBe(200);
        expect(r.body).toMatchObject({ source: "rules", label: "Based on your numbers", refreshesLeft: 4 });
      } finally { for (const k of ["AI_PROVIDER", "AI_API_KEY", "AI_BASE_URL", "AI_MODEL"]) if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
    });
    it("limits refreshes to 5 a day per user", async () => {
      for (let i = 4; i >= 0; i--) expect((await as(me).post("/api/insights/refresh")).body.refreshesLeft).toBe(i);
      const sixth = await as(me).post("/api/insights/refresh");
      expect(sixth.status).toBe(429);
      expect(sixth.body.error).toBe("You can refresh tips 5 times a day. Try again tomorrow.");
      expect((await as(me).get("/api/insights")).status).toBe(200); // cached tips still load
    });
    it("the old /api/assistant stub is gone", async () => {
      expect((await as(me).post("/api/assistant", { question: "hi" })).status).toBe(404);
    });
  });

  describe("security", () => {
    it("sends secure headers and hides the framework", async () => {
      const r = await request(app).get("/health");
      expect(r.headers["x-content-type-options"]).toBe("nosniff");
      expect(r.headers["content-security-policy"]).toMatch(/default-src 'self'/);
      // The installable app: manifest and service worker are same-origin files.
      expect(r.headers["content-security-policy"]).toMatch(/manifest-src 'self'/);
      expect(r.headers["content-security-policy"]).toMatch(/worker-src 'self'/);
      expect(r.headers["strict-transport-security"]).toBeDefined();
      expect(r.headers["x-powered-by"]).toBeUndefined();
    });
    it("rejects oversized and malformed bodies without a stack trace", async () => {
      const big = await request(app).post("/api/auth/login").set("Content-Type", "application/json").send(JSON.stringify({ email: "x".repeat(200_000) }));
      expect(big.status).toBe(413);
      const bad = await web(request(app).post("/api/expenses")).set("Cookie", users.Owner.cookie!).set("Content-Type", "application/json").send("{oops");
      expect(bad.status).toBe(400);
      for (const r of [big, bad]) expect(r.text).not.toMatch(/at .*\.(ts|js):\d+|node_modules|stack/i);
    });
  });

  describe("recurring bills", () => {
    it("creates each month's bill exactly once, even when runs race", async () => {
      const g = await groupWith(users.Owner, [users.Member]);
      const start = new Date(); start.setUTCMonth(start.getUTCMonth() - 2); start.setUTCDate(3);
      const first = await as(users.Owner).post("/api/expenses", { ...equalExpense(g.id, users.Owner, [users.Owner, users.Member], "1000"), description: "Rent", date: start.toISOString().slice(0, 10), repeatMonthly: { dayOfMonth: 3 } });
      expect(first.status).toBe(201);
      expect(first.body.recurringExpenseId).toBeTruthy();
      const now = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 4)); // just after this month's day 3
      const results = await Promise.all(Array.from({ length: 6 }, () => materialiseDue(prisma, { groupId: g.id, now })));
      expect(results.reduce((a: number, b: number) => a + b, 0)).toBe(2); // last month + this month, created once in total
      expect(await materialiseDue(prisma, { groupId: g.id, now })).toBe(0); // rerun: nothing new
      const bills = await prisma.expense.findMany({ where: { groupId: g.id, description: "Rent" }, orderBy: { date: "asc" } });
      expect(bills.map((b: any) => b.recurringPeriod)).toEqual([0, 1, 2].map(k => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 2 + k, 1)).toISOString().slice(0, 7)));
      for (const b of bills) expect(await prisma.expenseParticipant.aggregate({ where: { expenseId: b.id }, _sum: { shareCents: true } })).toMatchObject({ _sum: { shareCents: 100000 } });
      expect(await prisma.notification.count({ where: { userId: users.Member.id, type: "RECURRING_EXPENSE", message: { contains: g.name } } })).toBe(2);
    });
    it("doesn't create bills while paused, and deleting keeps past bills", async () => {
      const g = await groupWith(users.Owner, [users.Member]);
      const start = new Date(); start.setUTCMonth(start.getUTCMonth() - 1); start.setUTCDate(1);
      const first = (await as(users.Owner).post("/api/expenses", { ...equalExpense(g.id, users.Owner, [users.Owner, users.Member], "500"), description: "Wi-Fi", date: start.toISOString().slice(0, 10), repeatMonthly: { dayOfMonth: 1 } })).body;
      const id = first.recurringExpenseId;
      expect((await as(users.Member).patch(`/api/recurring/${id}`, { active: false })).status).toBe(403); // not payer or owner
      expect((await as(users.Owner).patch(`/api/recurring/${id}`, { active: false })).status).toBe(200);
      expect(await materialiseDue(prisma, { groupId: g.id, now: new Date(Date.now() + 40 * 864e5) })).toBe(0);
      expect((await as(users.Owner).del(`/api/recurring/${id}`)).status).toBe(204);
      expect(await prisma.expense.count({ where: { groupId: g.id, description: "Wi-Fi" } })).toBe(1);
    });
  });
});
