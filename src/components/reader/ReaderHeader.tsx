"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SyncProgressPopover } from "@/components/reader/SyncProgressPopover";
import { Tip } from "@/components/reader/ZoomControls";
import { useI18n } from "@/lib/i18n";
import {
  READING_FONTS,
  TELEPROMPTER_FONT_MAX,
  TELEPROMPTER_FONT_MIN,
  clampTeleprompterFontScale,
  type BookDTO,
  type ReadingFont,
  type ZoomPresetId,
} from "@/core/types";
import { ZOOM_TARGETS } from "@/hooks/use-zoom-preset";
import {
  ArrowLeft,
  BookOpenText,
  Check,
  ChevronLeft,
  ChevronRight,
  Flame,
  History,
  Keyboard,
  Languages,
  Maximize,
  Minimize2,
  Minus,
  MoreHorizontal,
  PanelRightOpen,
  Plus,
  Settings2,
  Type,
  ZoomIn,
} from "lucide-react";
import { useRef, useState, type RefObject } from "react";
import { ShortcutsSheet } from "@/components/reader/ShortcutsSheet";

interface ReaderHeaderProps {
  book: BookDTO;
  numPages: number;
  pageNum: number;
  goToPage: (target: number, opts?: { silent?: boolean }) => void;
  onBack: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  /** false en el APK y donde el navegador no da pantalla completa: el botón
      no se pinta (no hay barras que esconder) */
  canFullscreen?: boolean;
  effectiveScale: number;
  activeZoom: ZoomPresetId | "custom" | null;
  onZoomBy: (factor: number) => void;
  onPreset: (id: ZoomPresetId) => void;
  /** EPUB: el visor es reflowable — los controles de zoom ceden el sitio a la tipografía */
  isEpub?: boolean;
  epubFontScale?: number;
  onEpubFontDelta?: (dir: 1 | -1) => void;
  /** PDF con capa de texto: modo de lectura actual (null = sin toggle) */
  pdfMode?: "page" | "text" | null;
  onPdfModeChange?: (mode: "page" | "text") => void;
  /** EPUB: fuente de lectura elegida (store `reading.font`) */
  readerFont?: ReadingFont;
  onReaderFontChange?: (font: ReadingFont) => void;
  dockVisible: boolean;
  onToggleDock: () => void;
  /** modo cinematográfico abierto (para marcar el botón activo) */
  tpOpen: boolean;
  onToggleTeleprompter: () => void;
  vocabularyCount: number;
  onOpenVocabulary: () => void;
  todayStreak: number;
  pagesToday: number;
  dailyGoal: number;
  sessionMinutes: number;
  /** "terminas el 3 de noviembre" a ritmo real, o null si aún no hay ritmo */
  etaLabel: string | null;
  onOpenSettings: () => void;
  syncOpen: boolean;
  onSyncOpenChange: (open: boolean) => void;
  currentPageRef: RefObject<number>;
  onSilentJump: (page: number) => void;
  onCancelScheduledSave: () => void;
  onFlushSave: (page: number) => void;
}

/** Reader header: ONE row — back, title, page jump, habit telemetry (sm+),
    fullscreen and the ⋯ menu. Everything else (prev/next page, panels,
    teleprompter, PDF mode, font/zoom, sync, vocabulary, rail settings,
    shortcuts) lives in the ⋯ menu at every width. Taps get the 44px area
    via .tap-44 without enlarging the drawing (32–36px). */
