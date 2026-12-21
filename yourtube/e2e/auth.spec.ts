import { expect, test } from "@playwright/test";
import { mailedLink, PASSWORD, signIn, watchForErrors } from "./helpers";

const problems: string[] = [];
test.beforeEach(({ page }) => {
  problems.length = 0;
  watchForErrors(page, problems);
});
test.afterEach(() => expect(problems).toEqual([]));
test.describe.configure({ mode: "serial" });

const email = "nina@example.com";

test("register, verify by e-mail, sign in, stay signed in, sign out", async ({ page }) => {
  await page.goto("/register");
  await page.getByLabel("Name").fill("Nina");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Confirm password").fill("something-else-1");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("The passwords do not match")).toBeVisible();
  await page.getByLabel("Confirm password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your e-mail" })).toBeVisible();

  await page.goto("/login?next=/history");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("main").getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Verify your e-mail address before signing in")).toBeVisible();
  await expect(page.getByRole("button", { name: "Send the verification e-mail again" })).toBeVisible();

  await page.goto(await mailedLink(email));
  await expect(page.getByText("Your e-mail address is verified.")).toBeVisible();

  await page.goto("/login?next=/history");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("main").getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/history$/);
  await expect(page.getByRole("heading", { name: "Watch history", exact: true })).toBeVisible();
  await expect(page.getByText("No watch history yet")).toBeVisible();

  const cookie = (await page.context().cookies()).find((c) => c.name === "yt_refresh");
  expect(cookie?.httpOnly).toBe(true);
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain("accessToken");

  await page.reload();
  await expect(page.getByText("No watch history yet")).toBeVisible();

  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page.getByText("Sign in required")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Sign in required")).toBeVisible();
});

test("an expired access token is renewed without the user noticing", async ({ page }) => {
  await signIn(page, email, "Nina");
  let rejected = 0;
  let renewals = 0;
  page.on("request", (request) => request.url().endsWith("/api/auth/refresh") && (renewals += 1));
  await page.route("**/api/history", async (route) => {
    if (rejected++ > 0 || route.request().method() !== "GET") return route.continue();
    await route.fulfill({
      status: 401,
      headers: { "access-control-allow-origin": "http://localhost:3100", "access-control-allow-credentials": "true" },
      json: { success: false, error: { code: "TOKEN_EXPIRED", message: "expired" } },
    });
  });
  await page.goto("/history");
  await expect(page.getByText("No watch history yet")).toBeVisible();
  expect(renewals).toBeGreaterThanOrEqual(2); // once on load, once after the rejection
});

test("profile settings, password change and device list", async ({ page, browser }) => {
  await signIn(page, email, "Nina");
  const elsewhere = await browser.newContext({ baseURL: "http://localhost:3100" });
  const otherDevice = await elsewhere.newPage();
  await signIn(otherDevice, email, "Nina");

  await page.goto("/settings");
  await page.getByLabel("Username").fill("nina_codes");
  await page.getByLabel("Channel name").fill("Nina Builds");
  await page.getByLabel("Github link").fill("https://github.com/nina");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("Profile saved")).toBeVisible();

  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWmMIQAAAABJRU5ErkJggg==", "base64");
  await page.getByLabel("Profile picture file").setInputFiles({ name: "me.png", mimeType: "image/png", buffer: png });
  await expect(page.getByText("Profile picture updated")).toBeVisible();
  await expect(page.getByRole("img", { name: "Your profile picture" })).toBeVisible();

  await expect(page.getByRole("button", { name: "Sign out", exact: true }).first()).toBeVisible();
  await page.getByLabel("Current password").fill(PASSWORD);
  await page.getByLabel("New password").fill("another-pass-42");
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByText("Password saved")).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign out", exact: true })).toHaveCount(0);

  // The other device is signed out at its next request.
  await otherDevice.goto("/history");
  await expect(otherDevice.getByText("Sign in required")).toBeVisible();
  await elsewhere.close();

  await page.goto("/");
  await page.getByRole("link", { name: "Your channel" }).click();
  await expect(page.getByRole("heading", { name: "Nina Builds" })).toBeVisible();
  await expect(page.getByText("@nina_codes • 0 subscribers")).toBeVisible();
  await expect(page.getByRole("link", { name: "github" })).toHaveAttribute("href", "https://github.com/nina");

  await page.goto("/settings");
  await page.getByRole("button", { name: "Sign out everywhere" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeVisible();
});

test("forgotten password", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await expect(page.getByRole("heading", { name: "Reset your password" })).toBeVisible();
  await page.getByLabel("E-mail").fill(email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByText("a reset link is on its way")).toBeVisible();

  await page.goto(await mailedLink(email));
  await page.getByLabel("New password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Confirm new password").fill(PASSWORD);
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByText("Your password was changed.")).toBeVisible();

  await page.getByRole("main").getByRole("link", { name: "Sign in" }).click();
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("main").getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("button", { name: "Account menu" })).toBeVisible();
});
