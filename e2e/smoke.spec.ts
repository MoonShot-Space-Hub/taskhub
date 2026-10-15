import { expect, test } from "@playwright/test";

// These run without a database: they cover what anyone sees before signing in.
// Signed-in journeys are added once the dev Supabase project is connected.

test("design preview shows every task status as a stamp", async ({ page }) => {
  await page.goto("/dev/ui");
  await expect(page.getByRole("heading", { name: "Design preview" })).toBeVisible();
  for (const label of ["Not started", "In progress", "Blocked", "On hold", "Done", "Cancelled"]) {
    await expect(page.getByRole("status").filter({ hasText: label }).first()).toBeVisible();
  }
});

test("tapping the demo stamp changes the status", async ({ page }) => {
  await page.goto("/dev/ui");
  const demo = page.getByTestId("stamp-demo");
  await expect(demo).toHaveText("Not started");
  await demo.click();
  await expect(demo).toHaveText("In progress");
});

test("signed-out visitors are sent to sign-in and come back afterwards", async ({ page }) => {
  await page.goto("/me");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fme$/);
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Email me a sign-in link" })).toBeVisible();
  await expect(page.getByLabel("Your email")).toBeVisible();
});

test("the sign-in page switches to Marathi and Hindi", async ({ page }) => {
  await page.goto("/sign-in");
  await page.getByRole("button", { name: "मराठी" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "mr");
  await expect(page.getByRole("button", { name: "Google ने पुढे जा" })).toBeVisible();

  await page.getByRole("button", { name: "हिन्दी" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "hi");
  await expect(page.getByRole("button", { name: "Google से आगे बढ़ें" })).toBeVisible();
});

test("buttons on the sign-in page are at least 44px tall", async ({ page }) => {
  await page.goto("/sign-in");
  for (const button of await page.getByRole("button").all()) {
    const box = await button.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  }
});

test("a broken sign-in link explains what to do", async ({ page }) => {
  await page.goto("/sign-in?error=link");
  await expect(
    page.getByRole("alert").filter({ hasText: "That sign-in link did not work" }),
  ).toBeVisible();
});
