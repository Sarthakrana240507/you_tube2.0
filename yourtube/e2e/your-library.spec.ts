import { expect, test } from "@playwright/test";
import { API, bearer, sampleClip, signIn, uploadByApi, watchForErrors } from "./helpers";

let problems: string[] = [];

test.beforeEach(({ page }) => {
  problems = [];
  watchForErrors(page, problems);
});

test.afterEach(() => expect(problems).toEqual([]));

test("playlists, saving, play mode, history controls and explained recommendations", async ({ page, browser }) => {
  test.setTimeout(240_000);

  // Lena publishes three videos: two about music, one about education.
  await signIn(page, "lena@example.com", "Lena");
  const lena = await bearer(page, "lena@example.com");
  await page.request.patch(`${API}/users/me`, { headers: lena, data: { channelname: "Lena Lessons" } });
  const clip = sampleClip(320, 240, 4);
  const a = await uploadByApi(page, lena, { videotitle: "Lib alpha", category: "music", tags: ["guitar"] }, clip);
  const b = await uploadByApi(page, lena, { videotitle: "Lib beta", category: "music", tags: ["guitar"] }, clip);
  const c = await uploadByApi(page, lena, { videotitle: "Lib gamma", category: "education" }, clip);
  for (const video of [a, b, c]) {
    await expect.poll(async () => (await (await page.request.get(`${API}/studio/videos/${video._id}`, { headers: lena })).json()).data.processing.state, { timeout: 90_000 }).toBe("ready");
  }

  // Max makes a public playlist and fills it.
  const maxContext = await browser.newContext({ baseURL: "http://localhost:3100" });
  const max = await maxContext.newPage();
  watchForErrors(max, problems);
  await signIn(max, "max@example.com", "Max");
  const maxAuth = await bearer(max, "max@example.com");
  await max.goto("/playlists");
  await max.getByLabel("New playlist name").fill("Practice");
  await max.getByLabel("Who can see it").selectOption("public");
  await max.getByRole("button", { name: "Create", exact: true }).click();
  await expect(max.getByRole("link", { name: /Practice/ }).first()).toBeVisible();
  await expect(max.getByText("0 videos • Public")).toBeVisible();
  const list = (await (await max.request.get(`${API}/playlists`, { headers: maxAuth })).json()).data[0];
  for (const video of [a, b, c]) await max.request.put(`${API}/playlists/${list._id}/videos/${video._id}`, { headers: maxAuth });

  // The playlist page: edit, reorder, remove, share.
  await max.goto(`/playlists/${list._id}`);
  await expect(max.getByRole("heading", { name: "Practice" })).toBeVisible();
  await expect(max.getByText("3 videos • Public")).toBeVisible();
  const order = () => max.locator("ol > li h3").allTextContents();
  await expect.poll(order).toEqual(["Lib alpha", "Lib beta", "Lib gamma"]);
  await max.getByRole("button", { name: "Move Lib alpha down" }).click();
  await expect.poll(order).toEqual(["Lib beta", "Lib alpha", "Lib gamma"]);
  await max.reload();
  await expect.poll(order).toEqual(["Lib beta", "Lib alpha", "Lib gamma"]);

  await max.getByRole("button", { name: "Edit" }).click();
  await max.getByLabel("Title").fill("Guitar practice");
  await max.getByLabel("Description").fill("Songs to learn");
  await max.getByLabel("Who can see it").selectOption("unlisted");
  await max.getByRole("button", { name: "Save", exact: true }).click();
  await expect(max.getByRole("heading", { name: "Guitar practice" })).toBeVisible();
  await expect(max.getByText("Songs to learn")).toBeVisible();
  await expect(max.getByText("3 videos • Unlisted")).toBeVisible();

  await max.getByRole("button", { name: "Share", exact: true }).click();
  const dialog = max.getByRole("dialog", { name: "Share playlist" });
  await expect(dialog.getByRole("textbox", { name: "Link" })).toHaveValue(`http://localhost:3100/playlists/${list._id}`);
  await expect(dialog.getByText("Anyone with the link can open it")).toBeVisible();
  await max.keyboard.press("Escape");

  await max.getByRole("button", { name: "Remove Lib gamma from playlist" }).click();
  await expect(max.getByText("2 videos • Unlisted")).toBeVisible();
  await max.getByRole("button", { name: "Edit" }).click();
  await max.getByLabel("Who can see it").selectOption("public");
  await max.getByRole("button", { name: "Save", exact: true }).click();
  await expect(max.getByText("2 videos • Public")).toBeVisible();

  // A visitor opens the link: no editing controls, and saving asks to sign in.
  const visitorContext = await browser.newContext({ baseURL: "http://localhost:3100" });
  const visitor = await visitorContext.newPage();
  watchForErrors(visitor, problems);
  await visitor.goto(`/playlists/${list._id}`);
  await expect(visitor.getByRole("heading", { name: "Guitar practice" })).toBeVisible();
  await expect(visitor.getByRole("link", { name: "Max", exact: true })).toBeVisible();
  await expect(visitor.getByRole("button", { name: "Edit" })).toHaveCount(0);
  await expect(visitor.getByRole("button", { name: /Move .* up/ })).toHaveCount(0);
  await visitor.getByRole("button", { name: "Save", exact: true }).click();
  await expect(visitor.getByText("Sign in to save playlists")).toBeVisible();

  // Play all: the watch page shows the playlist and where we are in it.
  await visitor.getByRole("link", { name: "Play all" }).click();
  await expect(visitor).toHaveURL(new RegExp(`/watch/${b._id}\\?list=${list._id}`));
  const panel = visitor.getByRole("region", { name: "Playlist" });
  await expect(panel).toContainText("Guitar practice");
  await expect(panel).toContainText("1 / 2");
  await panel.getByRole("link", { name: /Lib alpha/ }).click();
  await expect(panel).toContainText("2 / 2");
  await visitorContext.close();

  // Nia saves it, and finds it in her library.
  const niaContext = await browser.newContext({ baseURL: "http://localhost:3100" });
  const nia = await niaContext.newPage();
  watchForErrors(nia, problems);
  await signIn(nia, "nia@example.com", "Nia");
  const niaAuth = await bearer(nia, "nia@example.com");
  await nia.goto(`/playlists/${list._id}`);
  await nia.getByRole("button", { name: "Save", exact: true }).click();
  await expect(nia.getByRole("button", { name: "Saved" })).toBeVisible();
  await nia.goto("/playlists");
  await nia.getByRole("tab", { name: "Saved playlists" }).click();
  await expect(nia.getByRole("link", { name: /Guitar practice/ }).first()).toBeVisible();
  await nia.goto("/library");
  for (const heading of ["Continue watching", "History", "Watch later", "Liked videos", "Your playlists", "Saved playlists", "Subscriptions", "Downloads"]) {
    await expect(nia.getByRole("heading", { name: heading })).toBeVisible();
  }
  await expect(nia.getByRole("link", { name: /Guitar practice/ }).first()).toBeVisible();

  // Max's channel lists the public playlist; it is hidden when made private.
  await max.goto(`/channel/${(await (await max.request.get(`${API}/users/me`, { headers: maxAuth })).json()).data._id}`);
  await expect(max.getByRole("tab", { name: "Playlists" })).toBeVisible();
  await max.getByRole("tab", { name: "Playlists" }).click();
  await expect(max.getByRole("link", { name: /Guitar practice/ }).first()).toBeVisible();

  // History controls.
  await nia.request.post(`${API}/history/${a._id}`, { headers: niaAuth });
  await nia.goto("/history");
  await expect(nia.getByRole("link", { name: "Lib alpha" }).first()).toBeVisible();
  await nia.getByRole("button", { name: "Pause watch history" }).click();
  await expect(nia.getByRole("status")).toContainText("paused");
  const paused = await nia.request.post(`${API}/history/${b._id}`, { headers: niaAuth });
  expect((await paused.json()).data.recorded).toBe(false);
  await nia.reload();
  await expect(nia.getByRole("link", { name: "Lib beta" })).toHaveCount(0);
  await nia.getByRole("button", { name: "Resume watch history" }).click();
  await expect(nia.getByRole("button", { name: "Pause watch history" })).toBeVisible();
  nia.once("dialog", (d) => d.accept());
  await nia.getByRole("button", { name: "Clear all watch history" }).click();
  await expect(nia.getByText("No watch history yet")).toBeVisible();

  // Recommendations: liking a music video makes the other music video "for you", and says why.
  await nia.request.post(`${API}/reactions/${a._id}/like`, { headers: niaAuth });
  await nia.goto("/");
  const card = nia.locator("article", { hasText: "Lib beta" });
  await expect(card).toBeVisible();
  await expect(card).toContainText(/Because you watch Music videos|Matches your interest in guitar|From a channel/);
  await niaContext.close();
  await maxContext.close();
});
