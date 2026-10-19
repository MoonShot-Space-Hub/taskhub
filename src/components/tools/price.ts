import type { PricePeriod } from "@/server/tool-queries";

/** "₹3,999 / month", "Free", or "" when no price is known. */
export function formatPrice(
  tool: { priceAmount: number | null; pricePeriod: PricePeriod },
  t: (key: "free" | "perMonth" | "perYear" | "oneTime", values: { amount: string }) => string,
) {
  if (tool.pricePeriod === "free") return t("free", { amount: "" });
  if (tool.priceAmount === null) return "";
  const amount = rupees(tool.priceAmount);
  if (tool.pricePeriod === "month") return t("perMonth", { amount });
  if (tool.pricePeriod === "year") return t("perYear", { amount });
  return t("oneTime", { amount });
}

export function rupees(amount: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
}
