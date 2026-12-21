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
