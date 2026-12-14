"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/hooks/use-toast";
import { useSettings } from "@/lib/settings";
import {
  DEFAULT_REMINDER_TIME,
  dismissReminderPrompt,
  ensureStreakReminder,
  isStreakReminderNative,
  reminderPromptDismissed,
  requestReminderPermission,
  shouldShowReminderPrompt,
} from "@/lib/streak-reminder";
import { useI18n } from "@/lib/i18n";
import { setBackHandler } from "@/lib/back-handler";
import { HeroMenu } from "@/components/library/HeroMenu";
import { BadgeShelf } from "@/components/library/BadgeShelf";
import { StreakCalendar } from "@/components/library/StreakCalendar";
import { EditBookDialog } from "@/components/library/EditBookDialog";
import { BookCard } from "@/components/library/BookCard";
import { LibraryConfirmDialogs } from "@/components/library/LibraryConfirmDialogs";
import { useLibraryBooks } from "@/hooks/use-library-books";
import { LanguageMenu } from "@/components/library/LanguageMenu";
import { ThemeToggle } from "@/components/theme-toggle";
import { useBookUpload } from "@/hooks/use-book-upload";
import { useBookActions } from "@/hooks/use-book-actions";
import { formatMinutes } from "@/core/reading";
import {
  Bell,
  Clock3,
  Flame,
  FolderOpen,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Target,
  Trophy,
  UploadCloud,
  X,
} from "lucide-react";
import type { BookDTO } from "@/core/types";
import { AthenaSello } from "@/components/brand/AthenaPortico";

export type { BookWithSessions } from "@/hooks/use-library-books";
import type { BookWithSessions } from "@/hooks/use-library-books";

interface LibraryViewProps {
  /** abre el lector: las tarjetas siempre pasan el libro CON sus sesiones */
  onOpen: (book: BookWithSessions) => void;
}

