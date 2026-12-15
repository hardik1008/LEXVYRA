import { expect, test, type Browser } from "@playwright/test";

/**
 * Two-person journey against a real server and database: invitation, policy,
 * fail-closed routing, segregation of duties, knowledge verification, VYRA
 * without a provider, obligations, vault integrity and restricted access.
 */
test("legal team journey", async ({ browser, baseURL }) => {
  const B = baseURL!;
  const errors: string[] = [];
  const mk = async (b: Browser) => {
    const ctx = await b.newContext();
    const p = await ctx.newPage();
    p.on("pageerror", (e) => errors.push("pageerror: " + e.message));
    return p;
  };
  const t = Date.now();
  const owner = await mk(browser);
  const ownerEmail = `owner.${t}@example.test`, lawyerEmail = `lawyer.${t}@example.test`;
  // — owner signup
  await owner.goto(B + "/sign-up");
  await owner.getByLabel("Full name").fill("Avery Quinn");
  await owner.getByLabel("Work email").fill(ownerEmail);
  await owner.getByLabel("Password").fill("correct horse battery");
  await owner.getByRole("button", { name: "Create account" }).click();
  await owner.waitForURL("**/welcome");
  await owner.getByLabel("Organisation name").fill("Northwind Holdings");
  await owner.getByRole("button", { name: "Create organisation" }).click();
  await owner.waitForURL("**/onboarding");

  // — invite lawyer
  await owner.goto(B + "/settings/members");
  await owner.getByLabel("Email").fill(lawyerEmail);
  await owner.getByLabel("Role").first().selectOption("LAWYER");
  await owner.getByRole("button", { name: "Create invitation" }).click();
  const link = await owner.getByLabel("Invitation link").inputValue();

  // — policy
  await owner.goto(B + "/approvals/policies");
  await owner.getByLabel("Policy name").fill("High-value contract sign-off");
  await owner.getByRole("button", { name: "Add condition" }).click();
  await owner.getByLabel("Value").fill("10000");
  await owner.getByLabel("Role", { exact: true }).selectOption("LAWYER");
  await owner.getByRole("button", { name: "Create draft policy" }).click();
  await owner.getByRole("button", { name: "Activate draft" }).waitFor();
  owner.once("dialog", (d) => d.accept());
  await owner.getByRole("button", { name: "Activate draft" }).click();
  await owner.getByText("Active v1").waitFor();

  // — request
  await owner.goto(B + "/approvals/new");
  await owner.getByLabel("Title").fill("Sign MSA with Contoso");
  await owner.getByLabel(/Contract value/).fill("50000");
  await owner.getByRole("button", { name: "Submit for approval" }).click();
  const al = owner.locator("form p[role=alert]"); await al.waitFor();
  expect(await al.innerText()).toContain("Approval cannot be routed");
  // — lawyer accepts
  const lawyer = await mk(browser);
  await lawyer.goto(B + "/sign-up");
  await lawyer.getByLabel("Full name").fill("Robin Park");
  await lawyer.getByLabel("Work email").fill(lawyerEmail);
  await lawyer.getByLabel("Password").fill("correct horse battery");
  await lawyer.getByRole("button", { name: "Create account" }).click();
  await lawyer.waitForURL("**/welcome");
  await lawyer.goto(link);
  await lawyer.getByRole("button", { name: "Accept invitation" }).click();
  await lawyer.waitForURL(/\/(home|onboarding)/);

  await owner.getByRole("button", { name: "Submit for approval" }).click();
  await owner.waitForURL(/\/approvals\/[0-9a-f-]{36}$/);
  const reqUrl = owner.url();
  await expect(owner.getByRole("button", { name: "Approve" })).toHaveCount(0);

  // — knowledge
  await owner.goto(B + "/knowledge");
  await owner.getByRole("button", { name: "Add knowledge" }).click();
  await owner.getByLabel("Subject").fill("Fiscal year end");
  await owner.getByLabel("Statement").fill("Northwind's fiscal year ends on 31 March.");
  await owner.getByLabel("Source").fill("Articles of association, art. 12");
  await owner.getByRole("button", { name: "Record" }).click();
  await owner.getByText("31 March").first().waitFor();

  // — obligation
  await owner.goto(B + "/obligations");
  await owner.getByRole("button", { name: "Add obligation" }).click();
  await owner.getByLabel("Title").fill("Annual return filing");
  await owner.getByLabel("Due date").fill(new Date(Date.now() + 10 * 864e5).toISOString().slice(0, 10));
  await owner.getByRole("button", { name: "Save" }).click();
  await owner.getByText("Annual return filing").waitFor();

  // — vault upload
  const pdf = "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n";
  await owner.goto(B + "/vault/upload");
  await owner.getByLabel("File", { exact: true }).setInputFiles({ name: "nda.pdf", mimeType: "application/pdf", buffer: Buffer.from(pdf) });
  await owner.getByLabel("Title").fill("Mutual NDA");
  await owner.getByRole("button", { name: "Upload and verify" }).click();
  await owner.waitForURL(/\/vault\/[0-9a-f-]{36}$/);
  const dl = await owner.request.get(await owner.getByRole("link", { name: /Download/ }).first().getAttribute("href").then((h) => B + h));
  expect(dl.status()).toBe(200);
  expect((await dl.body()).toString()).toBe(pdf);
  expect(dl.headers()["content-disposition"]).toContain("attachment");

  // — lawyer decides
  await lawyer.goto(B + "/approvals");
  await lawyer.getByText("Sign MSA with Contoso").first().waitFor();
  await lawyer.goto(reqUrl);
  await lawyer.getByLabel("Reason").fill("Terms within playbook; liability cap acceptable.");
  await lawyer.getByRole("button", { name: "Approve" }).click();
  await lawyer.getByText("Terms within playbook; liability cap acceptable.").waitFor();
  await lawyer.reload();

  // — lawyer verifies knowledge
  await lawyer.goto(B + "/knowledge");
  lawyer.once("dialog", (d) => d.accept());
  await lawyer.getByRole("button", { name: "Verify" }).click();
  await lawyer.getByText("verified by Robin Park").waitFor();

  // — vyra
  await lawyer.goto(B + "/vyra");
  await lawyer.getByLabel("Question").fill("When does our fiscal year end?");
  await lawyer.getByRole("button", { name: /Find relevant records|Ask VYRA/ }).click();
  await lawyer.waitForURL(/\/vyra\/[0-9a-f-]{36}$/);
  await lawyer.getByText("31 March").first().waitFor();

  // — lawyer cannot see restricted doc
  const docUrl = owner.url();
  const r = await lawyer.goto(docUrl);
  expect(r?.status()).toBe(404);

  // — reports
  await owner.goto(B + "/reports");
  for (const u of ["/research", "/settings", "/home", "/entities", "/playbooks", "/vault", "/matters"]) {
    const res = await owner.goto(B + u); expect(res?.status(), u).toBe(200);
  }
  await owner.goto(B + "/home");

  expect(errors).toEqual([]);
});
