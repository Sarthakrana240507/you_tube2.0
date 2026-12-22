import path from "node:path";
import { expect, test } from "@playwright/test";
import { API, signIn, watchForErrors } from "./helpers";

const VIDEO = path.join(__dirname, "../public/video/vdo.mp4");

let problems: string[] = [];

test.beforeEach(({ page }) => {
  problems = [];
  watchForErrors(page, problems);
});

test.afterEach(() => expect(problems).toEqual([]));

test.describe.configure({ mode: "serial" });

test("signed-out visitor: empty home, protected page, search", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("No videos yet")).toBeVisible();
  await page.goto("/history");
  await expect(page.getByText("Sign in required")).toBeVisible();
  await page.getByRole("main").getByRole("link", { name: "Sign in" }).click();
  await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeVisible();
  await page.getByRole("searchbox", { name: "Search" }).fill("nothing");
  await page.getByRole("button", { name: "Submit search" }).click();
  await expect(page.getByText("No results found")).toBeVisible();
});

test("theme choice persists after reload", async ({ page }) => {
  await page.goto("/");
  const html = page.locator("html");
  for (const [option, dark] of [["Dark", true], ["Light", false]] as const) {
    await page.getByRole("button", { name: "Change theme" }).click();
    await page.getByRole("menuitem", { name: option, exact: true }).click();
    await page.reload();
    if (dark) await expect(html).toHaveClass(/dark/);
    else await expect(html).not.toHaveClass(/dark/);
  }
});

test("create channel, upload, watch, react, save, comment, search, download, upgrade", async ({ page }) => {
  test.setTimeout(150_000);
  await signIn(page, "asha@example.com", "Asha");
  await page.goto("/");

  await expect(page.getByRole("button", { name: "Account menu" })).toBeVisible();
  await page.getByRole("button", { name: "Upload video" }).click();
  await page.getByLabel("Channel name").fill("Asha Codes");
  await page.getByRole("button", { name: "Create channel" }).last().click();
  await expect(page.getByRole("heading", { name: "Asha Codes" })).toBeVisible();

  await page.getByLabel("Video file").setInputFiles(VIDEO);
  await page.getByLabel("Title (required)").fill("My first tutorial");
  await page.getByLabel("Category").selectOption("education");
  await page.getByRole("button", { name: "Upload", exact: true }).click();
  // The upload leads to the video's edit page, which follows the processing.
  await expect(page).toHaveURL(/\/studio\/[a-f0-9]{24}$/);
  await expect(page.locator("p[role=status]")).toHaveText("Public", { timeout: 60_000 });
  await expect(page.getByText(/^Qualities: /)).toBeVisible();

  await page.getByRole("navigation", { name: "Creator Studio" }).getByRole("link", { name: "Your channel" }).click();
  await expect(page.getByRole("link", { name: "My first tutorial", exact: true }).last()).toBeVisible();
  await page.getByRole("tab", { name: "About" }).click();
  await expect(page.getByText("No description yet.")).toBeVisible();

  await page.goto("/");
  await page.getByRole("button", { name: "Gaming" }).click();
  await expect(page.getByText("No gaming videos yet")).toBeVisible();
  await page.getByRole("button", { name: "Education" }).click();
  await page.getByRole("heading", { name: "My first tutorial" }).getByRole("link").click();
  await expect(page.getByRole("heading", { level: 1, name: "My first tutorial" })).toBeVisible();
  // The uploaded file really decodes and plays.
  await expect
    .poll(() => page.locator("video[aria-label='My first tutorial']").first().evaluate((v: HTMLVideoElement) => v.readyState))
    .toBeGreaterThanOrEqual(2);

  const like = page.getByRole("button", { name: "Like", exact: true });
  const dislike = page.getByRole("button", { name: "Dislike", exact: true });
  await like.click();
  await expect(like).toHaveText("1");
  await page.reload();
  await expect(like).toHaveAttribute("aria-pressed", "true");
  await dislike.click();
  await expect(like).toHaveText("0");
  await expect(dislike).toHaveText("1");
  await like.click();
  await expect(like).toHaveText("1");

  await page.getByRole("button", { name: "Watch later" }).click();
  await expect(page.getByRole("button", { name: "Saved" })).toBeVisible();

  await page.getByRole("textbox", { name: "Add a comment" }).fill("Very clear explanation!");
  await page.getByRole("button", { name: "Comment", exact: true }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Very clear explanation!" })).toContainText("Asha");
  await page.getByRole("button", { name: "Like comment", exact: true }).click();
  await expect(page.getByRole("button", { name: "Like comment", exact: true })).toHaveText("1");

  const download = page.context().waitForEvent("page").catch(() => null);
  const file = page.waitForEvent("download", { timeout: 15_000 }).catch(() => null);
  await page.getByRole("button", { name: "Download", exact: true }).click();
  await expect(page.getByText("Download started")).toBeVisible();
  expect((await Promise.race([file, download])) !== null).toBe(true);
  for (const extra of page.context().pages()) if (extra !== page) await extra.close();
  await page.getByRole("button", { name: "Download", exact: true }).click();
  await expect(page.getByText("only download 1 video per day")).toBeVisible();

  for (const [route, action] of [["/watch-later", "Remove from Watch later"], ["/history", "Remove from watch history"], ["/liked", "Remove from liked videos"]]) {
    await page.goto(route);
    await expect(page.getByText("1 video", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "More options" }).click();
    await page.getByRole("menuitem", { name: action }).click();
    await expect(page.getByRole("button", { name: "More options" })).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole("button", { name: "More options" })).toHaveCount(0);
  }

  await page.goto("/downloads");
  await expect(page.getByRole("heading", { name: "My first tutorial" })).toBeVisible();

  await page.getByRole("searchbox", { name: "Search" }).fill("tutorial");
  await page.getByRole("button", { name: "Submit search" }).click();
  await expect(page.getByText("1 result", { exact: true })).toBeVisible();

  await page.goto("/premium");
  await expect(page.getByText("Online payment is not configured")).toBeVisible();
  await page.getByRole("button", { name: "Simulate payment (development)" }).nth(2).click();
  await expect(page.getByText("Gold plan activated")).toBeVisible();
});

