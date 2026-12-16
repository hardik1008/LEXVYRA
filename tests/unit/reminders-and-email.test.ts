import { describe, expect, it } from "vitest";
import { localDate, reminderText, shouldRemind } from "@/server/jobs/reminder-schedule";
import { renderEmail } from "@/server/email";

describe("reminder schedule", () => {
  it("stays silent before the reminder window", () => {
    expect(shouldRemind("2026-12-01", "2026-12-20", 14, null)).toBe(false);
  });
  it("reminds once when the window opens, then again on the due date", () => {
    expect(shouldRemind("2026-12-06", "2026-12-20", 14, null)).toBe(true);
    expect(shouldRemind("2026-12-10", "2026-12-20", 14, "2026-12-06")).toBe(false);
    expect(shouldRemind("2026-12-20", "2026-12-20", 14, "2026-12-06")).toBe(true);
    expect(shouldRemind("2026-12-20", "2026-12-20", 14, "2026-12-20")).toBe(false);
  });
  it("repeats weekly while overdue", () => {
    expect(shouldRemind("2026-12-25", "2026-12-20", 14, "2026-12-20")).toBe(false);
    expect(shouldRemind("2026-12-27", "2026-12-20", 14, "2026-12-20")).toBe(true);
  });
  it("uses the organisation's local date", () => {
    const now = new Date("2026-12-14T23:30:00Z");
    expect(localDate(now, "UTC")).toBe("2026-12-14");
    expect(localDate(now, "Asia/Kolkata")).toBe("2026-12-15");
  });
  it("describes timing in words", () => {
    expect(reminderText("x", "2026-12-19", "2026-12-20")).toBe("due in 1 day (2026-12-20)");
    expect(reminderText("x", "2026-12-20", "2026-12-20")).toBe("due today (2026-12-20)");
    expect(reminderText("x", "2026-12-23", "2026-12-20")).toBe("overdue by 3 days (was due 2026-12-20)");
  });
});

describe("email rendering", () => {
  it("escapes user-controlled text and link targets in HTML", () => {
    const { html, text } = renderEmail({ to: "a@b.test", subject: "s", text: 'Matter <script>alert(1)</script> "x"', action: { label: "Open", url: 'https://x.test/?a="><img>' } });
    expect(html).not.toContain("<script>");
    expect(html).not.toContain('"><img>');
    expect(text).toContain("Open: https://x.test/");
  });
});

describe("zoned midnight", () => {
  it("converts a calendar date to the UTC instant of local midnight", async () => {
    const { zonedMidnight } = await import("@/server/domain/approvals");
    expect(zonedMidnight("2026-07-01", "UTC").toISOString()).toBe("2026-07-01T00:00:00.000Z");
    expect(zonedMidnight("2026-07-01", "Asia/Kolkata").toISOString()).toBe("2026-06-30T18:30:00.000Z");
    expect(zonedMidnight("2026-01-15", "America/New_York").toISOString()).toBe("2026-01-15T05:00:00.000Z");
  });
});
