"use client";

import { useState } from "react";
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
import { ShortcutsSheet } from "@/components/reader/ShortcutsSheet";

/** Menú «⋯» del hero de la biblioteca: teclas y «Reiniciar todo el
 *  progreso». Idioma y tema viven junto a este menú en el hero (mismos
 *  componentes que en el lector) — sin abrir un libro. */
export function HeroMenu({ onResetAll }: { onResetAll: () => void }) {
  const { t } = useI18n();
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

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

    {/* El apartado de teclas de acceso */}
    <ShortcutsSheet open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
    </>
  );
}
