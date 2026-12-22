import { expect, test } from "@playwright/test";
import { API, bearer, sampleClip, signIn, uploadByApi, watchForErrors } from "./helpers";

let problems: string[] = [];

test.beforeEach(({ page }) => {
  problems = [];
  watchForErrors(page, problems);
});

test.afterEach(() => expect(problems).toEqual([]));

/** A viewer reports watching for a while, as the player does: a start, then the time that passed. */
async function watchFor(page: import("@playwright/test").Page, headers: Record<string, string>, id: string, source: string) {
  await page.request.post(`${API}/videos/${id}/watch`, { headers, data: { position: 0, watched: 0, source } });
  await page.waitForTimeout(2200);
  const done = await page.request.post(`${API}/videos/${id}/watch`, { headers, data: { position: 2, watched: 2, source } });
  expect((await done.json()).data.counted).toBe(true);
}

test("channel page, Creator Studio dashboard, analytics, content, community and customization", async ({ page, browser }) => {
  test.setTimeout(240_000);

  // Rhea has a channel with two videos.
  await signIn(page, "rhea@example.com", "Rhea");
  const rhea = await bearer(page, "rhea@example.com");
  await page.request.patch(`${API}/users/me`, { headers: rhea, data: { channelname: "Rhea Reviews" } });
  const first = await uploadByApi(page, rhea, { videotitle: "Studio first" }, sampleClip(320, 240, 4));
  const second = await uploadByApi(page, rhea, { videotitle: "Studio second" }, sampleClip(320, 240, 4));
  const draft = await uploadByApi(page, rhea, { videotitle: "Studio draft", publish: false }, sampleClip(320, 240, 4));
  for (const video of [first, second, draft]) {
    await expect.poll(async () => (await (await page.request.get(`${API}/studio/videos/${video._id}`, { headers: rhea })).json()).data.processing.state, { timeout: 90_000 }).toBe("ready");
  }

  // Two viewers watch the first video, one from search and one from the home page.
  const viewer = await browser.newContext({ baseURL: "http://localhost:3100" });
  const fan = await viewer.newPage();
  watchForErrors(fan, problems);
  await signIn(fan, "sami@example.com", "Sami");
  const sami = await bearer(fan, "sami@example.com");
  await watchFor(fan, sami, first._id, "search");
  await watchFor(fan, rhea, first._id, "home");

  // Public channel page: banner, handle, counts, tabs that have content.
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==", "base64");
  await page.goto("/studio/customization");
  await page.getByLabel("Banner file").setInputFiles({ name: "banner.png", mimeType: "image/png", buffer: png });
  await expect(page.getByText("Banner updated")).toBeVisible();
  await page.getByLabel("Handle").fill("rhea_reviews");
  await page.getByLabel("Description").fill("Honest reviews of gadgets.");
  await page.getByLabel("Website link").fill("https://example.com/rhea");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Channel saved")).toBeVisible();

  await page.getByRole("link", { name: "View your channel" }).click();
  await expect(page.getByRole("heading", { name: "Rhea Reviews" })).toBeVisible();
  await expect(page.getByText("@rhea_reviews")).toBeVisible();
  await expect(page.getByText("2 videos")).toBeVisible();
  await expect(page.locator("img[src*='/uploads/banners/']")).toBeVisible();
  const tabs = page.getByRole("tablist", { name: "Channel" });
  await expect(tabs.getByRole("tab")).toHaveText(["Home", "Videos", "About"]);
  await expect(page.getByRole("region", { name: "Latest videos" })).toContainText("Studio first");
  await page.getByRole("tab", { name: "About" }).click();
  await expect(page.locator("p.whitespace-pre-wrap")).toHaveText("Honest reviews of gadgets.");
  await expect(page.getByRole("tabpanel").or(page.locator("main")).getByRole("link", { name: "website" }).last()).toHaveAttribute("href", "https://example.com/rhea");
  await expect(page.locator("dt", { hasText: "Total views" }).locator("xpath=following-sibling::dd[1]")).toHaveText("2");

  // Dashboard: real numbers for the recorded views.
  await page.goto("/studio");
  await expect(page.getByRole("heading", { name: "Channel dashboard" })).toBeVisible();
  const last28 = page.getByRole("region", { name: "Last 28 days" });
  await expect(last28.locator("dt", { hasText: /^Views$/ }).locator("xpath=..")).toContainText("2");
  await expect(page.getByRole("region", { name: "Your channel" }).locator("dt", { hasText: "Published videos" }).locator("xpath=..")).toContainText("2");
  await expect(page.getByText("Most watched:")).toContainText("Studio first");
  await expect(page.getByRole("img", { name: /Views per day: 2 in total over 28 days/ })).toBeVisible();

  // Analytics: sources and top videos come from the recorded views.
  await page.getByRole("link", { name: "Analytics" }).first().click();
  await expect(page.getByRole("heading", { name: "Channel analytics" })).toBeVisible();
  await expect(page.getByText("Search", { exact: true })).toBeVisible();
  await expect(page.getByText("Home and Explore")).toBeVisible();
  await expect(page.getByRole("region", { name: /Top videos/ }).or(page.locator("section", { hasText: "Top videos" })).getByText("Studio first")).toBeVisible();
  await page.getByRole("radio", { name: "Last 7 days" }).click();
  await expect(page.getByRole("img", { name: /Views: 2 in total over 7 days/ })).toBeVisible();
  await page.getByRole("tab", { name: "Watch time" }).click();
  await expect(page.getByRole("img", { name: /Watch time:/ })).toBeVisible();

  // Content: filters.
  await page.getByRole("link", { name: "Content" }).click();
  await expect(page.getByRole("tab", { name: "All (3)" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Drafts (1)" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Published (2)" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Scheduled (0)" })).toBeVisible();
  await page.getByRole("tab", { name: "Drafts (1)" }).click();
  await expect(page.getByRole("link", { name: "Studio draft" }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Studio first" })).toHaveCount(0);
  await page.getByRole("tab", { name: "All (3)" }).click();
  await page.getByLabel("Search your videos").fill("second");
  await expect(page.getByRole("link", { name: "Studio second" }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Studio first" })).toHaveCount(0);

  // A video's own page shows its performance.
  await page.getByRole("link", { name: "Studio second" }).first().click();
  await expect(page.getByRole("heading", { name: "Performance" })).toBeVisible();
  await expect(page.getByRole("img", { name: /Views: 0 in total over 28 days/ })).toBeVisible();

  // Community: a comment is reported and handled.
  await fan.request.post(`${API}/comments`, { headers: sami, data: { videoId: first._id, text: "Buy followers now" } });
  const comments = (await (await fan.request.get(`${API}/comments/${first._id}`)).json()).data.items;
  const other = await browser.newContext({ baseURL: "http://localhost:3100" });
  const watcher = await other.newPage();
  await signIn(watcher, "tara@example.com", "Tara");
  const tara = await bearer(watcher, "tara@example.com");
  await watcher.request.post(`${API}/comments/${comments[0]._id}/report`, { headers: tara, data: { reason: "spam" } });

  await page.goto("/studio/comments");
  await expect(page.getByText("Buy followers now")).toBeVisible();
  await page.getByRole("tab", { name: "Reported" }).click();
  await expect(page.getByText("Reported 1 time: Spam")).toBeVisible();
  await page.getByRole("button", { name: "Keep and dismiss reports" }).click();
  await expect(page.getByText("No reported comments")).toBeVisible();
  await page.getByRole("tab", { name: "Interactions" }).click();
  await expect(page.getByText("Sami commented on “Studio first”")).toBeVisible();
  await page.getByRole("tab", { name: "Comments" }).click();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Delete" }).first().click();
  await expect(page.getByText("Buy followers now")).toHaveCount(0);

  await viewer.close();
  await other.close();
});