test("phone layout: drawer navigation and no sideways scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await signIn(page, "asha@example.com", "Asha");
  const noOverflow = () =>
    expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await page.goto("/");
  await noOverflow();
  await page.getByRole("button", { name: "Toggle menu" }).click();
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Liked videos" }).click();
  await expect(page.getByRole("heading", { name: "Liked videos", exact: true })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main" })).toBeHidden();
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page.getByRole("searchbox", { name: "Search" }).fill("tutorial");
  await page.keyboard.press("Enter");
  await expect(page.getByText("1 result", { exact: true })).toBeVisible();
  await noOverflow();
  await page.getByRole("heading", { name: "My first tutorial" }).getByRole("link").click();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await noOverflow();
});

test("two users see each other online and the call screen opens", async ({ page, browser }) => {
  await signIn(page, "asha@example.com", "Asha");
  const otherContext = await browser.newContext({ baseURL: "http://localhost:3100" });
  const other = await otherContext.newPage();
  await signIn(other, "ben@example.com", "Ben");

  const videos = (await (await page.request.get(`${API}/videos`)).json()).data.items;
  await page.goto(`/watch/${videos[0]._id}`);
  await other.goto(`/watch/${videos[0]._id}`);
  await page.getByRole("button", { name: "Call Ben" }).click();
  await expect(page.getByRole("dialog", { name: "Video call" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Friend's call ID" })).not.toHaveValue("");
  await expect(page.getByRole("button", { name: "Start call" })).toBeEnabled();
  await otherContext.close();
});
