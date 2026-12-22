import { describe, it, expect, vi, afterEach } from "vitest";

// main.tsx only has side effects, so everything it starts is replaced and the demo token it stores is watched.
const setDemoToken = vi.hoisted(() => vi.fn());
vi.mock("./api", async original => ({ ...(await original<typeof import("./api")>()), setDemoToken }));
vi.mock("react-dom/client", () => ({ createRoot: () => ({ render: () => {} }) }));
vi.mock("./App", () => ({ default: () => null }));
vi.mock("./toast", () => ({ ToastProvider: () => null }));
vi.mock("./feedback", () => ({ initFeedback: () => {} }));
vi.mock("./install", () => ({ initInstall: () => {} }));
vi.mock("./styles.css", () => ({}));
vi.mock("@fontsource-variable/inter", () => ({}));
vi.mock("@fontsource-variable/bricolage-grotesque", () => ({}));

const origin = "https://app.test";
async function open(opener: { location: { origin: string } } | null) {
  const replaceState = vi.fn();
  vi.stubGlobal("window", { location: { hash: "#demo=abc", origin }, opener, history: { replaceState } });
  vi.stubGlobal("document", { getElementById: () => ({}) });
  vi.resetModules();
  await import("./main");
  return replaceState;
}
afterEach(() => { vi.unstubAllGlobals(); setDemoToken.mockClear(); });

describe("opening the app on a #demo= link", () => {
  it("signs in only in a tab this site opened, and always clears the token from the address", async () => {
    for (const opener of [null, { location: { origin: "https://evil.test" } }]) {
      expect(await open(opener)).toHaveBeenCalledWith(null, "", "/");
      expect(setDemoToken).not.toHaveBeenCalled();
    }
    await open({ location: { origin } });
    expect(setDemoToken).toHaveBeenCalledWith("abc");
  });
});
