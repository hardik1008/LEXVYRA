import { createHmac } from "node:crypto";
import { expect, test } from "@playwright/test";

/** RFC 6238 TOTP (SHA-1, 30 s, 6 digits) so the test acts as an authenticator app. */
function totp(base32: string, at = Date.now()) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const c of base32.replace(/=+$/, "").toUpperCase()) bits += alphabet.indexOf(c).toString(2).padStart(5, "0");
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const h = createHmac("sha1", key).update(counter).digest();
  const o = h[h.length - 1] & 0xf;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

/**
 * Evidence engine, search, governance, spend and two-step verification
 * against a real server and database (no email, no AI provider configured).
 */
test("evidence, search, governance, spend and MFA", async ({ page, baseURL }) => {
  const B = baseURL!;
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const t = Date.now();
  const email = `mfa.${t}@example.test`, password = "correct horse battery";
  const word = `zircon${t}`;

  await page.goto(B + "/sign-up");
  await page.getByLabel("Full name").fill("Morgan Lee");
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL("**/welcome");
  await page.getByLabel("Organisation name").fill("Halcyon Group");
  await page.getByRole("button", { name: "Create organisation" }).click();
  await page.waitForURL("**/onboarding");

  // — upload a contract: text is extracted into citable passages
  const contract = `SERVICES AGREEMENT\n\n1.1 The Supplier shall provide the ${word} services.\n\n9.2 Liability is capped at twelve months of fees.`;
  await page.goto(B + "/vault/upload");
  await page.getByLabel("File", { exact: true }).setInputFiles({ name: "msa.txt", mimeType: "text/plain", buffer: Buffer.from(contract) });
  await page.getByLabel("Confidentiality").selectOption("INTERNAL");
  await page.getByRole("button", { name: "Upload and verify" }).click();
  await page.waitForURL(/\/vault\/[0-9a-f-]{36}$/);
  const docUrl = page.url();
  await expect(page.getByRole("heading", { name: "Text & evidence" })).toBeVisible();
  await expect(page.getByText(/3 passages · \d+ characters · parser utf8/)).toBeVisible();
  await expect(page.locator("#P2")).toContainText("Clause 1.1");
  // Owners hold no reviews.run permission, so no review form is offered.
  await expect(page.getByRole("heading", { name: "Playbook reviews" })).toHaveCount(0);

  // — global search reaches into document text
  await page.goto(B + `/search?q=${word}`);
  await expect(page.getByRole("heading", { name: /In document text \(1\)/ })).toBeVisible();
  await page.getByRole("link", { name: new RegExp(`P2 .*clause 1.1`) }).click();
  await expect(page).toHaveURL(new RegExp(`${docUrl.split("/").pop()}#P2$`));

  // — governance on an entity
  await page.goto(B + "/entities");
  await page.getByRole("button", { name: "Add entity" }).click();
  await page.getByLabel("Legal name").fill("Halcyon Holdings Ltd");
  await page.getByLabel("Jurisdiction of incorporation").selectOption({ index: 1 });
  await page.getByRole("button", { name: /Add entity|Save entity|Create entity/ }).last().click();
  await page.getByRole("link", { name: "Halcyon Holdings Ltd" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Jordan Ellis");
  await page.getByRole("button", { name: "Add officer" }).click();
  await expect(page.getByText("Jordan Ellis")).toBeVisible();
  await page.getByLabel("Title").fill("Approval of annual accounts");
  await page.getByLabel("Date", { exact: true }).fill("2026-06-30");
  await page.getByRole("button", { name: "Add record" }).click();
  await expect(page.getByText("Approval of annual accounts")).toBeVisible();

  // — spend and delegation pages render for the owner (read-only spend)
  await page.goto(B + "/spend");
  await expect(page.getByText("No invoices recorded")).toBeVisible();
  await expect(page.getByRole("button", { name: "Record invoice" })).toHaveCount(0);
  await page.goto(B + "/approvals/delegations");
  await expect(page.getByRole("heading", { name: "Delegations" })).toBeVisible();

  // — turn on two-step verification
  await page.goto(B + "/settings/security");
  await page.getByLabel("Confirm your password").fill(password);
  await page.getByRole("button", { name: "Set up authenticator app" }).click();
  const key = (await page.locator(".select-all").innerText()).replace(/\s+/g, "");
  expect(key).toMatch(/^[A-Z2-7]{16,}$/);
  await page.getByLabel("Code from your app").fill(totp(key));
  await page.getByRole("button", { name: "Verify and turn on" }).click();
  await expect(page.getByText("Two-step verification is on")).toBeVisible();
  const backup = (await page.locator("ul.font-mono li").first().innerText()).trim();
  expect(backup.length).toBeGreaterThan(5);

  // — signing in again requires the second factor; a wrong code is refused
  await page.context().clearCookies();
  await page.goto(B + "/sign-in");
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/two-factor/);
  await page.getByLabel("Authentication code").fill("000000");
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page.locator("form p[role=alert]")).toContainText("not valid");
  await page.getByRole("button", { name: "Use a backup code instead" }).click();
  await page.getByLabel("Backup code").fill(backup);
  await page.getByRole("button", { name: "Verify" }).click();
  await page.waitForURL("**/home");
  // The used backup code no longer works.
  await page.context().clearCookies();
  await page.goto(B + "/sign-in");
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/two-factor/);
  await page.getByRole("button", { name: "Use a backup code instead" }).click();
  await page.getByLabel("Backup code").fill(backup);
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page.locator("form p[role=alert]")).toContainText("already used");
  await page.getByRole("button", { name: "Use your authenticator app" }).click();
  await page.getByLabel("Authentication code").fill(totp(key, Date.now() + 30_000));
  await page.getByRole("button", { name: "Verify" }).click();
  await page.waitForURL("**/home");

  expect(errors).toEqual([]);
});
