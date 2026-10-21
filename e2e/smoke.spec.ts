import { expect, test } from "@playwright/test";

// These run without a database: they cover what anyone sees before signing in.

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

test("signed-out visitors are sent to sign-in with email and password", async ({ page }) => {
  await page.goto("/me");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fme$/);
  await expect(page.getByLabel("Your email")).toBeVisible();
  await expect(page.getByLabel("Password")).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  await expect(page.getByText("Ask your admin to set a new one")).toBeVisible();
});

test("the sign-in page switches to Marathi and Hindi", async ({ page }) => {
  await page.goto("/sign-in");
  await page.getByRole("button", { name: "मराठी" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "mr");
  await expect(page.getByRole("button", { name: "साइन इन करा" })).toBeVisible();

  await page.getByRole("button", { name: "हिन्दी" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "hi");
  await expect(page.getByRole("button", { name: "साइन इन करें" })).toBeVisible();
});

test("buttons and fields on the sign-in page are at least 44px tall", async ({ page }) => {
  await page.goto("/sign-in");
  for (const element of [
    ...(await page.getByRole("button").all()),
    ...(await page.getByRole("textbox").all()),
  ]) {
    const box = await element.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  }
});

test("a broken sign-in link explains what to do", async ({ page }) => {
  await page.goto("/sign-in?error=link");
  await expect(
    page.getByRole("alert").filter({ hasText: "That sign-in link did not work" }),
  ).toBeVisible();
});

test("the setup check never shows keys", async ({ request }) => {
  const response = await request.get("/api/health");
  expect(response.ok()).toBe(true);
  const body = await response.text();
  expect(body).not.toMatch(/sb_secret_|sb_publishable_|eyJ/);
});

test("the app can be installed and receive alerts without signing in first", async ({
  request,
}) => {
  const manifest = await request.get("/manifest.webmanifest");
  expect(manifest.ok()).toBe(true);
  const json = await manifest.json();
  expect(json.short_name).toBe("TaskHub");
  expect(json.display).toBe("standalone");

  const worker = await request.get("/sw.js");
  expect(worker.ok()).toBe(true);
  expect(worker.headers()["cache-control"]).toContain("no-store");

  const health = await (await request.get("/api/health")).text();
  expect(health).not.toMatch(/VAPID|BEl|privateKey/);
});

test("the reminder timer refuses calls without its secret", async ({ request }) => {
  const response = await request.post("/api/cron/tick", {
    headers: { Authorization: "Bearer wrong-secret" },
  });
  expect(response.status()).toBe(401);
});

test("downloads, tool logins and My Notes need signing in", async ({ request }) => {
  for (const path of [
    "/api/export?period=last_week",
    "/print/history",
    "/tools",
    "/notes",
    "/print/notes",
    "/api/notes/files/00000000-0000-0000-0000-000000000000",
    "/messages/starred",
    "/tasks/projects",
    "/api/projects/export",
  ]) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status(), path).toBe(307);
    expect(response.headers().location, path).toContain("/sign-in");
  }
});
