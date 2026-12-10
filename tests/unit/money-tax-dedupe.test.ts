import { describe, expect, it } from "vitest";
import { parseAmount, parseDateInput } from "@/lib/parse";
import { calculateTaxes } from "@/lib/tax";
import { phoneKey } from "@/lib/dedupe";
import { toMarla, waNumber, pkr } from "@/lib/format";
import { seededShuffle } from "@/lib/society";
import { rentFor } from "@/lib/rentals";
import { render } from "@/lib/sequences";

describe("parseAmount", () => {
  it.each([
    ["3 crore", 30_000_000],
    ["4.5cr", 45_000_000],
    ["45 lakh", 4_500_000],
    ["80k", 80_000],
    ["1,20,00,000", 12_000_000],
    ["", null],
    ["abc", null],
  ])("%s -> %s", (input, expected) => expect(parseAmount(input)).toBe(expected));
});

describe("parseDateInput", () => {
  it("parses a date input at local noon so it never shifts a day", () => {
    const d = parseDateInput("2026-11-27")!;
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(10);
    expect(d.getDate()).toBe(27);
    expect(d.getHours()).toBe(12);
  });
  it("rejects anything else", () => expect(parseDateInput("27/11/2026")).toBeNull());
});

describe("phoneKey (duplicate lead detection)", () => {
  it("normalises local, international and spaced formats to one key", () => {
    expect(phoneKey("0300-1234567")).toBe("3001234567");
    expect(phoneKey("+92 300 1234567")).toBe("3001234567");
    expect(phoneKey("923001234567")).toBe("3001234567");
  });
  it("refuses numbers too short to compare (regression: empty key matched every lead)", () => {
    expect(phoneKey("abc")).toBeNull();
    expect(phoneKey("12345")).toBeNull();
    expect(phoneKey("")).toBeNull();
  });
});

describe("calculateTaxes (date-effective rates)", () => {
  it("uses FY2026-27 filer rates after 1 July 2026", () => {
    const r = calculateTaxes({ value: 30_000_000, date: new Date("2026-08-01"), buyer: "FILER", seller: "FILER", province: "PUNJAB" });
    expect(r.lines.find((l) => l.label.includes("236K"))!.amount).toBe(375_000); // 1.25%
    expect(r.lines.find((l) => l.label.includes("236C"))!.amount).toBe(825_000); // 2.75%
  });
  it("uses FY2025-26 rates before 1 July 2026", () => {
    const r = calculateTaxes({ value: 30_000_000, date: new Date("2026-03-01"), buyer: "FILER", seller: "FILER", province: "PUNJAB" });
    expect(r.lines.find((l) => l.label.includes("236K"))!.amount).toBe(450_000); // 1.5%
  });
  it("applies the non-filer slab by property value", () => {
    const r = calculateTaxes({ value: 60_000_000, date: new Date("2026-08-01"), buyer: "NON_FILER", seller: "FILER", province: "PUNJAB" });
    expect(r.lines.find((l) => l.label.includes("236K"))!.rate).toBe("14.5%");
  });
});

describe("format helpers", () => {
  it("converts sizes to marla", () => {
    expect(toMarla(1, "KANAL")).toBe(20);
    expect(toMarla(2250, "SQFT")).toBe(10);
  });
  it("builds wa.me numbers", () => expect(waNumber("0300 1234567")).toBe("923001234567"));
  it("formats PKR in crore/lakh", () => {
    expect(pkr(29_500_000)).toBe("2.95 Crore");
    expect(pkr(450_000)).toBe("4.5 Lakh");
  });
});

describe("balloting shuffle", () => {
  const items = Array.from({ length: 20 }, (_, i) => i);
  it("is reproducible from the recorded seed", () => {
    expect(seededShuffle(items, "e97ea8bb07dc814e")).toEqual(seededShuffle(items, "e97ea8bb07dc814e"));
  });
  it("changes with the seed and keeps every item exactly once", () => {
    const a = seededShuffle(items, "aaaaaaaa"), b = seededShuffle(items, "bbbbbbbb");
    expect(a).not.toEqual(b);
    expect([...a].sort((x, y) => x - y)).toEqual(items);
  });
});

describe("rent escalation", () => {
  const lease = { monthlyRent: 100_000, escalationPct: 10, startDate: new Date(2026, 0, 1) };
  it("keeps the base rent in year one and compounds after", () => {
    expect(rentFor(lease, new Date(2026, 11, 1))).toBe(100_000);
    expect(rentFor(lease, new Date(2027, 0, 1))).toBe(110_000);
    expect(rentFor(lease, new Date(2028, 5, 1))).toBe(121_000);
  });
});

describe("sequence templates", () => {
  it("fills known variables and blanks unknown ones", () => {
    expect(render("Salam {{first}}, {{area}} {{nope}}", { first: "Ali", area: "DHA" })).toBe("Salam Ali, DHA ");
  });
});
