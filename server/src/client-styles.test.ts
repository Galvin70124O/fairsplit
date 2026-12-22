import fs from "node:fs";
import { describe, it, expect } from "vitest";

const css = fs.readFileSync(new URL("../../client/src/styles.css", import.meta.url), "utf8");

describe("expense row subtitle", () => {
  // The small avatar is a <span> too: a rule for the text span must not restyle it (it lost its centering).
  it("never styles the avatar through a bare span selector", () => {
    const bare = css.match(/\.receipt-title small\s*>?\s*span(?![\w-]|:not\(\.avatar\))[^,{]*/g);
    expect(bare).toBeNull();
  });
});
