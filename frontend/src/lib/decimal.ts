const DECIMAL_COMMA = ",";
const DECIMAL_POINT = ".";
const UNSIGNED_DECIMAL_PATTERN = /^\d{1,8}([.,]\d{1,2})?$/;
const SIGNED_DECIMAL_PATTERN = /^-?\d{1,8}([.,]\d{1,2})?$/;
const HUNDREDTHS_PER_UNIT = BigInt(100);
const ZERO = BigInt(0);
const FRACTION_DIGITS = 2;

export function isUnsignedDecimal(value: string): boolean {
  return UNSIGNED_DECIMAL_PATTERN.test(value.trim());
}

export function isSignedDecimal(value: string): boolean {
  return SIGNED_DECIMAL_PATTERN.test(value.trim());
}

export function toApiDecimal(value: string): string {
  return value.trim().replace(DECIMAL_COMMA, DECIMAL_POINT);
}

export function toInputDecimal(value: string): string {
  const [whole = "0", fraction = ""] = value.split(DECIMAL_POINT);
  const trimmedFraction = fraction.replace(/0+$/, "");
  return trimmedFraction === "" ? whole : `${whole}${DECIMAL_COMMA}${trimmedFraction}`;
}

export function toHundredths(value: string): bigint {
  const normalized = toApiDecimal(value);
  const isNegative = normalized.startsWith("-");
  const [whole = "0", fraction = ""] = normalized.replace("-", "").split(DECIMAL_POINT);
  const units = BigInt(whole === "" ? "0" : whole) * HUNDREDTHS_PER_UNIT;
  const hundredths =
    units + BigInt(fraction.padEnd(FRACTION_DIGITS, "0").slice(0, FRACTION_DIGITS));
  return isNegative ? -hundredths : hundredths;
}

export function fromHundredths(hundredths: bigint): string {
  const isNegative = hundredths < ZERO;
  const absolute = isNegative ? -hundredths : hundredths;
  const whole = absolute / HUNDREDTHS_PER_UNIT;
  const fraction = (absolute % HUNDREDTHS_PER_UNIT).toString().padStart(FRACTION_DIGITS, "0");
  return `${isNegative ? "-" : ""}${whole}.${fraction}`;
}

export function divideRoundingHalfUp(dividend: bigint, divisor: bigint): bigint {
  const quotient = dividend / divisor;
  const remainder = dividend % divisor;
  return remainder * BigInt(2) >= divisor ? quotient + BigInt(1) : quotient;
}