export function LibraryView({ onOpen }: LibraryViewProps) {
  const rail = useSettings((s) => s.rail);
  const dailyGoal = useSettings((s) => s.reading.dailyGoal);
  const setReading = useSettings((s) => s.setReading);
  const { t } = useI18n();

  const { books, fetchBooks, updateBook, stats, failed } = useLibraryBooks();

  // Búsqueda en la biblioteca + «sigue primero»: lo último leído encabeza.
  const [query, setQuery] = useState("");
  const [sortMode, setSortMode] = useState<"continue" | "title" | "added">("continue");
  const searchRef = useRef<HTMLInputElement | null>(null);
  const [goalOpen, setGoalOpen] = useState(false);
  const [goalDraft, setGoalDraft] = useState("20");
  const sinLibros = books !== null && books.length === 0;
  const visibleBooks = useMemo(() => {
    if (!books) return books;
    const ordenados = [...books].sort((a, b) =>
      sortMode === "title"
        ? a.title.localeCompare(b.title)
        : sortMode === "added"
          ? (b.createdAt ?? "").localeCompare(a.createdAt ?? "")
          : (b.lastReadAt ?? "").localeCompare(a.lastReadAt ?? "") ||
            Number(b.currentPage > 1) - Number(a.currentPage > 1)
    );
    const q = query.trim().toLowerCase();
    return q
      ? ordenados.filter(
          (b) => b.title.toLowerCase().includes(q) || (b.author ?? "").toLowerCase().includes(q)
        )
      : ordenados;
  }, [books, query, sortMode]);

  // Carga inicial de la biblioteca
  useEffect(() => {
    fetchBooks();
  }, [fetchBooks]);

  // «/» enfoca la búsqueda (fuera de campos de texto): atajo visible en la fila (F28)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/") return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)
      )
        return;
      if (!books || books.length <= 1) return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [books]);

  // Aviso de racha (Android): reprograma o cancela según el día de hoy.
  // Depende también de la hora guardada: al hidratar desde el fichero el
  // ajuste llega tarde y sin esta dependencia el aviso nunca se programaba.
  const reminderTime = useSettings((s) => s.reading.streakReminderTime);
  useEffect(() => {
    void ensureStreakReminder(stats.streak, stats.readToday);
  }, [stats.streak, stats.readToday, reminderTime]);

  // Tarjeta «avísame» (solo APK): el permiso se pide al pulsarla, nunca al
  // arrancar. Al dar permiso se fija la hora propuesta y el efecto de
  // arriba programa el aviso; la hora se cambia luego en los ajustes.
  const [reminderPromptDismissedState, setReminderPromptDismissedState] = useState(() =>
    reminderPromptDismissed(),
  );
  const showReminderPrompt = shouldShowReminderPrompt({
    native: isStreakReminderNative(),
    streak: stats.streak,
    reminderTime,
    dismissed: reminderPromptDismissedState,
  });
  const activarAvisoRacha = async () => {
    const ok = await requestReminderPermission();
    if (!ok) {
      toast({ title: t("config.reminderDenied"), variant: "destructive" });
      return;
    }
    setReading({ streakReminderTime: DEFAULT_REMINDER_TIME });
  };

  const {
    dragOver,
    setDragOver,
    probing,
    uploading,
    uploadPct,
    uploadPhase,
    pendingFile,
    setPendingFile,
    formTitle,
    setFormTitle,
    formAuthor,
    setFormAuthor,
    fileInputRef,
    startUploadFlow,
    confirmUpload,
  } = useBookUpload({ onUploaded: fetchBooks });
  const {
    deleteTarget,
    setDeleteTarget,
    editTarget,
    setEditTarget,
    resetTarget,
    setResetTarget,
    resetAllOpen,
    setResetAllOpen,
    resettingAll,
    resettingOne,
    confirmDelete,
    confirmReset,
    confirmResetAll,
  } = useBookActions({ onBooksChanged: fetchBooks });

  /** ---- Biblioteca por carpeta (cfg-y-biblioteca-por-carpeta) ----
      Elegir carpeta = escanear: los PDF/EPUB se registran EN SU SITIO, sin
      copia. Re-escanear mantiene la app fiel: añade, re-vincula (huella de
      hash), marca «sin fichero». La data (progreso/insignias) no se toca. */
  const { toast } = useToast();
  const [carpetaOpen, setCarpetaOpen] = useState(false);
  const [carpetaActual, setCarpetaActual] = useState("");
  const [carpetaDraft, setCarpetaDraft] = useState("");
  const [escaneando, setEscaneando] = useState(false);
  const [relinkTarget, setRelinkTarget] = useState<BookWithSessions | null>(null);
  const [relinkDraft, setRelinkDraft] = useState("");
  const [relinking, setRelinking] = useState(false);

  // ---------- Back de Android: cierra los diálogos antes de salir ----------
  // Sin esto el atrás terminaba la actividad con cualquier diálogo abierto.
  useEffect(() => {
    setBackHandler(() => {
      if (relinkTarget) {
        setRelinkTarget(null);
        return true;
      }
      if (carpetaOpen) {
        setCarpetaOpen(false);
        return true;
      }
      if (deleteTarget) {
        setDeleteTarget(null);
        return true;
      }
      if (editTarget) {
        setEditTarget(null);
        return true;
      }
      if (resetTarget) {
        setResetTarget(null);
        return true;
      }
      if (resetAllOpen) {
        setResetAllOpen(false);
        return true;
      }
      if (goalOpen) {
        setGoalOpen(false);
        return true;
      }
      return false;
    });
    return () => setBackHandler(null);
  }, [
    relinkTarget,
    carpetaOpen,
    deleteTarget,
    editTarget,
    resetTarget,
    resetAllOpen,
    goalOpen,
    setRelinkTarget,
    setCarpetaOpen,
    setDeleteTarget,
    setEditTarget,
    setResetTarget,
    setResetAllOpen,
    setGoalOpen,
  ]);

  const abrirCarpeta = async () => {
    setCarpetaDraft("");
    setCarpetaOpen(true);
    try {
      const res = await fetch("/api/settings");
      if (res.ok) {
        const data = (await res.json()) as { biblioteca?: { carpeta?: string } };
        const ruta = data.biblioteca?.carpeta ?? "";
        setCarpetaActual(ruta);
        setCarpetaDraft(ruta);
      }
    } catch {
      setCarpetaActual("");
    }
  };

  const descripcionDeResumen = (resumen: {
    ficheros: number;
    anadidos: string[];
    relinkados: unknown[];
    sinFichero: string[];
    actualizados: unknown[];
    duplicados: string[];
  }) => {
    const partes: string[] = [];
    if (resumen.anadidos.length > 0) partes.push(t("lib.scanAdded", { n: resumen.anadidos.length }));
    if (resumen.relinkados.length > 0) partes.push(t("lib.scanRelinked", { n: resumen.relinkados.length }));
    if (resumen.sinFichero.length > 0) partes.push(t("lib.scanMissing", { n: resumen.sinFichero.length }));
    if (resumen.actualizados.length > 0) partes.push(t("lib.scanUpdated", { n: resumen.actualizados.length }));
    if (resumen.duplicados.length > 0) partes.push(t("lib.scanDupes", { n: resumen.duplicados.length }));
    return partes.length > 0 ? partes.join(" · ") : t("lib.scanQuiet");
  };

  const escanear = async (carpetaNueva: string | null) => {
    setEscaneando(true);
    try {
      const res = await fetch("/api/library/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(carpetaNueva ? { carpeta: carpetaNueva } : {}),
      });
      const data = (await res.json()) as {
        resumen?: {
          carpeta: string;
          ficheros: number;
          anadidos: string[];
          relinkados: unknown[];
          sinFichero: string[];
          actualizados: unknown[];
          duplicados: string[];
        };
        error?: string;
      };
      if (!res.ok || !data.resumen) {
        toast({ title: t("lib.scanErrorTitle"), description: t("lib.scanErrorBody"), variant: "destructive" });
        return;
      }
      toast({
        title: t("lib.scanTitle", { n: data.resumen.ficheros }),
        description: descripcionDeResumen(data.resumen),
      });
      setCarpetaActual(data.resumen.carpeta);
      await fetchBooks();
      setCarpetaOpen(false);
    } catch {
      toast({ title: t("lib.scanErrorTitle"), description: t("lib.scanErrorBody"), variant: "destructive" });
    } finally {
      setEscaneando(false);
    }
  };

  const relinkar = async () => {
    if (!relinkTarget) return;
    setRelinking(true);
    try {
      const res = await fetch(`/api/books/${relinkTarget.id}/relink`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filePath: relinkDraft.trim() }),
      });
      const data = (await res.json()) as { book?: BookDTO; error?: string };
      if (!res.ok || !data.book) {
        toast({ title: t("lib.relinkErrorTitle"), description: t("lib.relinkErrorBody"), variant: "destructive" });
        return;
      }
      updateBook({ id: data.book.id, fileMissingAt: null, filePath: data.book.filePath, fileName: data.book.fileName });
      toast({ title: t("lib.relinkDone", { title: data.book.title }) });
      setRelinkTarget(null);
    } catch {
      toast({ title: t("lib.relinkErrorTitle"), description: t("lib.relinkErrorBody"), variant: "destructive" });
    } finally {
      setRelinking(false);
    }
  };

  const selectRelink = (book: BookWithSessions) => {
    setRelinkDraft("");
    setRelinkTarget(book);
  };

  return (
    <div className="papel-cuaderno chrome-safe-top mx-auto w-full max-w-6xl px-4 py-5 sm:px-8 sm:py-8">
      {/* ---- Hero de Atenea ---- */}
      {/* Móvil: identidad a todo lo ancho (sello menor, subtítulo a 2 líneas)
          y las acciones vuelan a su propia fila; en el hero ya no hay icono
          destructivo a 24px de la CTA principal (vive en el menú «⋯»). */}
      <header className="athena-hero mb-5 animate-fade-up px-5 py-6 sm:mb-8 sm:px-8 sm:py-7">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
          <div className="flex min-w-56 flex-1 items-center gap-4 sm:gap-5">
            <AthenaSello className="seal-glow h-12 w-12 shrink-0 text-primary sm:h-16 sm:w-16" />
            <div className="min-w-0">
              <h1 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">Athena</h1>
              <p className="mt-1 max-w-xl text-sm text-muted-foreground line-clamp-2 sm:line-clamp-none">
                {t("lib.heroSubtitle")}
              </p>
            </div>
          </div>
          <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
            <LanguageMenu compact />
            <ThemeToggle />
            <Button size="lg" variant="outline" className="gap-2" onClick={() => void abrirCarpeta()} data-testid="lib-carpeta">
              <FolderOpen className="h-5 w-5" /> {t("lib.folder")}
            </Button>
            <Button size="lg" className="gap-2" onClick={() => fileInputRef.current?.click()}>
              <Plus className="h-5 w-5" /> {t("lib.addBook")}
            </Button>
            <HeroMenu onResetAll={() => setResetAllOpen(true)} />
          </div>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept="application/pdf,.pdf,application/epub+zip,.epub"
          className="hidden"
          onChange={(e) => {
            void startUploadFlow(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </header>

      {/* ---- Aviso de racha (solo APK, sin hora elegida): pedir permiso
          aquí, a la vista, en vez de esconderlo en los ajustes del lector */}
      {showReminderPrompt && (
        <div
          className="brutal-flat mb-5 flex flex-wrap items-center gap-3 bg-card px-4 py-3 animate-fade-up sm:mb-8"
          data-testid="reminder-prompt"
        >
          <Bell className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">{t("reminder.promptTitle")}</p>
            <p className="text-sm text-muted-foreground">
              {t("reminder.promptBody", { time: DEFAULT_REMINDER_TIME })}
            </p>
          </div>
          <Button size="sm" className="min-h-11 sm:min-h-9" onClick={() => void activarAvisoRacha()}>
            {t("reminder.promptCta")}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="tap-44 h-9 w-9 shrink-0"
            aria-label={t("reminder.promptDismiss")}
            onClick={() => {
              dismissReminderPrompt();
              setReminderPromptDismissedState(true);
            }}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      )}

      {/* ---- Biblioteca ---- */}
      <section>
        <h2 className="sr-only">{t("lib.yourBooks")}</h2>
        {books === null ? (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-36 rounded-xl" />
            ))}
          </div>
        ) : books.length === 0 && failed ? (
          <div className="brutal-flat bg-card/40 px-6 py-14 text-center animate-fade-up" role="alert" data-testid="library-load-error">
            <h2 className="font-display text-2xl font-medium">{t("lib.errorTitle")}</h2>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
              {t("lib.errorBody")}
            </p>
            <Button className="mt-5 gap-2" variant="outline" onClick={() => void fetchBooks()}>
              {t("lib.retryLoad")}
            </Button>
          </div>
        ) : books.length === 0 ? (
          <div className="brutal-flat bg-card/40 px-6 py-14 text-center animate-fade-up">
            <h2 className="font-display text-2xl font-medium">{t("lib.emptyTitle")}</h2>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
              {t("lib.emptyBody")}
            </p>
            <Button className="mt-5 gap-2" onClick={() => fileInputRef.current?.click()}>
              <Plus className="h-5 w-5" /> {t("lib.addBook")}
            </Button>
          </div>
        ) : (
          <>
          {failed && (
            <div className="mb-4 flex flex-wrap items-center gap-2 rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm" role="alert" data-testid="library-refresh-error">
              <span className="flex-1">{t("lib.errorBody")}</span>
              <Button variant="outline" size="sm" onClick={() => void fetchBooks()}>
                {t("lib.retryLoad")}
              </Button>
            </div>
          )}
          {books.length > 1 && (
            <div className="mb-4 flex gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <Input
                  ref={searchRef}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t("lib.searchPh")}
                  aria-label={t("lib.searchPh")}
                  className="h-11 pl-9 pr-11"
                  data-testid="library-search"
                />
                <kbd aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 rounded border border-border bg-card px-1.5 font-mono text-[11px] text-muted-foreground">
                  /
                </kbd>
              </div>
              <select
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as "continue" | "title" | "added")}
                aria-label={t("lib.sortAria")}
                className="h-11 shrink-0 rounded-md border border-input bg-background px-2 text-sm"
                data-testid="library-sort"
              >
                <option value="continue">{t("lib.sortContinue")}</option>
                <option value="title">{t("lib.sortTitle")}</option>
                <option value="added">{t("lib.sortAdded")}</option>
              </select>
            </div>
          )}
          {(visibleBooks ?? []).length === 0 ? (
            <div className="mb-4 flex flex-col items-center gap-3 text-center" data-testid="library-search-empty">
              <p className="text-sm text-muted-foreground">{t("lib.searchEmpty")}</p>
              <Button variant="outline" size="sm" className="min-h-11 sm:min-h-9" onClick={() => setQuery("")}>
                {t("lib.searchClear")}
              </Button>
            </div>
          ) : (
          <div className="mb-5 grid grid-cols-1 gap-4 sm:mb-8 lg:grid-cols-2">
            {(visibleBooks ?? []).map((book, idx) => (
              <BookCard
                key={book.id}
                book={book}
                segments={book.milestones ?? rail.segments}
                theme={rail.theme}
                onOpen={() => onOpen(book)}
                onDelete={() => setDeleteTarget(book)}
                onEdit={() => setEditTarget(book)}
                onReset={() => setResetTarget(book)}
                onRelink={book.fileMissingAt ? () => selectRelink(book) : undefined}
                style={{ animationDelay: `${140 + idx * 50}ms` }}
              />
            ))}
          </div>
          )}
          </>
        )}
      </section>

      {/* ---- Franja de hábitos (bajo los libros: retomar manda) ---- */}
      {!sinLibros && (
      <>
      <section className="mb-5 grid grid-cols-2 gap-4 animate-fade-up sm:mb-8 sm:grid-cols-4" style={{ animationDelay: "60ms" }}>
        <StatCard icon={<Flame className="h-4.5 w-4.5 text-primary" />} label={t("lib.streak")} value={`${stats.streak} ${stats.streak === 1 ? t("lib.day1") : t("dayN")}`} hint={stats.readToday ? t("lib.streakToday") : stats.streak > 0 ? t("lib.streakKeep") : t("lib.streakStart")} />
        <StatCard icon={<Target className="h-4.5 w-4.5 text-primary" />} label={t("lib.dailyGoal")} value={`${stats.pagesToday}/${dailyGoal} ${t("lib.pagesShort")}`} hint={stats.pagesToday >= dailyGoal ? t("lib.goalDone") : t("lib.goalLeft", { n: Math.max(0, dailyGoal - stats.pagesToday) })} onClick={() => { setGoalDraft(String(dailyGoal)); setGoalOpen(true); }} />
        <StatCard icon={<Clock3 className="h-4.5 w-4.5 text-primary" />} label={t("lib.timeToday")} value={formatMinutes(stats.minutesToday)} hint={t("lib.timeHint")} />
        <StatCard icon={<Trophy className="h-4.5 w-4.5 text-primary" />} label={t("lib.finished")} value={String(stats.finished)} hint={t("lib.finishedHint", { n: books?.length ?? 0 })} />
      </section>
      </>
    )}

      {!sinLibros && (
        <>
        {/* ---- Calendario de la racha ---- */}
        {stats.streak === 0 && !stats.readToday && stats.streakState.readDays.size > 0 && (
          <p
            className="brutal-flat mx-auto mb-4 w-full max-w-xl bg-card px-4 py-3 text-center text-sm text-muted-foreground"
            data-testid="streak-ended-banner"
          >
            {t("lib.streakEnded")}
          </p>
        )}
      <StreakCalendar state={stats.streakState} today={new Date()} />

      {/* ---- Insignias (colección) ---- */}
      {books !== null && books.length > 0 && <BadgeShelf books={books} onOpen={onOpen} />}
        </>
      )}

      {/* ---- Zona de subida ---- */}
      {!sinLibros && (
      <section
        className={`brutal-flat mb-5 border-dashed p-6 text-center transition-all animate-fade-up sm:mb-8 ${
          dragOver ? "border-primary bg-primary/8 scale-[1.01]" : "border-[var(--ink)]/45"
        }`}
        style={{ animationDelay: "120ms" }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          void startUploadFlow(e.dataTransfer.files?.[0]);
        }}
      >
        {probing ? (
          <div className="flex items-center justify-center gap-3 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> {t("lib.analyzing")}
          </div>
        ) : (
          <>
            <UploadCloud className="mx-auto mb-2 h-6 w-6 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              {t("lib.dropPre")}<span className="text-foreground font-medium">{t("lib.dropFormats")}</span>{t("lib.dropMid")}{" "}
              <button className="text-primary underline-offset-4 hover:underline" onClick={() => fileInputRef.current?.click()}>
                {t("lib.dropChoose")}
              </button>{" "}
              {t("lib.dropPost")}
            </p>
          </>
        )}
      </section>
      )}

      {/* ---- Diálogo de subida ---- */}
      <Dialog open={!!pendingFile} onOpenChange={(open) => !open && !uploading && setPendingFile(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-xl">{t("lib.newBook")}</DialogTitle>
            <DialogDescription>
              {pendingFile ? t("lib.pagesDetected", { n: pendingFile.numPages }) : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-2">
            <div className="flex gap-4">
              {pendingFile?.cover && (
                <img
                  src={pendingFile.cover}
                  alt={t("lib.coverGenerated")}
                  className="h-36 w-auto border-2 border-[var(--ink)] shadow-[3px_3px_0_0_var(--ink)]"
                />
              )}
              <div className="grid flex-1 content-center gap-4">
                <div className="grid gap-1.5">
                  <Label htmlFor="book-title">{t("lib.title")}</Label>
                  <Input id="book-title" value={formTitle} onChange={(e) => setFormTitle(e.target.value)} placeholder={t("lib.titlePlaceholder")} />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="book-author">{t("lib.authorOptional")}</Label>
                  <Input id="book-author" value={formAuthor} onChange={(e) => setFormAuthor(e.target.value)} placeholder={t("lib.authorPlaceholder")} />
                </div>
              </div>
            </div>
          </div>
          <DialogFooter>
            <div className="w-full">
              {uploading && (
                <div className="mb-3 grid gap-1.5" data-testid="upload-progress">
                  <Progress value={uploadPct} role="progressbar" aria-label={t("lib.uploadAria")} />
                  <p className="text-xs text-muted-foreground">
                    {uploadPhase === "saving"
                      ? t("lib.savingToRail")
                      : t("lib.uploadingPct", { pct: uploadPct })}
                  </p>
                </div>
              )}
              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={() => setPendingFile(null)} disabled={uploading}>
                  {t("common.cancel")}
                </Button>
                <Button onClick={() => void confirmUpload()} disabled={uploading || !formTitle.trim()} className="gap-2">
                  {uploading && <Loader2 className="h-4 w-4 animate-spin" />}
                  {uploading ? t("lib.uploading") : t("lib.addToRail")}
                </Button>
              </div>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ---- Edición de ficha (título/autor/portada real/meta propia) ---- */}
      <EditBookDialog
        book={editTarget}
        defaultGoal={dailyGoal}
        open={!!editTarget}
        onOpenChange={(o) => !o && setEditTarget(null)}
        onSaved={(saved) =>
          updateBook({
            id: saved.id,
            title: saved.title,
            author: saved.author,
            coverPath: saved.coverPath,
            ...(saved.dailyGoal !== undefined ? { dailyGoal: saved.dailyGoal } : {}),
            ...(saved.extras ? { extras: saved.extras } : {}),
          })
        }
      />

      {/* ---- Biblioteca por carpeta: elegir/escanear ---- */}
      <Dialog open={carpetaOpen} onOpenChange={(o) => !o && !escaneando && setCarpetaOpen(false)}>
        <DialogContent className="sm:max-w-lg" data-testid="folder-dialog">
          <DialogHeader>
            <DialogTitle className="font-display text-xl">{t("lib.folderTitle")}</DialogTitle>
            <DialogDescription>{t("lib.folderDesc")}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-2">
            <div className="grid gap-1.5">
              <Label htmlFor="folder-path">{t("lib.folderLabel")}</Label>
              <Input
                id="folder-path"
                value={carpetaDraft}
                onChange={(e) => setCarpetaDraft(e.target.value)}
                placeholder={t("lib.folderPlaceholder")}
                className="font-mono text-sm"
                aria-invalid={carpetaDraft.trim() !== "" && !/^[/~]/.test(carpetaDraft.trim())}
                aria-describedby={carpetaDraft.trim() !== "" && !/^[/~]/.test(carpetaDraft.trim()) ? "folder-path-error" : "folder-path-hint"}
                data-testid="folder-input"
              />
              <p className="text-xs text-muted-foreground">
                {carpetaActual ? t("lib.folderCurrent", { path: carpetaActual }) : t("lib.folderNone")}
              </p>
              {carpetaDraft.trim() !== "" && !/^[/~]/.test(carpetaDraft.trim()) ? (
                <p id="folder-path-error" className="text-xs font-medium text-destructive" role="alert">
                  {t("lib.folderPathError")}
                </p>
              ) : (
                <p id="folder-path-hint" className="text-xs text-muted-foreground">{t("lib.folderPathHint")}</p>
              )}
            </div>
          </div>
          <DialogFooter>
            <div className="flex w-full flex-wrap justify-end gap-2">
              {carpetaActual && (
                <Button variant="outline" className="gap-2" onClick={() => void escanear(null)} disabled={escaneando} data-testid="folder-rescan">
                  {escaneando ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                  {t("lib.folderRescan")}
                </Button>
              )}
              <Button variant="ghost" onClick={() => setCarpetaOpen(false)} disabled={escaneando}>
                {t("common.cancel")}
              </Button>
              <Button
                className="gap-2"
                onClick={() => void escanear(carpetaDraft.trim())}
                disabled={escaneando || !/^[/~]/.test(carpetaDraft.trim())}
                data-testid="folder-scan"
              >
                {escaneando && <Loader2 className="h-4 w-4 animate-spin" />}
                {t("lib.folderScan")}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ---- Re-vínculo: el fichero se movió y la dueña dice dónde está ---- */}
      <Dialog open={!!relinkTarget} onOpenChange={(o) => !o && !relinking && setRelinkTarget(null)}>
        <DialogContent className="sm:max-w-lg" data-testid="relink-dialog">
          <DialogHeader>
            <DialogTitle className="font-display text-xl">{t("lib.relinkTitle", { title: relinkTarget?.title ?? "" })}</DialogTitle>
            <DialogDescription>{t("lib.relinkDesc")}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-1.5 py-2">
            <Label htmlFor="relink-path">{t("lib.relinkLabel")}</Label>
            <Input
              id="relink-path"
              value={relinkDraft}
              onChange={(e) => setRelinkDraft(e.target.value)}
              placeholder={t("lib.relinkPlaceholder")}
              className="font-mono text-sm"
              aria-invalid={relinkDraft.trim() !== "" && !/^[/~]/.test(relinkDraft.trim())}
              aria-describedby={relinkDraft.trim() !== "" && !/^[/~]/.test(relinkDraft.trim()) ? "relink-path-error" : "relink-path-hint"}
              data-testid="relink-input"
            />
            {relinkDraft.trim() !== "" && !/^[/~]/.test(relinkDraft.trim()) ? (
              <p id="relink-path-error" className="text-xs font-medium text-destructive" role="alert">
                {t("lib.folderPathError")}
              </p>
            ) : (
              <p id="relink-path-hint" className="text-xs text-muted-foreground">{t("lib.folderPathHint")}</p>
            )}
          </div>
          <DialogFooter>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setRelinkTarget(null)} disabled={relinking}>
                {t("common.cancel")}
              </Button>
              <Button onClick={() => void relinkar()} disabled={relinking || !/^[/~]/.test(relinkDraft.trim())} className="gap-2" data-testid="relink-confirm">
                {relinking && <Loader2 className="h-4 w-4 animate-spin" />}
                {t("lib.relinkConfirm")}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ---- Meta diaria desde casa (la tarjeta de hábito es accionable) ---- */}
      <Dialog open={goalOpen} onOpenChange={(o) => !o && setGoalOpen(false)}>
        <DialogContent className="sm:max-w-sm" data-testid="goal-dialog">
          <DialogHeader>
            <DialogTitle className="font-display text-xl">{t("lib.goalTitle")}</DialogTitle>
            <DialogDescription>{t("config.dailyGoalHint")}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-1.5 py-2">
            <Label htmlFor="goal-input-lib">{t("lib.goalTitle")}</Label>
            <Input
              id="goal-input-lib"
              type="number"
              min={1}
              max={500}
              inputMode="numeric"
              value={goalDraft}
              onChange={(e) => setGoalDraft(e.target.value)}
              data-testid="goal-input-lib"
            />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setGoalOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              onClick={() => {
                const n = parseInt(goalDraft, 10);
                if (Number.isFinite(n)) setReading({ dailyGoal: Math.min(500, Math.max(1, n)) });
                setGoalOpen(false);
              }}
              data-testid="goal-save"
            >
              {t("lib.goalSave")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ---- Confirmaciones destructivas ---- */}
      <LibraryConfirmDialogs
        deleteTarget={deleteTarget}
        onClearDelete={() => setDeleteTarget(null)}
        onConfirmDelete={() => void confirmDelete()}
        resetTarget={resetTarget}
        onClearReset={() => setResetTarget(null)}
        onConfirmReset={() => void confirmReset()}
        resettingOne={resettingOne}
        resetAllOpen={resetAllOpen}
        onResetAllOpenChange={setResetAllOpen}
        onConfirmResetAll={() => void confirmResetAll()}
        resettingAll={resettingAll}
      />
    </div>
  );
}

function StatCard({
  icon,
  label,
  value,
  hint,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  hint: string;
  /** si viene, la tarjeta es un botón (p. ej. editar la meta diaria desde casa) */
  onClick?: () => void;
}) {
  const contenido = (
    <>
      <div className="mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
        <span className="shrink-0">{icon}</span>
        <span className="min-w-0 leading-snug">{label}</span>
        {onClick && <Pencil className="ml-auto h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />}
      </div>
      <div className="mt-auto font-display text-2xl font-semibold tabular-nums">{value}</div>
      <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div>
    </>
  );
  /* flex-col + mt-auto en el valor: cuando una etiqueta envuelve a 2 líneas
     y la vecina no, los valores de la fila 2×2 siguen alineados por abajo. */
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="brutal flex w-full flex-col bg-card p-4 text-left transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {contenido}
      </button>
    );
  }
  return <div className="brutal flex flex-col bg-card p-4">{contenido}</div>;
}
