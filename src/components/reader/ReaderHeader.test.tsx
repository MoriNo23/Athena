import { expect, test, afterEach } from "bun:test";
import { render, cleanup, fireEvent } from "@testing-library/react";
import { ReaderHeader } from "@/components/reader/ReaderHeader";
import type { BookDTO } from "@/core/types";

// RTL cachea su auto-cleanup entre archivos de test: limpieza explícita por archivo
afterEach(() => {
  cleanup();
});

// Radix (menú ⋯) pide pointer capture: jsdom no lo trae
Element.prototype.hasPointerCapture ??= () => false;
Element.prototype.releasePointerCapture ??= () => {};
Element.prototype.scrollIntoView ??= () => {};

/**
 * Salto de página del header: el borrador solo comitea en Enter/blur y
 * Escape lo cancela. La trampa: Escape/Enter hacen blur() dentro del
 * mismo handler, y el onBlur resultante veía el borrador viejo y
 * comiteaba igual (Escape saltaba a la página tecleada).
 */

const book: BookDTO = {
  id: "libro-1",
  title: "Multipage",
  author: "Tester",
  fileName: "multipage.pdf",
  filePath: "/uploads/multipage.pdf",
  coverPath: null,
  totalPages: 20,
  currentPage: 1,
  milestones: null,
  dailyGoal: null,
  companionPath: null,
  companionPages: null,
  extras: null,
  finishedAt: null,
  readCount: 0,
  badge: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  lastReadAt: null,
};

function renderHeader(pageNum = 1) {
  const calls: Array<[number, unknown]> = [];
  const { container } = render(
    <ReaderHeader
      book={book}
      numPages={20}
      pageNum={pageNum}
      goToPage={(target, opts) => calls.push([target, opts])}
      onBack={() => {}}
      isFullscreen={false}
      onToggleFullscreen={() => {}}
      effectiveScale={1}
      activeZoom={null}
      onZoomBy={() => {}}
      onPreset={() => {}}
      dockVisible={true}
      onToggleDock={() => {}}
      tpOpen={false}
      onToggleTeleprompter={() => {}}
      vocabularyCount={0}
      onOpenVocabulary={() => {}}
      todayStreak={0}
      pagesToday={0}
      dailyGoal={10}
      sessionMinutes={0}
      etaLabel={null}
      onOpenSettings={() => {}}
      syncOpen={false}
      onSyncOpenChange={() => {}}
      currentPageRef={{ current: 1 }}
      onSilentJump={() => {}}
      onCancelScheduledSave={() => {}}
      onFlushSave={() => {}}
    />,
  );
  const input = container.querySelector<HTMLInputElement>('header input[type="number"]');
  if (!input) throw new Error("page jump input not found");
  // Como un usuario real: sin foco, blur() dentro del handler es un no-op
  // y el test no reproduce la secuencia del navegador.
  input.focus();
  return { calls, input };
}

test("Escape cancels the page draft instead of jumping", () => {
  const { calls, input } = renderHeader(1);
  fireEvent.change(input, { target: { value: "15" } });
  fireEvent.keyDown(input, { key: "Escape" });
  expect(calls).toEqual([]);
  expect(input.value).toBe("1");
});

test("Enter commits the page draft exactly once", () => {
  const { calls, input } = renderHeader(1);
  fireEvent.change(input, { target: { value: "7" } });
  fireEvent.keyDown(input, { key: "Enter" });
  expect(calls).toEqual([[7, { silent: true }]]);
});

test("blur commits the page draft", () => {
  const { calls, input } = renderHeader(1);
  fireEvent.change(input, { target: { value: "9" } });
  fireEvent.blur(input);
  expect(calls).toEqual([[9, { silent: true }]]);
});
