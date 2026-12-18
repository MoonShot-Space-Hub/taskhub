import type { StatsCalculatedField, StatsField } from "./stats";

/**
 * A ready-made starting point for the Ads team's campaign template (owner, 2026-12-18:
 * from the Ads team's own "Bull Market - DS · Free Opt-in" sheet). It only fills the
 * builder — nothing is saved until the team presses Save, and every name, column and
 * formula can still be changed there. Sales has its own templates and never sees this.
 *
 *   Typed in (FB Ads Manager / Instamojo): Amount Spent, Leads, Paid ₹2999 / ₹9999 / ₹6999
 *   Worked out: CPL = Amount Spent ÷ Leads · CAC = Amount Spent ÷ all Paid ·
 *   Revenue = Paid × price · Total Revenue = all Revenue · ROAS = Total Revenue ÷
 *   Amount Spent · PNL = Total Revenue − Amount Spent
 */
const input = (
  key: string,
  label: string,
  type: StatsField["type"],
  onCard: boolean,
): StatsField => ({
  key,
  label,
  type,
  required: false,
  aggregation: "sum",
  showOnHome: true,
  showOnChatSummary: onCard,
});

export const ADS_CAMPAIGN_PRESET: {
  name: string;
  campaigns: string[];
  fields: StatsField[];
  calculatedFields: StatsCalculatedField[];
} = {
  name: "Bull Market - DS",
  campaigns: ["Free Opt-in"],
  fields: [
    { ...input("amount_spent", "Amount Spent", "money", true), required: true },
    { ...input("leads", "Leads", "number", true), required: true },
    input("paid_2999", "Paid ₹2999", "number", true),
    input("paid_9999", "Paid ₹9999", "number", false),
    input("paid_6999", "Paid ₹6999", "number", false),
  ],
  calculatedFields: [
    { key: "cpl", label: "CPL", format: "money", formula: "amount_spent / leads" },
    {
      key: "cac",
      label: "CAC",
      format: "money",
      formula: "amount_spent / (paid_2999 + paid_9999 + paid_6999)",
    },
    { key: "revenue_2999", label: "Revenue ₹2999", format: "money", formula: "paid_2999 * 2999" },
    { key: "revenue_9999", label: "Revenue ₹9999", format: "money", formula: "paid_9999 * 9999" },
    { key: "revenue_6999", label: "Revenue ₹6999", format: "money", formula: "paid_6999 * 6999" },
    {
      key: "total_revenue",
      label: "Total Revenue",
      format: "money",
      formula: "revenue_2999 + revenue_9999 + revenue_6999",
    },
    { key: "roas", label: "ROAS", format: "ratio", formula: "total_revenue / amount_spent" },
    { key: "pnl", label: "PNL", format: "money", formula: "total_revenue - amount_spent" },
  ],
};
