import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, type Page } from "@playwright/test";

export const API = "http://localhost:5055/api";
export const PASSWORD = "correct-horse-9";
const OUTBOX = path.join(os.tmpdir(), "yourtube-e2e-outbox.jsonl");

/** The link in the newest e-mail sent to an address (the test server writes mail to a file). */
export async function mailedLink(email: string) {
  let link = "";
  await expect
    .poll(() => {
      const mails = fs.existsSync(OUTBOX)
        ? fs.readFileSync(OUTBOX, "utf8").trim().split("\n").map((line) => JSON.parse(line))
        : [];
      const html: string = mails.filter((m) => m.to === email).at(-1)?.html ?? "";
      link = /href="([^"]+token=[^"]+)"/.exec(html)?.[1] ?? "";
      return link;
    })
    .not.toBe("");
  return link;
}

/** Signs the browser in without going through the forms, creating the account if needed. */
export async function signIn(page: Page, email: string, name: string) {
  const post = (url: string, data: object) => page.request.post(`/api/auth/${url}`, { data });
  let response = await post("login", { email, password: PASSWORD });
  if (!response.ok()) {
    await post("register", { name, email, password: PASSWORD });
    await post("verify-email", { token: new URL(await mailedLink(email)).searchParams.get("token") });
    response = await post("login", { email, password: PASSWORD });
  }
  const { user } = (await response.json()).data;
  await page.addInitScript((value) => {
    // Once only, so that signing out stays signed out.
    if (!sessionStorage.getItem("seeded")) {
      sessionStorage.setItem("seeded", "1");
      localStorage.setItem("user", value);
    }
  }, JSON.stringify(user));
  return user;
}

export function watchForErrors(page: Page, problems: string[]) {
  page.on("pageerror", (error) => problems.push(`page error: ${error.message}`));
  page.on("console", (message) => {
    const text = message.text();
    // React reports rendering mistakes (keys, hydration, hook order) as console errors.
    if (message.type() === "error" && !/Failed to load resource|peerjs|PeerJS/i.test(text)) problems.push(text);
  });
}

/** A real one-second video, small enough to be processed quickly. */
export function tinyClip() {
  const file = path.join(os.tmpdir(), "yourtube-e2e-clip.mp4");
  if (!fs.existsSync(file)) {
    execFileSync("ffmpeg", [
      "-y", "-loglevel", "error",
      "-f", "lavfi", "-i", "testsrc=size=320x240:rate=24:duration=1",
      "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", file,
    ]);
  }
  return file;
}

/** A real video of the given size and length, made once and reused. */
export function sampleClip(width: number, height: number, seconds: number) {
  const file = path.join(os.tmpdir(), `yourtube-e2e-${width}x${height}-${seconds}s.mp4`);
  if (!fs.existsSync(file)) {
    execFileSync("ffmpeg", [
      "-y", "-loglevel", "error",
      "-f", "lavfi", "-i", `testsrc=size=${width}x${height}:rate=24:duration=${seconds}`,
      "-f", "lavfi", "-i", `sine=frequency=440:duration=${seconds}`,
      "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", file,
    ]);
  }
  return file;
}

/** An access token for API calls made by a test. */
export async function bearer(page: Page, email: string) {
  const login = await page.request.post("/api/auth/login", { data: { email, password: PASSWORD } });
  return { Authorization: `Bearer ${(await login.json()).data.accessToken}` };
}

/** Uploads and publishes through the API, as the website does. */
export async function uploadByApi(page: Page, headers: Record<string, string>, details: Record<string, unknown>, file = tinyClip()) {
  const buffer = fs.readFileSync(file);
  const announced = await page.request.post(`${API}/uploads`, {
    headers,
    data: { fileName: "clip.mp4", size: buffer.length, publish: true, ...details },
  });
  const session = (await announced.json()).data;
  await page.request.post(`${API}${session.target.url}`, {
    headers,
    multipart: { file: { name: "clip.mp4", mimeType: "video/mp4", buffer } },
  });
  const done = await page.request.post(`${API}/uploads/${session.uploadId}/complete`, { headers });
  expect(done.status()).toBe(201);
  return (await done.json()).data;
}
