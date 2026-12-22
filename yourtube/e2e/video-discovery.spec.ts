// Runs after smoke.spec.ts, which expects an empty database at its start.
import { expect, test, type Page } from "@playwright/test";
import { API, bearer, signIn, uploadByApi, watchForErrors } from "./helpers";

let problems: string[] = [];

test.beforeEach(({ page }) => {
  problems = [];
  watchForErrors(page, problems);
});

test.afterEach(() => expect(problems).toEqual([]));

test.describe.configure({ mode: "serial" });

const cards = (page: Page) => page.getByRole("heading", { name: /^Discovery \d\d$/ });
const openMenu = async (page: Page, title: string) => {
  await expect(page.getByRole("menu")).toHaveCount(0); // a closing menu would swallow the click
  await page.getByRole("button", { name: `Options for ${title}` }).first().click();
};

test("seed: a channel with more videos than one page holds", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page, "dee@example.com", "Dee");
  const headers = await bearer(page, "dee@example.com");
  await page.request.patch(`${API}/users/me`, { headers, data: { channelname: "Dee Discovers" } });
  for (let i = 1; i <= 14; i += 1) {
    await uploadByApi(page, headers, { videotitle: `Discovery ${String(i).padStart(2, "0")}`, category: i <= 3 ? "travel" : "science" });
  }
  // Videos are listed once their processing has finished.
  await expect
    .poll(async () => (await (await page.request.get(`${API}/videos?q=Discovery`)).json()).data.total, { timeout: 90_000 })
    .toBe(14);
});

test("visitor: infinite scroll without repeats, categories, explore", async ({ page }) => {
  await page.goto("/");
  await expect(cards(page).first()).toBeVisible();
  await page.mouse.wheel(0, 20000);
  await expect(cards(page)).toHaveCount(14);
  const titles = await cards(page).allTextContents();
  expect(new Set(titles).size).toBe(14);
  await expect(page.getByText("0:01").first()).toBeVisible();

  await page.getByRole("button", { name: "Travel" }).click();
  await expect(page).toHaveURL(/category=travel/);
  await expect(cards(page)).toHaveCount(3);
  await page.reload();
  await expect(page.getByRole("button", { name: "Travel" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Travel" })).toBeInViewport();
  await expect(cards(page)).toHaveCount(3);
  await page.getByRole("button", { name: "News" }).click();
  await expect(page.getByText("No news videos yet")).toBeVisible();
  await page.goBack();
  await expect(cards(page)).toHaveCount(3);

  await openMenu(page, "Discovery 01");
  await page.getByRole("menuitem", { name: "Add to playlist" }).click();
  await expect(page.getByText("Sign in to use playlists")).toBeVisible();

  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Explore" }).click();
  await expect(page.getByRole("heading", { name: "Trending now" })).toBeVisible();
  await page.getByRole("main").getByRole("link", { name: "Travel" }).click();
  await expect(cards(page)).toHaveCount(3);
});

test("card menu: watch later, share, playlist, report", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await signIn(page, "eve@example.com", "Eve");
  await page.goto("/?category=travel");
  await expect(cards(page)).toHaveCount(3);

  await openMenu(page, "Discovery 02");
  await page.getByRole("menuitem", { name: "Save to Watch later" }).click();
  await expect(page.getByText("Saved to Watch later")).toBeVisible();
  await openMenu(page, "Discovery 02");
  await expect(page.getByRole("menuitem", { name: "Remove from Watch later" })).toBeVisible();
  await page.keyboard.press("Escape");

  await openMenu(page, "Discovery 02");
  await page.getByRole("menuitem", { name: "Share" }).click();
  const share = page.getByRole("dialog", { name: "Share" });
  await expect(share.getByRole("textbox", { name: "Video link" })).toHaveValue(/\/watch\/[a-f0-9]{24}$/);
  await share.getByRole("button", { name: "Copy" }).click();
  await expect(page.getByText("Link copied")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/\/watch\/[a-f0-9]{24}$/);
  await page.keyboard.press("Escape");

  await openMenu(page, "Discovery 02");
  await page.getByRole("menuitem", { name: "Add to playlist" }).click();
  const dialog = page.getByRole("dialog", { name: "Add to playlist" });
  await dialog.getByRole("textbox", { name: "New playlist name" }).fill("Trips");
  await dialog.getByRole("button", { name: "Create" }).click();
  await expect(dialog.getByRole("checkbox", { name: /Trips/ })).toBeChecked();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  await openMenu(page, "Discovery 03");
  await page.getByRole("menuitem", { name: "Report" }).click();
  const report = page.getByRole("dialog", { name: "Report video" });
  await expect(report.getByRole("button", { name: "Send report" })).toBeDisabled();
  await report.getByRole("radio", { name: "Spam" }).check();
  await report.getByRole("button", { name: "Send report" }).click();
  await expect(page.getByText("Report sent")).toBeVisible();

  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Playlists" }).click();
  await page.getByRole("link", { name: /Trips/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Trips" })).toBeVisible();
  await expect(cards(page)).toHaveCount(1);
  await page.getByRole("button", { name: "More options" }).click();
  await page.getByRole("menuitem", { name: "Remove from playlist" }).click();
  await expect(page.getByText("This playlist is empty")).toBeVisible();

  await page.goto("/playlists");
  page.once("dialog", (confirm) => confirm.accept());
  await page.getByRole("button", { name: "Delete Trips" }).click();
  await expect(page.getByText("No playlists yet")).toBeVisible();
});

test("signed in: watched videos appear once, and the watch page suggests the same category", async ({ page }) => {
  await signIn(page, "eve@example.com", "Eve");
  await page.goto("/?category=travel");
  await page.getByRole("heading", { name: "Discovery 01" }).getByRole("link").click();
  await expect(page.getByRole("heading", { level: 1, name: "Discovery 01" })).toBeVisible();
  await expect(page.getByRole("complementary").getByRole("heading", { name: /^Discovery 0[23]$/ })).toHaveCount(2);

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Recently watched" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Discovery 01" })).toHaveCount(1);
  await expect(page.getByRole("button", { name: "For you" })).toHaveAttribute("aria-pressed", "true");
  for (const chip of ["Trending", "Popular", "Recently uploaded"]) {
    await page.getByRole("button", { name: chip }).click();
    await expect(cards(page).first()).toBeVisible();
  }
});
