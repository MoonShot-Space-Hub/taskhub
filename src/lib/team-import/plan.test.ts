import { describe, expect, it } from "vitest";
import { parseCsv } from "./csv";
import { planImport, summarise, type ExistingPerson, type TeamRef } from "./plan";

// FAKE data only — never the real team.
const teams: TeamRef[] = [
  { id: "t-mgmt", slug: "management", name: "Management" },
  { id: "t-ads", slug: "ads", name: "Ads" },
  { id: "t-sales", slug: "sales", name: "Sales" },
  { id: "t-trading", slug: "trading-sales", name: "Trading / Sales" },
  { id: "t-content", slug: "content", name: "Content" },
  { id: "t-system", slug: "system", name: "System" },
];

const header = "employee_id,name,email,department,extra_departments,access_level,reports_to,notes";

describe("parseCsv", () => {
  it("handles quotes, commas inside quotes, CRLF and a byte-order mark", () => {
    const rows = parseCsv('﻿name,notes\r\n"Doe, Jane","said ""hi"""\r\n\r\nBob,\n');
    expect(rows).toEqual([
      { name: "Doe, Jane", notes: 'said "hi"' },
      { name: "Bob", notes: "" },
    ]);
  });
});

describe("planImport", () => {
  it("plans new people with extra teams, levels and leads", () => {
    const csv = [
      header,
      "E1,Fake Founder,FOUNDER@Example.com,Management,,Founder,,",
      "E2,Fake Mitali,mitali@example.com,Ads,Ads + Sales,member,E3,",
      "E3,Fake Lead,lead@example.com,Trading / Sales,,Team Lead,fake founder,",
      "E4,System,system@example.com,,,SYSTEM,,company account",
    ].join("\n");

    const plan = planImport(csv, { teams, existing: [] });
    expect(plan.errors).toEqual([]);
    expect(plan.warnings).toEqual([]);
    expect(summarise(plan)).toMatchObject({ add: 4, update: 0 });

    const [founder, mitali, lead, system] = plan.people;
    expect(founder).toMatchObject({ email: "founder@example.com", accessLevel: "FOUNDER" });
    expect(mitali).toMatchObject({ mainTeamId: "t-ads", extraTeamIds: ["t-sales"] });
    expect(lead).toMatchObject({ mainTeamId: "t-trading", accessLevel: "MEMBER", makeLead: true });
    expect(system).toMatchObject({ accessLevel: "SYSTEM", mainTeamId: "t-system", isHidden: true });
  });

  it("reports clear errors and does not plan bad rows", () => {
    const csv = [
      header,
      "E1,,nobody@example.com,Ads,,member,,",
      "E2,Fake Person,not-an-email,Ads,,member,,",
      "E3,Fake Two,two@example.com,Marketing,,member,,",
      "E4,Fake Three,three@example.com,Ads,,boss,,",
      "E5,Fake Four,four@example.com,Ads,,member,,",
      "E6,Fake Four Again,four@example.com,Ads,,member,,",
    ].join("\n");

    const plan = planImport(csv, { teams, existing: [] });
    const messages = plan.errors.map((e) => `${e.line}: ${e.message}`);
    expect(messages).toContain("2: Name is empty.");
    expect(messages).toContain('3: "not-an-email" is not an email.');
    expect(messages).toContain('4: Unknown team "Marketing".');
    expect(messages).toContain('5: Unknown access level "boss".');
    expect(messages).toContain("7: Same email as line 6.");
    expect(plan.people.map((p) => p.email)).toEqual(["four@example.com"]);
  });

  it("refuses a file without the required columns", () => {
    const plan = planImport("full_name,mail\nA,b@example.com", { teams, existing: [] });
    expect(plan.errors[0]?.message).toBe("Missing column(s): name, email, department.");
  });

  it("detects updates and unchanged people, matching email case-insensitively", () => {
    const existing: ExistingPerson[] = [
      {
        id: "p1",
        employeeCode: "E1",
        name: "Fake One",
        email: "one@example.com",
        accessLevel: "MEMBER",
        mainTeamId: "t-ads",
        extraTeamIds: [],
        leadTeamIds: [],
        reportsTo: null,
        notes: "",
        isHidden: false,
      },
      {
        id: "p2",
        employeeCode: "E2",
        name: "Fake Two",
        email: "two@example.com",
        accessLevel: "MEMBER",
        mainTeamId: "t-sales",
        extraTeamIds: [],
        leadTeamIds: [],
        reportsTo: null,
        notes: "",
        isHidden: false,
      },
    ];
    const csv = [
      header,
      "E1,Fake One,ONE@example.com,Ads,Sales,admin,,",
      "E2,Fake Two,two@example.com,Sales,,member,,",
    ].join("\n");

    const plan = planImport(csv, { teams, existing });
    expect(plan.people[0]).toMatchObject({
      existingId: "p1",
      action: "update",
      changes: ["access_level", "extra_departments"],
    });
    expect(plan.people[1]).toMatchObject({ existingId: "p2", action: "unchanged" });
  });

  it("warns when reports_to cannot be found", () => {
    const csv = [header, "E1,Fake One,one@example.com,Ads,,member,Nobody Known,"].join("\n");
    const plan = planImport(csv, { teams, existing: [] });
    expect(plan.warnings[0]?.message).toContain('Could not find "Nobody Known"');
  });
});
