/** Some bills convert to the local currency by dividing by the rate (e.g. 10,597,500 PKR / 78.5 = 135,000 AED). */
export function billDividesByRate(goods: unknown, form: Record<string, any> | null | undefined): boolean {
  const first = Array.isArray(goods) ? (goods[0] as { op?: string } | undefined) : undefined;
  return ["/", "÷"].includes(String(first?.op || form?.operator || "").trim());
}

/** The single multiplier that turns a bill-currency amount into the local currency. */
export function billToLocalFactor(rate: number, goods: unknown, form: Record<string, any> | null | undefined): number {
  return billDividesByRate(goods, form) && rate > 0 ? 1 / rate : rate;
}
