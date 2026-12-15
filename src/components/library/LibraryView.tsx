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
  isStreakReminderNative,
  reminderPromptDismissed,
  shouldShowReminderPrompt,
  syncReadingNotifications,
} from "@/lib/streak-reminder";
import { ReminderSetupDialog } from "@/components/library/ReminderSetupDialog";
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
} from "lucide-react";
import type { BookDTO } from "@/core/types";
import { AthenaMark } from "@/components/brand/AthenaMark";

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
  const { t, lang } = useI18n();
  const hydrated = useSettings((s) => s.hydrated);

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

  // Local reading notifications (Android): the chosen daily reminder plus the
  // automatic daily follow-up of books in progress. Reconcile whenever the
  // library, language or reminder time changes.
  const reminderTime = useSettings((s) => s.reading.streakReminderTime);
  useEffect(() => {
    if (!hydrated || books === null) return;
    void syncReadingNotifications({ streak: stats.streak, books });
  }, [hydrated, books, stats.streak, reminderTime, lang]);

  // A permission or setting changed outside the app does not remount the
  // library; reconcile once more whenever the app comes back to the front.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== "visible" || !hydrated || books === null) return;
      void syncReadingNotifications({ streak: stats.streak, books });
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [hydrated, books, stats.streak, lang]);

  // First-run reminder dialog (APK only): asks for the daily hour once, and
  // only requests the OS notification permission when the user taps activate.
  const [reminderPromptDismissedState, setReminderPromptDismissedState] = useState(() =>
    reminderPromptDismissed(),
  );
  const showReminderSetup =
    hydrated &&
    books !== null &&
    shouldShowReminderPrompt({
      native: isStreakReminderNative(),
      reminderTime,
      dismissed: reminderPromptDismissedState,
    });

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
    <div className="editorial-page chrome-safe-top">
      {/* Editorial masthead: typographic page on the left, classical plate
          on the right. Actions stay in the top rail on every breakpoint. */}
      <header className="editorial-masthead">
        <div className="editorial-topbar flex-wrap gap-x-3 gap-y-3">
          <div className="order-1 mr-auto flex items-center gap-3">
            <AthenaMark className="h-8 w-8 shrink-0 text-foreground" />
            <span className="editorial-label">Athena</span>
            <span className="editorial-meta hidden text-muted-foreground sm:inline">
              / {t("lib.yourBooks")}
            </span>
          </div>
          <div className="order-3 flex w-full items-center gap-2 sm:order-2 sm:w-auto">
            <Button size="sm" variant="outline" className="flex-1 gap-2 sm:flex-none" onClick={() => void abrirCarpeta()} data-testid="lib-carpeta">
              <FolderOpen className="h-4 w-4" /> {t("lib.folder")}
            </Button>
            <Button size="sm" className="flex-1 gap-2 sm:flex-none" onClick={() => fileInputRef.current?.click()}>
              <Plus className="h-4 w-4" /> {t("lib.addBook")}
            </Button>
          </div>
          <div className="order-2 flex items-center gap-1 sm:order-3">
            <LanguageMenu compact />
            <ThemeToggle />
            <HeroMenu onResetAll={() => setResetAllOpen(true)} />
          </div>
        </div>
        <div className="grid grid-cols-1 gap-8 py-8 lg:grid-cols-12 lg:gap-10 lg:py-12">
          <div className="flex flex-col justify-between gap-8 lg:col-span-8">
            <div>
              <h1 className="editorial-title text-foreground">Athena</h1>
              <div className="mt-8 border-t border-foreground/80 pt-5">
                <p className="editorial-lead text-foreground/80">{t("lib.heroSubtitle")}</p>
              </div>
            </div>
            <div className="hidden items-baseline justify-between gap-4 border-t border-border pt-4 lg:flex">
              <span className="editorial-label text-muted-foreground">{t("lib.yourBooks")}</span>
              <span className="editorial-meta text-foreground">
                {books === null ? "—" : String(visibleBooks?.length ?? books.length).padStart(2, "0")}
              </span>
            </div>
          </div>
          <figure className="editorial-photo relative min-h-[240px] border border-foreground/20 sm:min-h-[300px] lg:col-span-4 lg:min-h-[420px]">
            <img
              src="/editorial/athena-bust.jpg"
              alt=""
              className="absolute inset-0 h-full w-full object-cover object-[50%_22%]"
              loading="eager"
              decoding="async"
            />
            <figcaption className="absolute inset-x-4 bottom-4 z-10 flex items-end justify-between text-[10px] font-medium uppercase tracking-[0.14em] text-white/90">
              <span>Athena</span>
              <span className="font-mono normal-case tracking-normal text-white/70">vol. I</span>
            </figcaption>
          </figure>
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

      {/* ---- Library ledger ---- */}
      <section className="pt-10 pb-12">
        <h2 className="sr-only">{t("lib.yourBooks")}</h2>
        {books === null ? (
          <div className="book-ledger">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-36 border-b border-border" />
            ))}
          </div>
        ) : books.length === 0 && failed ? (
          <div className="border-y border-foreground/20 px-6 py-20 text-center" role="alert" data-testid="library-load-error">
            <h2 className="editorial-section-title">{t("lib.errorTitle")}</h2>
            <p className="font-serif-editorial mx-auto mt-3 max-w-md text-lg leading-snug text-muted-foreground">
              {t("lib.errorBody")}
            </p>
            <Button className="mt-6 gap-2" variant="outline" onClick={() => void fetchBooks()}>
              {t("lib.retryLoad")}
            </Button>
          </div>
        ) : books.length === 0 ? (
          <div className="border-y border-foreground/20 px-6 py-20 text-center">
            <h2 className="editorial-section-title">{t("lib.emptyTitle")}</h2>
            <p className="font-serif-editorial mx-auto mt-3 max-w-md text-lg leading-snug text-muted-foreground">
              {t("lib.emptyBody")}
            </p>
            <Button className="mt-6 gap-2" onClick={() => fileInputRef.current?.click()}>
              <Plus className="h-5 w-5" /> {t("lib.addBook")}
            </Button>
          </div>
        ) : (
          <>
          {failed && (
            <div className="mb-6 flex flex-wrap items-center gap-2 border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm" role="alert" data-testid="library-refresh-error">
              <span className="flex-1">{t("lib.errorBody")}</span>
              <Button variant="outline" size="sm" onClick={() => void fetchBooks()}>
                {t("lib.retryLoad")}
              </Button>
            </div>
          )}
          {books.length > 1 && (
            <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-0 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <Input
                  ref={searchRef}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t("lib.searchPh")}
                  aria-label={t("lib.searchPh")}
                  className="h-11 border-0 border-b border-transparent bg-transparent pl-7 pr-11 text-base focus-visible:border-foreground focus-visible:ring-0"
                  data-testid="library-search"
                />
                <kbd aria-hidden="true" className="pointer-events-none absolute right-0 top-1/2 -translate-y-1/2 rounded-none border border-border bg-transparent px-1.5 font-mono text-[11px] text-muted-foreground">
                  /
                </kbd>
              </div>
              <select
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as "continue" | "title" | "added")}
                aria-label={t("lib.sortAria")}
                className="h-11 shrink-0 border-0 border-b border-border bg-transparent px-0 text-xs font-semibold uppercase tracking-[0.1em] focus:outline-none sm:min-w-40"
                data-testid="library-sort"
              >
                <option value="continue">{t("lib.sortContinue")}</option>
                <option value="title">{t("lib.sortTitle")}</option>
                <option value="added">{t("lib.sortAdded")}</option>
              </select>
            </div>
          )}
          {(visibleBooks ?? []).length === 0 ? (
            <div className="flex flex-col items-center gap-3 border-y border-border px-4 py-16 text-center" data-testid="library-search-empty">
              <p className="font-serif-editorial text-lg text-muted-foreground">{t("lib.searchEmpty")}</p>
              <Button variant="outline" size="sm" className="min-h-11 sm:min-h-9" onClick={() => setQuery("")}>
                {t("lib.searchClear")}
              </Button>
            </div>
          ) : (
          <div className="book-ledger">
            {(visibleBooks ?? []).map((book) => (
              <BookCard
                key={book.id}
                book={book}
                segments={book.milestones ?? rail.segments}
                theme={rail.theme}
                onOpen={() => onOpen(book)}
                onDelete={() => setDeleteTarget(book)}
                onEdit={() => setEditTarget(book)}
                onFindAuthor={() => setEditTarget(book)}
                onReset={() => setResetTarget(book)}
                onRelink={book.fileMissingAt ? () => selectRelink(book) : undefined}
              />
            ))}
          </div>
          )}
          </>
        )}
      </section>

      {/* ---- Franja de hábitos (bajo los libros: retomar manda) ---- */}
      {!sinLibros && (
        <section className="mb-12 grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-10">
          <figure className="editorial-photo editorial-photo--warm relative hidden min-h-[280px] border border-foreground/20 lg:col-span-4 lg:block">
            <img
              src="/editorial/parthenon.jpg"
              alt=""
              className="absolute inset-0 h-full w-full object-cover object-center"
              decoding="async"
            />
          </figure>
          <div className="lg:col-span-8">
            <div className="grid grid-cols-2 border-t border-foreground/80 sm:grid-cols-4">
              <StatCard icon={<Flame className="h-4 w-4 text-primary" />} label={t("lib.streak")} value={`${stats.streak} ${stats.streak === 1 ? t("lib.day1") : t("dayN")}`} hint={stats.readToday ? t("lib.streakToday") : stats.streak > 0 ? t("lib.streakKeep") : t("lib.streakStart")} />
              <StatCard icon={<Target className="h-4 w-4 text-primary" />} label={t("lib.dailyGoal")} value={`${stats.pagesToday}/${dailyGoal} ${t("lib.pagesShort")}`} hint={stats.pagesToday >= dailyGoal ? t("lib.goalDone") : t("lib.goalLeft", { n: Math.max(0, dailyGoal - stats.pagesToday) })} onClick={() => { setGoalDraft(String(dailyGoal)); setGoalOpen(true); }} />
              <StatCard icon={<Clock3 className="h-4 w-4 text-primary" />} label={t("lib.timeToday")} value={formatMinutes(stats.minutesToday)} hint={t("lib.timeHint")} />
              <StatCard icon={<Trophy className="h-4 w-4 text-primary" />} label={t("lib.finished")} value={String(stats.finished)} hint={t("lib.finishedHint", { n: books?.length ?? 0 })} />
            </div>
          </div>
        </section>
    )}

      {!sinLibros && (
        <>
        {/* ---- Calendario de la racha ---- */}
        {stats.streak === 0 && !stats.readToday && stats.streakState.readDays.size > 0 && (
          <p
            className="editorial-notice mx-auto mb-6 w-full max-w-xl px-4 py-3 text-center text-sm text-muted-foreground"
            data-testid="streak-ended-banner"
          >
            {t("lib.streakEnded")}
          </p>
        )}
        <div className="mb-12 grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-10">
          <div className="lg:col-span-7">
            <StreakCalendar state={stats.streakState} today={new Date()} />
          </div>
          {books !== null && books.length > 0 && (
            <div className="lg:col-span-5">
              <BadgeShelf books={books} onOpen={onOpen} />
            </div>
          )}
        </div>
        </>
      )}

      {/* ---- Zona de subida ---- */}
      {!sinLibros && (
      <section
        className={`mb-8 flex flex-wrap items-center justify-between gap-3 border-y border-border px-0 py-5 transition-colors ${
          dragOver ? "border-primary bg-primary/5" : ""
        }`}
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
            <UploadCloud className="h-5 w-5 shrink-0 text-muted-foreground" />
            <p className="flex-1 text-sm text-muted-foreground">
              {t("lib.dropPre")}<span className="text-foreground font-medium">{t("lib.dropFormats")}</span>{t("lib.dropMid")}{" "}
              <button className="text-primary underline decoration-primary/40 underline-offset-4 transition-colors hover:decoration-primary" onClick={() => fileInputRef.current?.click()}>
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
                  className="h-36 w-auto border border-border"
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

      <ReminderSetupDialog
        open={showReminderSetup}
        onDone={() => setReminderPromptDismissedState(true)}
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
      <div className="editorial-label flex items-center gap-2 text-muted-foreground">
        <span className="shrink-0">{icon}</span>
        <span className="min-w-0 leading-snug">{label}</span>
        {onClick && <Pencil className="ml-auto h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />}
      </div>
      <div className="mt-auto pt-6 font-display text-[clamp(1.5rem,2.1vw,2.1rem)] font-semibold leading-none tracking-[-0.05em] tabular-nums">{value}</div>
      <div className="mt-2 font-serif-editorial text-base leading-tight text-muted-foreground">{hint}</div>
    </>
  );
  /* flex-col + mt-auto en el valor: cuando una etiqueta envuelve a 2 líneas
     y la vecina no, los valores de la fila 2×2 siguen alineados por abajo. */
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="flex min-h-[8.5rem] w-full flex-col border-b border-border px-0 py-5 text-left transition-colors hover:bg-foreground/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:border-b-0 sm:border-r sm:px-4 sm:last:border-r-0"
      >
        {contenido}
      </button>
    );
  }
  return <div className="flex min-h-[8.5rem] flex-col border-b border-border px-0 py-5 sm:border-b-0 sm:border-r sm:px-4 sm:last:border-r-0">{contenido}</div>;
}
