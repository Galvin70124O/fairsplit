// Run by the server Vitest (server/vitest.config.ts), like split.test.ts. sessionStorage is faked.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { inviteMessage, parseLink, pendingLink, rememberLink, reminderMessage, takeLink, whatsappUrl } from "./links";

describe("deep links", () => {
  it("reads invite and group links, and nothing else", () => {
    expect(parseLink("/join/AB7KQ9MZP2")).toEqual({ kind: "join", code: "AB7KQ9MZP2" });
    expect(parseLink("/join/AB7KQ9MZP2/")).toEqual({ kind: "join", code: "AB7KQ9MZP2" });
    expect(parseLink("/join/K7QX-M2PA9R")).toEqual({ kind: "join", code: "K7QX-M2PA9R" }); // codes are shown with a hyphen
    expect(parseLink("/groups/cm2x9abcd0001xyz")).toEqual({ kind: "group", id: "cm2x9abcd0001xyz" });
    for (const p of ["/", "/join/", "/join/a b", "/join/x/../admin", "//evil.example/join/ABCD", "/groups/x", "/signin"]) expect(parseLink(p)).toBeUndefined();
  });

  describe("remembered while signing in", () => {
    let data: Record<string, string>;
    beforeEach(() => {
      data = {};
      vi.stubGlobal("sessionStorage", { getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => { data[k] = v; }, removeItem: (k: string) => { delete data[k]; } });
    });
    it("comes back once after sign-in", () => {
      rememberLink({ kind: "join", code: "AB7KQ9MZP2" });
      expect(pendingLink()).toEqual({ kind: "join", code: "AB7KQ9MZP2" });
      expect(takeLink()).toEqual({ kind: "join", code: "AB7KQ9MZP2" });
      expect(takeLink()).toBeUndefined();
    });
    it("expires after an hour and ignores anything that isn't a link", () => {
      data.fairsplit_next = JSON.stringify({ path: "/join/AB7KQ9MZP2", at: Date.now() - 61 * 60 * 1000 });
      expect(takeLink()).toBeUndefined();
      data.fairsplit_next = JSON.stringify({ path: "https://evil.example", at: Date.now() });
      expect(takeLink()).toBeUndefined();
      data.fairsplit_next = "{not json";
      expect(takeLink()).toBeUndefined();
    });
  });
});

describe("messages", () => {
  it("invites with the group name and link", () => {
    expect(inviteMessage("Room 214", "https://fs.example/join/AB7KQ9MZP2")).toBe("Join our FairSplit group 'Room 214': https://fs.example/join/AB7KQ9MZP2");
  });
  it("reminds with the UPI ID when there is one, and leaves it out otherwise", () => {
    const base = { name: "Charan Kumar", amount: "₹450.00", group: "Room 214", link: "https://fs.example/groups/g1" };
    expect(reminderMessage({ ...base, upiId: "galvin@okhdfc" }))
      .toBe("Hey Charan, gentle nudge from FairSplit: you owe me ₹450.00 for Room 214. Pay via UPI to galvin@okhdfc or open https://fs.example/groups/g1.");
    expect(reminderMessage({ ...base, upiId: null }))
      .toBe("Hey Charan, gentle nudge from FairSplit: you owe me ₹450.00 for Room 214. Open https://fs.example/groups/g1 to settle up.");
  });
  it("encodes the text for wa.me", () => {
    expect(whatsappUrl("Pay ₹1 & go?")).toBe("https://wa.me/?text=Pay%20%E2%82%B91%20%26%20go%3F");
  });
});
