import { describe, expect, it } from "vitest";

import {
  divideRoundingHalfUp,
  fromHundredths,
  isSignedDecimal,
  isUnsignedDecimal,
  toApiDecimal,
  toHundredths,
  toInputDecimal,
} from "@/lib/decimal";

describe("decimal input", () => {
  it("accepts Polish and English decimal separators with up to two decimals", () => {
    expect(isUnsignedDecimal("1,5")).toBe(true);
    expect(isUnsignedDecimal("149.99")).toBe(true);
    expect(isUnsignedDecimal(" 12 ")).toBe(true);
    expect(isUnsignedDecimal("1,555")).toBe(false);
    expect(isUnsignedDecimal("-1")).toBe(false);
    expect(isUnsignedDecimal("abc")).toBe(false);
    expect(isSignedDecimal("-2,5")).toBe(true);
    expect(isSignedDecimal("--2")).toBe(false);
  });

  it("converts between input text, API strings and hundredths", () => {
    expect(toApiDecimal(" 1,5 ")).toBe("1.5");
    expect(toInputDecimal("150.00")).toBe("150");
    expect(toInputDecimal("1.50")).toBe("1,5");
    expect(toHundredths("1,5")).toBe(BigInt(150));
    expect(toHundredths("-2.05")).toBe(BigInt(-205));
    expect(fromHundredths(BigInt(-205))).toBe("-2.05");
    expect(fromHundredths(BigInt(7))).toBe("0.07");
  });

  it("rounds half up", () => {
    expect(divideRoundingHalfUp(BigInt(250), BigInt(100))).toBe(BigInt(3));
    expect(divideRoundingHalfUp(BigInt(249), BigInt(100))).toBe(BigInt(2));
  });
});
