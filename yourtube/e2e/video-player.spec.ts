import { expect, test, type Page } from "@playwright/test";
import { API, bearer, sampleClip, signIn, uploadByApi, watchForErrors } from "./helpers";

let problems: string[] = [];

test.beforeEach(({ page }) => {
  problems = [];
  watchForErrors(page, problems);
});

test.afterEach(() => expect(problems).toEqual([]));

const player = (page: Page) => page.locator("video").first();
const state = (page: Page) =>
  player(page).evaluate((v: HTMLVideoElement) => ({ paused: v.paused, muted: v.muted, rate: v.playbackRate, time: v.currentTime }));
const views = async (page: Page, id: string) => (await (await page.request.get(`${API}/videos/${id}`)).json()).data.views as number;

test("controls, shortcuts, subtitles, subscriptions, honest view counting, resume and recovery", async ({ page }) => {
  test.setTimeout(240_000);

  // A creator publishes a 12 second 720p video with subtitles.
  await signIn(page, "pia@example.com", "Pia");
  const creator = await bearer(page, "pia@example.com");
  await page.request.patch(`${API}/users/me`, { headers: creator, data: { channelname: "Pia Plays" } });
  const made = await uploadByApi(page, creator, { videotitle: "Player test", tags: ["guitar"] }, sampleClip(1280, 720, 12));
  await expect.poll(async () => (await (await page.request.get(`${API}/studio/videos/${made._id}`, { headers: creator })).json()).data.processing.state, { timeout: 90_000 }).toBe("ready");
  const caption = await page.request.post(`${API}/videos/${made._id}/captions`, {
    headers: creator,
    multipart: { language: "en", label: "English", file: { name: "en.vtt", mimeType: "text/vtt", buffer: Buffer.from("WEBVTT\n\n00:00:00.000 --> 00:00:10.000\nHello there\n") } },
  });
  expect(caption.status()).toBe(201);
  // Another signed-in viewer, in the same browser, so that signing in again is not needed.
  await page.context().clearCookies();
  await signIn(page, "rob@example.com", "Rob");

  await page.goto(`/watch/${made._id}`);
  await expect(page.getByRole("heading", { level: 1, name: "Player test" })).toBeVisible();
  await expect.poll(async () => (await state(page)).time, { timeout: 30_000 }).toBeGreaterThan(0.3);

  // Speeds: all eight, and the choice is applied.
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("menuitem", { name: /Playback speed/ }).click();
  await expect(page.getByRole("menuitemradio")).toHaveText(["0.25x", "0.5x", "0.75x", "Normal", "1.25x", "1.5x", "1.75x", "2x"]);
  await page.getByRole("menuitemradio", { name: "1.5x" }).click();
  expect((await state(page)).rate).toBe(1.5);

  // Quality: only what the stream has (a 720p source has no 1080p), and picking one works.
  await page.getByRole("menuitem", { name: /Quality/ }).click();
  await expect(page.getByRole("menuitemradio")).toHaveText(["Auto", "720p", "480p", "360p"]);
  await page.getByRole("menuitemradio", { name: "360p" }).click();
  await expect(page.getByRole("menuitem", { name: /Quality/ })).toContainText("360p");

  // Subtitles.
  await page.getByRole("menuitem", { name: /Subtitles/ }).click();
  await page.getByRole("menuitemradio", { name: "English" }).click();
  await expect.poll(() => player(page).evaluate((v: HTMLVideoElement) => Array.from(v.textTracks).map((t) => t.mode))).toEqual(["showing"]);
  await page.getByRole("menuitem", { name: /Keyboard shortcuts/ }).click();
  await expect(page.getByText("Picture in picture")).toBeVisible();
  await page.keyboard.press("Escape");

  // Keyboard shortcuts.
  await page.locator("body").click({ position: { x: 5, y: 300 } });
  await page.keyboard.press("k");
  await expect.poll(async () => (await state(page)).paused).toBe(true);
  await page.keyboard.press("k");
  await expect.poll(async () => (await state(page)).paused).toBe(false);
  await page.keyboard.press("m");
  expect((await state(page)).muted).toBe(true);
  await page.keyboard.press("m");
  await page.keyboard.press("k");
  const before = (await state(page)).time;
  await page.keyboard.press("ArrowRight");
  expect((await state(page)).time).toBeGreaterThanOrEqual(before + 4.9);
  await page.keyboard.press("c");
  await expect.poll(() => player(page).evaluate((v: HTMLVideoElement) => v.textTracks[0].mode)).toBe("disabled");
  await page.keyboard.press("t");
  await expect(page.getByRole("button", { name: "Theater mode" })).toHaveAttribute("aria-pressed", "true");
  expect((await state(page)).time).toBeGreaterThan(0); // the video was not restarted
  await page.keyboard.press("t");
  await expect(page.getByRole("button", { name: "Theater mode" })).toHaveAttribute("aria-pressed", "false");
  // Typing in a field does not trigger shortcuts.
  await page.getByPlaceholder("Search").fill("kkk mmm");
  expect((await state(page)).paused).toBe(true);
  await page.getByPlaceholder("Search").fill("");

  // Subscribe.
  await page.getByRole("button", { name: "Subscribe", exact: true }).click();
  await expect(page.getByRole("button", { name: "Subscribed" })).toBeVisible();
  await expect(page.getByText("1 subscriber")).toBeVisible();

  // Start from a clean history, so that the video begins at 0:00. Leaving the page first lets
  // it send its last report.
  await page.goto("/explore");
  await page.waitForTimeout(500);
  const rob = await bearer(page, "rob@example.com");
  for (const entry of (await (await page.request.get(`${API}/history`, { headers: rob })).json()).data) {
    await page.request.delete(`${API}/history/${entry._id}`, { headers: rob });
  }

  // A reload and a first minute of watching are not views; real watching is, once.
  await page.evaluate(() => localStorage.setItem("yt:speed", "1")); // the speed choice is remembered
  await page.goto(`/watch/${made._id}`);
  await page.goto(`/watch/${made._id}`);
  expect(await views(page, made._id)).toBe(0);
  await expect.poll(async () => (await state(page)).time, { timeout: 30_000 }).toBeGreaterThan(0.3);
  await page.waitForTimeout(7500);
  await page.keyboard.press("k"); // pause: reports to the server
  await expect.poll(() => views(page, made._id), { timeout: 15_000 }).toBe(1);
  const stoppedAt = (await state(page)).time;
  expect(stoppedAt).toBeGreaterThan(6);

  // Watching again the same day adds nothing; the video continues where it stopped.
  await page.goto(`/watch/${made._id}`);
  await expect(page.getByText(/Continuing from 0:0\d/)).toBeVisible();
  await expect.poll(async () => (await state(page)).time, { timeout: 30_000 }).toBeGreaterThan(stoppedAt - 1.5);
  await page.waitForTimeout(2500);
  await page.keyboard.press("k");
  await page.waitForTimeout(1000);
  expect(await views(page, made._id)).toBe(1);

  // The home page offers it under "Continue watching", with its progress.
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Continue watching" })).toBeVisible();
  await expect(page.getByRole("progressbar", { name: "Watched" })).toBeVisible();

  // The creator sees the watch time.
  await page.context().clearCookies();
  await signIn(page, "pia@example.com", "Pia");
  await page.goto(`/studio/${made._id}`);
  await expect(page.getByText("Watch time").locator("xpath=following-sibling::dd").first()).not.toHaveText("0 s");

  // A broken stream shows a message and can be retried.
  await page.context().clearCookies();
  await signIn(page, "rob@example.com", "Rob");
  await page.route("**/master.m3u8", (route) => route.fulfill({ status: 503, body: "down" }));
  await page.goto(`/watch/${made._id}`);
  await expect(page.getByRole("alert").filter({ hasText: /connection was lost|could not be played/ })).toBeVisible({ timeout: 60_000 });
  problems = [];
  await page.unroute("**/master.m3u8");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect.poll(async () => (await state(page)).time, { timeout: 30_000 }).toBeGreaterThan(0.3);
});