export function ReaderHeader({
  book,
  numPages,
  pageNum,
  goToPage,
  onBack,
  isFullscreen,
  onToggleFullscreen,
  canFullscreen = true,
  effectiveScale,
  activeZoom,
  onZoomBy,
  onPreset,
  isEpub = false,
  epubFontScale,
  onEpubFontDelta,
  pdfMode = null,
  onPdfModeChange,
  readerFont,
  onReaderFontChange,
  dockVisible,
  onToggleDock,
  tpOpen,
  onToggleTeleprompter,
  vocabularyCount,
  onOpenVocabulary,
  todayStreak,
  pagesToday,
  dailyGoal,
  sessionMinutes,
  etaLabel,
  onOpenSettings,
  syncOpen,
  onSyncOpenChange,
  currentPageRef,
  onSilentJump,
  onCancelScheduledSave,
  onFlushSave,
}: ReaderHeaderProps) {
  const { t } = useI18n();
  /** borrador de "ir a página": solo comitea en Enter/blur, no por tecla */
  const [draftPagina, setDraftPagina] = useState<string | null>(null);
  // Enter/Escape hacen blur() en el mismo handler: ese blur ve el borrador
  // viejo (el estado aún no se rindió) y comitearía igual. La bandera lo
  // consume para que Escape cancele de verdad y Enter no salte dos veces.
  const paginaResueltaRef = useRef(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const fontScaleClamped = clampTeleprompterFontScale(epubFontScale ?? 1);
  const currentFont = READING_FONTS.find((f) => f.id === (readerFont ?? "literata")) ?? READING_FONTS[0];
  const zoomLabel =
    activeZoom === "optimal" || activeZoom === "page"
      ? t(`zoom.${activeZoom}Short`)
      : `${Math.round(effectiveScale * 100)}%`;
  return (
    <header data-chrome data-chrome-kind="header" className="chrome-safe-top-sm flex min-h-14 shrink-0 items-center border-b border-border bg-background px-3 py-1.5">
      <div className="flex w-full items-center gap-1">
        <Tip label={t("reader.back")}>
          <Button
            variant="ghost"
            size="icon"
            className="tap-44 h-8 w-8 shrink-0"
            onClick={onBack}
            aria-label={t("reader.back")}
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Tip>
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-display text-[15px] font-semibold leading-tight tracking-[-0.02em]">
            {book.title}
          </h1>
          <p className="editorial-label mt-0.5 truncate text-[10px] text-muted-foreground">
            {book.author || "—"}
            {etaLabel && <span> · {etaLabel}</span>}
          </p>
        </div>

        {/* Page jump: draft locally, commit on Enter/blur (typing "152" must
            not pass through 1 and 15); Escape cancels the draft. */}
        <div className="flex shrink-0 items-center gap-1 border-b border-border py-0.5">
          <Input
            type="number"
            min={1}
            max={numPages}
            value={draftPagina ?? (numPages > 0 ? Math.min(pageNum, numPages) : pageNum)}
            onFocus={() => {
              paginaResueltaRef.current = false;
            }}
            onChange={(e) => {
              paginaResueltaRef.current = false;
              setDraftPagina(e.target.value);
            }}
            onBlur={() => {
              if (paginaResueltaRef.current) {
                paginaResueltaRef.current = false;
                setDraftPagina(null);
                return;
              }
              const v = parseInt(draftPagina ?? "", 10);
              if (Number.isFinite(v)) goToPage(v, { silent: true });
              setDraftPagina(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === "Escape") {
                e.preventDefault();
                paginaResueltaRef.current = true;
                if (e.key === "Enter") {
                  const v = parseInt(draftPagina ?? "", 10);
                  if (Number.isFinite(v)) goToPage(v, { silent: true });
                }
                setDraftPagina(null);
                e.currentTarget.blur();
                document.querySelector<HTMLElement>('[data-viewport="pdf"]')?.focus({ preventScroll: true });
              }
            }}
            className="h-7 w-12 border-0 bg-transparent p-0 text-center font-mono text-xs tabular-nums focus-visible:ring-0"
            aria-label={t("reader.pageNumber")}
          />
          <span className="editorial-meta hidden text-muted-foreground sm:inline">
            {t("reader.ofPages", { n: numPages })}
          </span>
        </div>

        {/* Hábito: telemetría pasiva, solo donde hay sitio. En el móvil el riel
            de la biblioteca y el dock ya lo cuentan. Una frase legible: el
            número se lee, no se adivina desde un title (F12). */}
        <div className="hidden shrink-0 items-center gap-1.5 text-xs text-muted-foreground sm:flex">
          <Flame className={`h-3.5 w-3.5 ${todayStreak > 0 ? "text-primary" : ""}`} aria-hidden="true" />
          <span className="tabular-nums">
            {t(todayStreak === 1 ? "reader.telemetryLineOne" : "reader.telemetryLine", {
              n: todayStreak,
              p: pagesToday,
              g: dailyGoal,
              m: sessionMinutes,
            })}
          </span>
        </div>

        {/* Pantalla completa: solo donde esconde algo. En el APK el WebView ya
            ocupa toda la pantalla, así que el botón no existe (y pedir el API
            ahí dejaba los huecos del recorte de cámara sin pintar). */}
        {canFullscreen && (
        <Tip label={t("reader.fullscreen")}>
          <Button
            variant={isFullscreen ? "secondary" : "outline"}
            size="sm"
            className="tap-44 h-8 shrink-0 gap-1.5 text-xs font-medium"
            onClick={onToggleFullscreen}
            aria-label={isFullscreen ? t("reader.exitFullscreen") : t("reader.fullscreen")}
            data-testid="toggle-fullscreen"
          >
            {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
            <span className="hidden sm:inline">
              {isFullscreen ? t("reader.exitBtn") : t("reader.fullscreenBtn")}
            </span>
          </Button>
        </Tip>
        )}

        {/* Poco frecuente: vocabulario, ajustes del riel y — en móvil — el modo
            Página/Texto del PDF (la fila de lectura ya no da para más) */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="tap-44 h-8 w-8 shrink-0 gap-1.5 px-2 sm:w-auto"
              aria-label={t("reader.moreAria")}
              data-testid="reader-more"
            >
              <MoreHorizontal className="h-4 w-4" />
              <span className="hidden text-xs font-medium sm:inline">{t("reader.menuLabel")}</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60">
            <DropdownMenuItem
              onClick={() => goToPage(pageNum - 1)}
              disabled={pageNum <= 1}
              className="gap-2"
              data-testid="reader-prev-page-menu"
            >
              <ChevronLeft className="h-4 w-4" />
              {t("reader.prevPage")}
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => goToPage(pageNum + 1)}
              disabled={pageNum >= numPages}
              className="gap-2"
              data-testid="reader-next-page-menu"
            >
              <ChevronRight className="h-4 w-4" />
              {t("reader.nextPage")}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={onToggleDock} className="gap-2" data-testid="toggle-dock">
              <PanelRightOpen className="h-4 w-4" />
              {t("reader.settings")}
              {dockVisible && <Check className="ml-auto h-3.5 w-3.5 text-primary" />}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={onToggleTeleprompter} className="gap-2" data-testid="tp-toggle">
              <BookOpenText className="h-4 w-4" />
              {t("reader.teleprompter")}
              {tpOpen && <Check className="ml-auto h-3.5 w-3.5 text-primary" />}
            </DropdownMenuItem>
            {pdfMode && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuLabel>{t("reader.modeAria")}</DropdownMenuLabel>
                <DropdownMenuItem
                  onClick={() => onPdfModeChange?.("page")}
                  className="gap-2"
                  data-testid="reader-mode-page-menu"
                >
                  {t("reader.modePage")}
                  {pdfMode === "page" && <Check className="ml-auto h-3.5 w-3.5 text-primary" />}
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => onPdfModeChange?.("text")}
                  className="gap-2"
                  data-testid="reader-mode-text-menu"
                >
                  {t("reader.modeText")}
                  {pdfMode === "text" && <Check className="ml-auto h-3.5 w-3.5 text-primary" />}
                </DropdownMenuItem>
              </>
            )}
            <DropdownMenuSeparator />
            {isEpub || pdfMode === "text" ? (
              <DropdownMenuSub>
                <DropdownMenuSubTrigger className="gap-2">
                  <Type className="h-4 w-4" />
                  {currentFont.label}
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent>
                  {READING_FONTS.map((f) => (
                    <DropdownMenuItem
                      key={f.id}
                      onClick={() => onReaderFontChange?.(f.id)}
                      className="gap-2 py-2"
                      data-testid={`reader-font-${f.id}`}
                    >
                      <span className="flex-1 text-sm" style={{ fontFamily: `var(${f.cssVar})` }}>
                        {f.label}
                      </span>
                      {f.id === (readerFont ?? "literata") && <Check className="h-3.5 w-3.5 text-primary" />}
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() => onEpubFontDelta?.(-1)}
                    disabled={fontScaleClamped <= TELEPROMPTER_FONT_MIN}
                    className="gap-2"
                    data-testid="epub-font-minus"
                  >
                    <Minus className="h-4 w-4" />
                    {t("epub.fontMinusAria")}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => onEpubFontDelta?.(1)}
                    disabled={fontScaleClamped >= TELEPROMPTER_FONT_MAX}
                    className="gap-2"
                    data-testid="epub-font-plus"
                  >
                    <Plus className="h-4 w-4" />
                    {t("epub.fontPlusAria")}
                  </DropdownMenuItem>
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            ) : (
              <DropdownMenuSub>
                <DropdownMenuSubTrigger className="gap-2">
                  <ZoomIn className="h-4 w-4" />
                  {zoomLabel}
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent className="w-64">
                  {ZOOM_TARGETS.map((z) => (
                    <DropdownMenuItem key={z.id} onClick={() => onPreset(z.id)} className="gap-2" data-testid={`zoom-${z.id}`}>
                      <span className="flex-1">{t(`zoom.${z.id}`)}</span>
                      {activeZoom === z.id && <Check className="h-3.5 w-3.5 text-primary" />}
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => onZoomBy(1 / 1.12)} className="gap-2" data-testid="zoom-minus">
                    <Minus className="h-4 w-4" />
                    {t("zoom.minusAria")}
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => onZoomBy(1.12)} className="gap-2" data-testid="zoom-plus">
                    <Plus className="h-4 w-4" />
                    {t("zoom.plusAria")}
                  </DropdownMenuItem>
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => onSyncOpenChange(true)}
              className="gap-2"
              data-testid="sync-open-menu"
            >
              <History className="h-4 w-4" />
              {t("sync.openAria")}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={onOpenVocabulary} className="gap-2" data-testid="open-vocabulary">
              <Languages className="h-4 w-4" />
              {t("vocab.title")}
              {vocabularyCount > 0 && (
                <span className="ml-auto tabular-nums text-muted-foreground" data-testid="vocab-count">
                  {vocabularyCount > 99 ? "99+" : vocabularyCount}
                </span>
              )}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={onOpenSettings} className="gap-2" data-testid="open-rail-settings">
              <Settings2 className="h-4 w-4" />
              {t("reader.railSettingsTip")}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setShortcutsOpen(true)} className="gap-2" data-testid="shortcuts-open-reader">
              <Keyboard className="h-4 w-4" />
              {t("shortcuts.title")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Apartado de teclas de acceso: consultable en cualquier plataforma */}
        <ShortcutsSheet open={shortcutsOpen} onOpenChange={setShortcutsOpen} />

        {/* Sync popover mount: opened from the ⋯ item, rendered hidden */}
        <div className="hidden">
          <SyncProgressPopover
            open={syncOpen}
            onOpenChange={onSyncOpenChange}
            numPages={numPages}
            currentPageRef={currentPageRef}
            onSilentJump={onSilentJump}
            onCancelScheduledSave={onCancelScheduledSave}
            onFlushSave={onFlushSave}
          />
        </div>
      </div>

    </header>
  );
}
