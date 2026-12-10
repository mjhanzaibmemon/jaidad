import { describe, expect, it } from "vitest";
import { parseQuery } from "@/lib/nlsearch";

describe("parseQuery (Roman Urdu / English property search)", () => {
  it("reads area, size, type and a max price", () => {
    const f = parseQuery("DHA phase 6 mein 10 marla plot 3 crore se kam");
    expect(f.area).toBe("DHA Phase 6");
    expect(f.type).toBe("PLOT");
    expect(f.sizeMinMarla).toBeCloseTo(9.5);
    expect(f.sizeMaxMarla).toBeCloseTo(10.5);
    expect(f.priceMax).toBe(30_000_000);
    expect(f.priceMin).toBeUndefined();
  });

  it("understands rent wording and 'hazar tak'", () => {
    const f = parseQuery("bahria town 5 marla ghar kiraye pe 80 hazar tak");
    expect(f.category).toBe("RENT");
    expect(f.type).toBe("HOUSE");
    expect(f.area).toBe("Bahria Town");
    expect(f.priceMax).toBe(80_000);
  });

  it("converts kanal to marla", () => {
    const f = parseQuery("1 kanal house lahore");
    expect(f.sizeMinMarla).toBeCloseTo(19);
    expect(f.sizeMaxMarla).toBeCloseTo(21);
    expect(f.city).toBe("Lahore");
  });

  it("treats '5m' as 5 marla, not 5 million", () => {
    const f = parseQuery("5m plot bahria");
    expect(f.sizeMaxMarla).toBeCloseTo(5.25);
    expect(f.priceMin).toBeUndefined();
    expect(f.priceMax).toBeUndefined();
  });

  it("reads a price range", () => {
    const f = parseQuery("dha 10 marla 2.5 crore se 3.5 crore");
    expect(f.priceMin).toBe(25_000_000);
    expect(f.priceMax).toBe(35_000_000);
  });

  it("prefers the agency's own area spelling", () => {
    const f = parseQuery("lake city mein plot", ["Lake City", "DHA Phase 6"]);
    expect(f.area).toBe("Lake City");
  });
});
