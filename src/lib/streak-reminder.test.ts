import { expect, test } from "bun:test";
import {
  activeBooksForFollowUp,
  buildBookFollowUp,
  FOLLOW_UP_TIME,
  followUpTimeFor,
  shouldShowReminderPrompt,
} from "@/lib/streak-reminder";
import { translator } from "@/lib/i18n";

/**
 * First-run reminder setup: the dialog belongs to day one, not to a live
 * streak. Once the user chose a time or picked "not now", it never nags again.
 */

const basePrompt = { native: true, reminderTime: null, dismissed: false };

test("the first-run reminder dialog shows on native even without a streak", () => {
  expect(shouldShowReminderPrompt(basePrompt)).toBe(true);
});

test("web/desktop never shows the native reminder dialog", () => {
  expect(shouldShowReminderPrompt({ ...basePrompt, native: false })).toBe(false);
});

test("a chosen time or a previous dismiss hides the dialog", () => {
  expect(shouldShowReminderPrompt({ ...basePrompt, reminderTime: "20:00" })).toBe(false);
  expect(shouldShowReminderPrompt({ ...basePrompt, dismissed: true })).toBe(false);
});

test("the automatic follow-up never shares minute with the chosen reminder", () => {
  expect(followUpTimeFor(null)).toBe(FOLLOW_UP_TIME);
  expect(followUpTimeFor("20:00")).toBe(FOLLOW_UP_TIME);
  expect(followUpTimeFor(FOLLOW_UP_TIME)).not.toBe(FOLLOW_UP_TIME);
});

const books = [
  { title: "El mundo de Sofía", currentPage: 314, totalPages: 635, lastReadAt: "2026-12-14T20:00:00Z" },
  { title: "Lobos con piel de cordero", currentPage: 92, totalPages: 200, lastReadAt: "2026-12-13T20:00:00Z" },
  { title: "Confesiones de un chef", currentPage: 66, totalPages: 449, lastReadAt: "2026-12-12T20:00:00Z" },
  { title: "Libro terminado", currentPage: 120, totalPages: 120, finishedAt: "2026-12-01T00:00:00Z", lastReadAt: "2026-12-01T00:00:00Z" },
  { title: "Sin empezar", currentPage: 1, totalPages: 300, lastReadAt: null },
];

test("follow-up only includes unfinished books already started, newest first", () => {
  expect(activeBooksForFollowUp(books).map((b) => b.title)).toEqual([
    "El mundo de Sofía",
    "Lobos con piel de cordero",
    "Confesiones de un chef",
  ]);
  expect(activeBooksForFollowUp([books[4]!])).toEqual([]);
});

test("follow-up copy has one-book and multi-book forms", () => {
  const t = translator("es");
  const one = buildBookFollowUp([books[1]!], t);
  expect(one?.title).toContain("Lobos con piel de cordero");
  expect(one?.body).toContain("46%");
  expect(one?.body).toContain("108");

  const many = buildBookFollowUp(books, t);
  expect(many?.title).toBe(t("followup.titleMany"));
  expect(many?.body).toContain("El mundo de Sofía");
  expect(many?.body).toContain("Lobos con piel de cordero");
  expect(many?.body).toContain(t("followup.extra", { n: 1 }));
  expect(buildBookFollowUp([], t)).toBeNull();
});
