import { expect, test, type Browser, type Page } from "@playwright/test";
import { API, bearer, signIn, uploadByApi, watchForErrors } from "./helpers";

let problems: string[] = [];

test.beforeEach(({ page }) => {
  problems = [];
  watchForErrors(page, problems);
});

test.afterEach(() => expect(problems).toEqual([]));

const thread = (page: Page, text: string) => page.locator("[data-comment-id]").filter({ has: page.locator("p.break-words", { hasText: text }) }).last(); // the innermost one, not the threads around it
const actions = (page: Page, text: string) => thread(page, text).getByRole("button", { name: "Comment actions" }).first();

/** A second signed-in person in their own browser window. */
async function person(browser: Browser, email: string, name: string) {
  const context = await browser.newContext({ baseURL: "http://localhost:3100" });
  const page = await context.newPage();
  watchForErrors(page, problems);
  await signIn(page, email, name);
  return { page, context };
}

test("comments, replies, sorting, pinning, reporting, hiding, and sharing", async ({ page, browser }) => {
  test.setTimeout(180_000);

  // Cora publishes a video.
  await signIn(page, "cora@example.com", "Cora");
  const creator = await bearer(page, "cora@example.com");
  await page.request.patch(`${API}/users/me`, { headers: creator, data: { channelname: "Cora Codes" } });
  const made = await uploadByApi(page, creator, { videotitle: "Social test" });
  await expect.poll(async () => (await (await page.request.get(`${API}/studio/videos/${made._id}`, { headers: creator })).json()).data.processing.state, { timeout: 90_000 }).toBe("ready");

  // Dan comments, and Cora answers him.
  const dan = await person(browser, "dan@example.com", "Dan");
  await dan.page.goto(`/watch/${made._id}`);
  await dan.page.getByRole("textbox", { name: "Add a comment" }).fill("Dan says hello");
  await dan.page.getByRole("button", { name: "Comment", exact: true }).click();
  await expect(thread(dan.page, "Dan says hello")).toBeVisible();
  await dan.page.getByRole("textbox", { name: "Add a comment" }).fill("Dan second thought");
  await dan.page.getByRole("button", { name: "Comment", exact: true }).click();
  await expect(dan.page.getByRole("heading", { name: "2 Comments" })).toBeVisible();

  await page.goto(`/watch/${made._id}`);
  await expect(page.getByRole("heading", { name: "2 Comments" })).toBeVisible();

  // Reply, nested reply, edit, and the counts.
  await thread(page, "Dan says hello").getByRole("button", { name: "Reply", exact: true }).first().click();
  await page.getByRole("textbox", { name: "Add a reply" }).fill("Welcome Dan");
  await page.getByRole("button", { name: "Post reply" }).click();
  await expect(thread(page, "Welcome Dan")).toBeVisible();
  await expect(thread(page, "Welcome Dan")).toContainText("Creator");
  await expect(page.getByRole("heading", { name: "3 Comments" })).toBeVisible();

  await thread(page, "Welcome Dan").getByRole("button", { name: "Reply", exact: true }).first().click();
  await page.getByRole("textbox", { name: "Add a reply" }).fill("Nested answer");
  await page.getByRole("button", { name: "Post reply" }).click();
  await expect(thread(page, "Nested answer")).toBeVisible();

  await actions(page, "Nested answer").click();
  await page.getByRole("menuitem", { name: "Edit" }).click();
  await page.getByRole("textbox", { name: "Edit your comment" }).fill("Nested answer fixed");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(thread(page, "Nested answer fixed")).toContainText("(edited)");

  // Replies are folded away until asked for, and load again on a fresh visit.
  await page.reload();
  await expect(page.getByRole("heading", { name: "4 Comments" })).toBeVisible();
  await expect(page.getByText("Welcome Dan")).toHaveCount(0);
  await page.getByRole("button", { name: "View 1 reply" }).click();
  await expect(thread(page, "Welcome Dan")).toBeVisible();

  // The creator pins the second comment, and it moves to the top.
  await actions(page, "Dan second thought").click();
  await page.getByRole("menuitem", { name: "Pin", exact: true }).click();
  await expect(page.getByText("Pinned by the creator")).toBeVisible();
  await expect(page.locator("section ul > li[data-comment-id]").first()).toContainText("Dan second thought");
  await page.getByRole("combobox", { name: "Sort comments" }).selectOption("newest");
  await expect(page.locator("section ul > li[data-comment-id]").first()).toContainText("Dan second thought");

  // A viewer reports a comment; the author cannot report his own.
  await dan.page.reload();
  await dan.page.getByRole("button", { name: "View 1 reply" }).click();
  await actions(dan.page, "Welcome Dan").click();
  await dan.page.getByRole("menuitem", { name: "Report" }).click();
  await dan.page.getByRole("radio", { name: "Spam" }).check();
  await dan.page.getByRole("button", { name: "Send report" }).click();
  await expect(dan.page.getByText("Report sent. Thank you.")).toBeVisible();
  await actions(dan.page, "Dan second thought").click();
  await expect(dan.page.getByRole("menuitem", { name: "Report" })).toHaveCount(0);
  await expect(dan.page.getByRole("menuitem", { name: "Delete" })).toBeVisible();
  await dan.page.keyboard.press("Escape");

  // Likes are counted at once and survive a reload.
  const like = thread(dan.page, "Dan says hello").getByRole("button", { name: "Like comment" }).first();
  await like.click();
  await expect(like).toHaveText("1");
  await expect(like).toHaveAttribute("aria-pressed", "true");
  await dan.page.reload();
  await expect(thread(dan.page, "Dan says hello").getByRole("button", { name: "Like comment" }).first()).toHaveAttribute("aria-pressed", "true");

  // Sharing: the link, optionally at the moment being watched.
  await page.getByRole("button", { name: "Share", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Share" });
  await expect(dialog.getByRole("textbox", { name: "Video link" })).toHaveValue(`http://localhost:3100/watch/${made._id}`);
  await expect(dialog.getByRole("link", { name: "WhatsApp" })).toHaveAttribute("href", /wa\.me/);
  await page.keyboard.press("Escape");
  await page.goto(`/watch/${made._id}?t=1`);
  await expect(page.locator("video").first()).toBeVisible();
  await expect.poll(() => page.locator("video").first().evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: 20_000 }).toBeGreaterThanOrEqual(0.9);

  // Cora hides Dan: his comments disappear for everyone and he cannot comment again.
  await page.goto(`/watch/${made._id}`);
  page.once("dialog", (d) => d.accept());
  await actions(page, "Dan says hello").click();
  await page.getByRole("menuitem", { name: "Hide user from channel" }).click();
  await expect(page.getByText("Dan says hello")).toHaveCount(0);
  await page.goto("/studio/comments");
  await page.getByRole("tab", { name: "Settings" }).click();
  await expect(page.getByRole("button", { name: "Unhide Dan" })).toBeVisible();

  await dan.page.reload();
  await expect(dan.page.getByText("Dan says hello")).toHaveCount(0);
  await dan.page.getByRole("textbox", { name: "Add a comment" }).fill("Let me back in");
  await dan.page.getByRole("button", { name: "Comment", exact: true }).click();
  await expect(dan.page.getByText("You cannot comment on this channel's videos")).toBeVisible();

  await page.getByRole("button", { name: "Unhide Dan" }).click();
  await expect(page.getByRole("button", { name: "Unhide Dan" })).toHaveCount(0);
  await dan.context.close();
});

test("subscriptions, notifications in real time, and their settings", async ({ page, browser }) => {
  test.setTimeout(180_000);

  // Mara publishes; Noel watches her page.
  await signIn(page, "mara@example.com", "Mara");
  const maker = await bearer(page, "mara@example.com");
  await page.request.patch(`${API}/users/me`, { headers: maker, data: { channelname: "Mara Makes" } });
  const first = await uploadByApi(page, maker, { videotitle: "Mara first" });
  await expect.poll(async () => (await (await page.request.get(`${API}/studio/videos/${first._id}`, { headers: maker })).json()).data.processing.state, { timeout: 90_000 }).toBe("ready");

  const noel = await person(browser, "noel@example.com", "Noel");
  await noel.page.goto("/subscriptions");
  await expect(noel.page.getByText("No subscriptions yet")).toBeVisible();

  await page.goto("/");
  await expect(page.getByRole("button", { name: "Notifications", exact: true })).toBeVisible();

  // Noel subscribes to Mara and comments. Mara's page learns about both without reloading.
  await noel.page.goto(`/watch/${first._id}`);
  await noel.page.getByRole("button", { name: "Subscribe", exact: true }).click();
  await expect(noel.page.getByRole("button", { name: /Subscribed/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Notifications, 1 unread" })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("Noel subscribed to your channel").first()).toBeVisible();

  await noel.page.getByRole("textbox", { name: "Add a comment" }).fill("Nice one Mara");
  await noel.page.getByRole("button", { name: "Comment", exact: true }).click();
  await expect(page.getByRole("button", { name: "Notifications, 2 unread" })).toBeVisible({ timeout: 15_000 });

  // The list, mark as read, delete.
  await page.getByRole("button", { name: /^Notifications/ }).click();
  await expect(page.getByRole("menuitem", { name: /Noel commented on/ })).toBeVisible();
  await page.getByRole("button", { name: "Mark all as read" }).click();
  await expect(page.getByRole("button", { name: "Notifications", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");

  await page.goto("/notifications");
  await expect(page.getByRole("heading", { name: "Notifications" })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Noel subscribed to your channel" })).toHaveAttribute("data-unread", "false");
  await page.getByRole("listitem").filter({ hasText: "Noel subscribed to your channel" }).getByRole("button", { name: "Delete notification" }).click();
  await expect(page.getByText("Noel subscribed to your channel")).toHaveCount(0);

  // Mara switches off comment notifications; the next comment is silent.
  await page.getByRole("checkbox", { name: "Comments on my videos" }).uncheck();
  await expect.poll(async () => (await (await page.request.get(`${API}/notifications/preferences`, { headers: maker })).json()).data.comments).toBe(false);
  await noel.page.getByRole("textbox", { name: "Add a comment" }).fill("Second thought");
  await noel.page.getByRole("button", { name: "Comment", exact: true }).click();
  await expect(thread(noel.page, "Second thought")).toBeVisible();

  // A new video from Mara reaches Noel's page and his subscription feed.
  const second = await uploadByApi(page, maker, { videotitle: "Mara second" });
  await expect(noel.page.getByText("Mara Makes uploaded “Mara second”").first()).toBeVisible({ timeout: 90_000 });
  await noel.page.goto("/subscriptions");
  await expect(noel.page.getByRole("link", { name: /Mara second/ }).first()).toBeVisible();
  await noel.page.getByRole("tab", { name: /Channels/ }).click();
  await expect(noel.page.getByText("Mara Makes")).toBeVisible();
  await noel.page.getByRole("button", { name: "Unsubscribe from Mara Makes" }).click();
  await expect(noel.page.getByText("No subscriptions yet")).toBeVisible();
  expect(second._id).toBeTruthy();
  await noel.context.close();
});
