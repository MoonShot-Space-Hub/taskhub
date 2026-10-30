import { describe, expect, it } from "vitest";
import { canEditDoc, canReadDoc } from "./docs";
import type { Person } from "./permissions";

const person = (
  accessLevel: Person["accessLevel"],
  teamIds: string[],
  leadTeamIds: string[] = [],
) =>
  ({
    id: "x",
    accessLevel,
    active: true,
    isHidden: false,
    mainTeamId: teamIds[0] ?? "",
    teamIds,
    leadTeamIds,
  }) as Person;

describe("docs access", () => {
  it("everyone reads company-wide pages; team pages stay in the team", () => {
    expect(canReadDoc(person("MEMBER", ["content"]), null)).toBe(true);
    expect(canReadDoc(person("MEMBER", ["content"]), "content")).toBe(true);
    expect(canReadDoc(person("MEMBER", ["content"]), "sales")).toBe(false);
    expect(canReadDoc(person("ADMIN", ["admin"]), "sales")).toBe(true);
    expect(canReadDoc({ ...person("MEMBER", ["content"]), active: false }, null)).toBe(false);
  });
  it("the team edits its pages; company-wide pages only by leaders", () => {
    expect(canEditDoc(person("MEMBER", ["content"]), "content")).toBe(true);
    expect(canEditDoc(person("MEMBER", ["content"]), "sales")).toBe(false);
    expect(canEditDoc(person("MEMBER", ["content"]), null)).toBe(false);
    expect(canEditDoc(person("ADMIN", ["admin"]), null)).toBe(true);
    expect(canEditDoc(person("MANAGER", ["management"]), null)).toBe(true);
  });
});
