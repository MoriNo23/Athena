"use client";

import { useState } from "react";
import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Keyboard, MoreHorizontal, RotateCcw } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { SyncDialog } from "@/components/library/SyncDialog";
import { ShortcutsSheet } from "@/components/reader/ShortcutsSheet";

const emptySubscribe = () => () => {};

/** true solo tras la hidratación (snapshot de servidor: false) — sin setState en efectos */
function useMounted(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

/** Menú «⋯» del hero de la biblioteca: copia de la casa (solo APK), teclas y
 *  «Reiniciar todo el progreso». Idioma y tema viven junto a este menú en el
 *  hero (mismos componentes que en el lector) — sin abrir un libro. */
export function HeroMenu({ onResetAll }: { onResetAll: () => void }) {
  const { t } = useI18n();
  const mounted = useMounted();
  const [syncOpen, setSyncOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  // la copia de la casa solo existe en la build del APK (motor offline instalado)
  const esApk =
    mounted &&
    typeof window !== "undefined" &&
    !!(window as unknown as { __ATHENA_APK__?: boolean }).__ATHENA_APK__ &&
    !!(window as unknown as { __athenaOffline?: { sync?: unknown } }).__athenaOffline?.sync;

  return (
    <>
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          className="h-11 gap-1.5 px-3 text-muted-foreground hover:text-foreground sm:h-10"
          aria-label={t("lib.moreAria")}
          title={t("lib.moreAria")}
          data-testid="library-more"
        >
          <MoreHorizontal className="h-4.5 w-4.5" />
          <span className="hidden text-sm font-medium sm:inline">{t("lib.menuLabel")}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        {/* Copia de la casa: solo en la app, siempre a mano (Enmienda 1) */}
        {esApk && (
          <>
            <DropdownMenuItem onClick={() => setSyncOpen(true)} data-testid="sync-open">
              <span className="flex-1">{t("copia.menu")}</span>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        )}

        {/* Teclas de acceso: consultables en cualquier plataforma */}
        <DropdownMenuItem onClick={() => setShortcutsOpen(true)} className="gap-2" data-testid="shortcuts-open">
          <Keyboard className="h-4 w-4" />
          {t("shortcuts.title")}
        </DropdownMenuItem>

        {/* Destructivo de baja frecuencia: un paso aparte, con su confirmación */}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={onResetAll}
          className="gap-2 text-destructive data-[highlighted]:bg-destructive/10 data-[highlighted]:text-destructive"
          data-testid="reset-all"
        >
          <RotateCcw className="h-4 w-4" />
          {t("lib.resetAll")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>

    {/* La copia de la casa (solo APK) y el apartado de teclas de acceso */}
    <SyncDialog open={syncOpen} onOpenChange={setSyncOpen} />
    <ShortcutsSheet open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
    </>
  );
}
