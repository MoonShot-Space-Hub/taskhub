import { describe, expect, it } from "vitest";
import { evaluateFormula, formulaKeys, parseFormula } from "./stats-formula";
import {
  aggregateMyStats,
  calculatedFieldValues,
  formatCalculated,
  statsTemplateSetupSchema,
  unknownFormulaKeys,
} from "./stats";
import { ADS_CAMPAIGN_PRESET } from "./stats-presets";

describe("stats formulas", () => {
  it("follows + − × ÷ order and brackets", () => {
    expect(evaluateFormula("2 + 3 * 4", {})).toBe(null); // no column used
    expect(evaluateFormula("a + b * 4", { a: 2, b: 3 })).toBe(14);
    expect(evaluateFormula("(a + b) * 4", { a: 2, b: 3 })).toBe(20);
    expect(evaluateFormula("a × 2 ÷ b − 1", { a: 6, b: 3 })).toBe(3);
    expect(evaluateFormula("-a + 10", { a: 4 })).toBe(6);
  });

  it("gives no answer for dividing by 0 or when every column is blank", () => {
    expect(evaluateFormula("a / b", { a: 5, b: 0 })).toBe(null);
    expect(evaluateFormula("a / b", {})).toBe(null);
    // A blank column counts as 0 when others have values.
    expect(evaluateFormula("a + b", { a: 5 })).toBe(5);
  });

  it("refuses anything that isn't a plain formula", () => {
    expect(parseFormula("a +")).toBe(null);
    expect(parseFormula("(a + b")).toBe(null);
    expect(parseFormula("alert(1)")).toBe(null);
    expect(parseFormula("a; b")).toBe(null);
    expect(formulaKeys("amount_spent / (paid_2999 + paid_9999)")).toEqual([
      "amount_spent",
      "paid_2999",
      "paid_9999",
    ]);
  });

  it("works out the Ads sheet's own numbers", () => {
    const values = { amount_spent: 239055, leads: 872, paid_2999: 43, paid_9999: 0 };
    const answers = calculatedFieldValues(ADS_CAMPAIGN_PRESET.calculatedFields, values);
    const show = (key: string) =>
      formatCalculated(
        answers[key],
        ADS_CAMPAIGN_PRESET.calculatedFields.find((c) => c.key === key)!.format,
      );
    expect(show("cpl")).toBe("₹274");
    expect(show("cac")).toBe("₹5,559");
    expect(show("total_revenue")).toBe("₹1,28,957");
    expect(show("roas")).toBe("0.54");
    expect(show("pnl")).toBe("-₹1,10,098");
  });

  it("the Ads preset is a valid template and every formula only uses known columns", () => {
    const parsed = statsTemplateSetupSchema.safeParse({
      name: ADS_CAMPAIGN_PRESET.name,
      fields: ADS_CAMPAIGN_PRESET.fields,
      campaigns: ADS_CAMPAIGN_PRESET.campaigns,
      calculatedFields: ADS_CAMPAIGN_PRESET.calculatedFields,
    });
    expect(parsed.success).toBe(true);
    const keys = ADS_CAMPAIGN_PRESET.fields.map((f) => f.key);
    ADS_CAMPAIGN_PRESET.calculatedFields.forEach((c, i) => {
      const earlier = ADS_CAMPAIGN_PRESET.calculatedFields.slice(0, i).map((x) => x.key);
      expect(unknownFormulaKeys(c, keys, earlier)).toEqual([]);
    });
    // A formula can't use a calculated column listed after it.
    expect(unknownFormulaKeys(ADS_CAMPAIGN_PRESET.calculatedFields[0]!, keys, [])).toEqual([]);
    expect(
      unknownFormulaKeys({ key: "x", label: "X", format: "number", formula: "roas * 2" }, keys, []),
    ).toEqual(["roas"]);
  });

  it("works out totals from the summed inputs, not by adding daily answers", () => {
    const [summary] = aggregateMyStats(
      ADS_CAMPAIGN_PRESET.fields,
      [
        { reportingDate: "2026-12-08", campaign: "", values: { amount_spent: 1000, leads: 10 } },
        { reportingDate: "2026-12-09", campaign: "", values: { amount_spent: 3000, leads: 10 } },
      ],
      ADS_CAMPAIGN_PRESET.calculatedFields,
    );
    expect(summary!.totals.cpl).toBe("₹200"); // 4000 ÷ 20, not 100 + 300
  });
});
