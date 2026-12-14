import { expect, test, afterEach } from "bun:test";
import { render, screen, cleanup } from "@testing-library/react";
import { StreakCalendar } from "@/components/library/StreakCalendar";
import { computeStreakState, dayKey } from "@/core/reading";

// RTL cachea su auto-cleanup entre archivos de test: limpieza explícita por archivo
afterEach(() => {
  cleanup();
});

/** hoy fijo: 12-dic-2026. Leídos del 4 al 10 (7 seguidos), el 11 salvado, hoy sin leer. */
const HOY = new Date(2026, 11, 12, 12, 0, 0);

function estado() {
  const dayMap = new Map<string, { pages: number; minutes: number }>();
  for (let d = 4; d <= 10; d++) {
    dayMap.set(dayKey(new Date(2026, 11, d)), { pages: 6, minutes: 12 });
  }
  return computeStreakState(dayMap, HOY);
}

test("StreakCalendar: marca el día salvado por el rescoldo y muestra el saldo", () => {
  const { container } = render(<StreakCalendar state={estado()} today={HOY} />);
  expect(screen.getByTestId("streak-calendar")).not.toBeNull();
  const frozen = container.querySelectorAll('[data-frozen="true"]');
  expect(frozen.length).toBe(1);
  // el grid es decorativo: el mes se cuenta en el resumen en texto (7 días leídos)
  expect(screen.getByText(/: 7$/)).not.toBeNull();
  // el único rescoldo ganado se gastó en el día 11: el saldo vuelve a 0
  expect(screen.getByText(/0 rescoldos/)).not.toBeNull();
});

test("StreakCalendar: sin historial no explota y no marca ningún rescoldo", () => {
  const { container } = render(
    <StreakCalendar state={computeStreakState(new Map(), HOY)} today={HOY} />
  );
  expect(container.querySelectorAll('[data-frozen="true"]').length).toBe(0);
  expect(screen.getByText(/0 rescoldos/)).not.toBeNull();
});
