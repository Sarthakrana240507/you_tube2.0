import { expect, test } from "@playwright/test";
import { API, bearer, signIn, tinyClip, watchForErrors } from "./helpers";

let problems: string[] = [];

test.beforeEach(({ page }) => {
  problems = [];
  watchForErrors(page, problems);
});

test.afterEach(() => expect(problems).toEqual([]));

test("draft, edit, thumbnail, publish, hide, schedule and delete", async ({ page, browser }) => {
  test.setTimeout(150_000);
  await signIn(page, "mira@example.com", "Mira");
  await page.request.patch(`${API}/users/me`, { headers: await bearer(page, "mira@example.com"), data: { channelname: "Mira Makes" } });

  // A viewer who is not signed in, to check what others can see.
  const visitorContext = await browser.newContext({ baseURL: "http://localhost:3100" });
  const visitor = await visitorContext.newPage();
  const seen = async (title: string) => {
    const data = (await (await visitor.request.get(`${API}/videos?q=${encodeURIComponent(title)}`)).json()).data;
    return data.total as number;
  };

  await page.goto("/");
  await page.goto("/studio/content");
  await page.reload(); // picks up the new channel
  await page.getByRole("button", { name: "New video" }).click();

  // A chosen file can be dropped again before anything is sent.
  await page.getByLabel("Video file").setInputFiles(tinyClip());
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByText("Drag and drop a video")).toBeVisible();

  await page.getByLabel("Video file").setInputFiles({ name: "notes.mp4", mimeType: "video/mp4", buffer: Buffer.from("not a video at all") });
  await page.getByRole("button", { name: "Upload", exact: true }).click();
  // The wording depends on who refuses it: this server, or the cloud store when one is configured.
  await expect(page.getByRole("alert").filter({ hasText: /not a video|unsupported video/i })).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  problems = problems.filter((text) => !/\b(400|415)\b/.test(text));

  await page.getByLabel("Video file").setInputFiles(tinyClip());
  await page.getByLabel("Title (required)").fill("Secret draft");
  await page.getByLabel("After processing").selectOption("draft");
  await page.getByRole("button", { name: "Upload", exact: true }).click();
  await expect(page.getByText("Draft", { exact: true })).toBeVisible({ timeout: 60_000 });
  expect(await seen("Secret draft")).toBe(0);

  await page.getByRole("link", { name: "Edit Secret draft" }).click();
  await page.getByLabel("Title", { exact: true }).fill("Launch day");
  await page.getByLabel("Tags").fill("news, launch");
  await page.getByLabel("Category").selectOption("technology");
  await page.getByLabel("Publication").selectOption("published");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("status")).toHaveText("Public");
  expect(await seen("Launch day")).toBe(1);

  await page.getByLabel("Thumbnail image").setInputFiles({
    name: "cover.png",
    mimeType: "image/png",
    buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==", "base64"),
  });
  await expect(page.getByRole("button", { name: "Use automatic one" })).toBeVisible();

  const watchUrl = page.url().replace("/studio/", "/watch/");
  await visitor.goto(watchUrl);
  await expect(visitor.getByRole("heading", { level: 1, name: "Launch day" })).toBeVisible();
  // The processed stream really plays.
  await expect
    .poll(() => visitor.locator("video[aria-label='Launch day']").evaluate((v: HTMLVideoElement) => v.readyState))
    .toBeGreaterThanOrEqual(2);
  await expect(visitor.getByRole("link", { name: "#launch" })).toBeVisible();

  await page.getByLabel("Allow comments").uncheck();
  await page.getByLabel("Visibility").selectOption("private");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("status")).toHaveText("Private");
  expect(await seen("Launch day")).toBe(0);
  await visitor.reload();
  await expect(visitor.getByText("Video not found")).toBeVisible();

  await page.getByLabel("Visibility").selectOption("public");
  await page.getByLabel("Publication").selectOption("scheduled");
  await page.getByLabel("Publish at").fill("2099-01-01T10:00");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("status")).toContainText("Scheduled for");
  expect(await seen("Launch day")).toBe(0);

  await page.getByLabel("Publication").selectOption("published");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("status")).toHaveText("Public");
  await visitor.reload();
  await expect(visitor.getByText("The creator has turned off new comments.")).toBeVisible();
  await visitorContext.close();

  page.once("dialog", (confirm) => confirm.accept());
  await page.getByRole("button", { name: "Delete video" }).click();
  await expect(page).toHaveURL(/\/studio\/content$/);
  await expect(page.getByText("No videos yet")).toBeVisible();
});
