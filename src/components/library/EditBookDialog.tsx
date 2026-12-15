"use client";

import { useEffect, useRef, useState } from "react";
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
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { useCoverManager } from "@/hooks/use-cover-manager";
import { useI18n } from "@/lib/i18n";
import { searchAuthors, searchSynopsis } from "@/lib/book-metadata";
import type { BookExtras, BookSynopsis } from "@/core/types";
import { BadgeCheck, BookOpen, ImagePlus, Loader2, Search, Sparkles } from "lucide-react";

interface EditBookDialogProps {
  book: {
    id: string;
    title: string;
    author: string | null;
    coverPath: string | null;
    /** meta diaria propia del libro; null = hereda el mínimo global */
    dailyGoal: number | null;
    extras?: BookExtras | null;
  } | null;
  /** mínimo diario global (placeholder y herencia del campo de meta) */
  defaultGoal: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** devuelve el libro actualizado (ficha y/o portada) para refrescar la biblioteca */
  onSaved: (book: {
    id: string;
    title: string;
    author: string | null;
    coverPath: string | null;
    dailyGoal?: number | null;
    extras?: BookExtras;
  }) => void;
}

/** Portada actual del libro (o marcador si no tiene) */
function CoverPreview({ cover }: { cover: string | null }) {
  const { t } = useI18n();
  return (
    <div className="flex h-36 w-24 shrink-0 items-center justify-center overflow-hidden border border-border bg-secondary">
      {cover ? (
        <img src={cover} alt={t("edit.coverAlt")} className="h-full w-full object-cover" data-testid="edit-cover-preview" />
      ) : (
        <BookOpen className="h-7 w-7 text-muted-foreground" />
      )}
    </div>
  );
}

/** meta escrita a mano: vacío = heredar (null); si no, tope al rango 1-500 */
function parseGoalDraft(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const v = parseInt(s, 10);
  if (!Number.isFinite(v)) return null;
  return Math.min(500, Math.max(1, v));
}

/**
 * Campo de meta diaria propia del diálogo de ficha: vacío = heredar el mínimo
 * global. El borrador vive aquí; el padre recibe el valor ya parseado.
 */
function GoalField({
  book,
  defaultGoal,
  onChange,
}: {
  book: { dailyGoal: number | null } | null;
  defaultGoal: number;
  onChange: (v: number | null) => void;
}) {
  const { t } = useI18n();
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? (book?.dailyGoal != null ? String(book.dailyGoal) : "");
  return (
    <div className="grid gap-1.5">
      <Label htmlFor="edit-daily-goal">{t("edit.goal")}</Label>
      <Input
        id="edit-daily-goal"
        type="number"
        min={1}
        max={500}
        value={shown}
        onChange={(e) => {
          setDraft(e.target.value);
          onChange(parseGoalDraft(e.target.value));
        }}
        placeholder={t("edit.goalPlaceholder", { n: defaultGoal })}
        className="w-36"
        data-testid="edit-daily-goal"
      />
      <p className="text-xs text-muted-foreground">{t("edit.goalHint", { n: defaultGoal })}</p>
    </div>
  );
}

/** Aviso de validez para insignias según título + autor */
function EligibilityBadge({ metaValid }: { metaValid: boolean }) {
  const { t } = useI18n();
  return (
    <div
      className={`flex items-center gap-2 border px-3 py-2 text-xs ${
        metaValid ? "border-primary/30 bg-primary/8 text-foreground" : "border-border/60 text-muted-foreground"
      }`}
      data-testid="edit-eligibility"
    >
      {metaValid ? (
        <>
          <BadgeCheck className="h-4 w-4 shrink-0 text-primary" />
          <span>
            {t("edit.eligibleOk")}
          </span>
        </>
      ) : (
        <>
          <BookOpen className="h-4 w-4 shrink-0" />
          <span>{t("edit.eligibleNo")}</span>
        </>
      )}
    </div>
  );
}

/**
 * Personalización del libro: título y autor a mano (validez de la insignia)
 * y portada real buscada en APIs gratuitas — solo cuando hay título + autor.
 */
export function EditBookDialog({ book, defaultGoal, open, onOpenChange, onSaved }: EditBookDialogProps) {
  const { toast } = useToast();
  const { t } = useI18n();
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [goalValue, setGoalValue] = useState<number | null>(null);
  const [synopsisDraft, setSynopsisDraft] = useState("");
  const [searchingSynopsis, setSearchingSynopsis] = useState(false);
  const [synopsisMsg, setSynopsisMsg] = useState<string | null>(null);
  const [authorResults, setAuthorResults] = useState<string[]>([]);
  const [searchingAuthors, setSearchingAuthors] = useState(false);
  const [authorMsg, setAuthorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // evita re-buscar la portada en cada guardado si la ficha no cambió
  const metaSnapshot = useRef<{ title: string; author: string }>({ title: "", author: "" });
  // la sinopsis encontrada manda hasta que el lector la toca a mano
  const synopsisSourceRef = useRef<BookSynopsis["source"] | null>(null);
  const manualSynopsisRef = useRef(false);

  useEffect(() => {
    if (!open || !book) return;
    setTitle(book.title);
    setAuthor(book.author ?? "");
    setGoalValue(book.dailyGoal);
    setSynopsisDraft(book.extras?.synopsis?.text ?? "");
    setAuthorResults([]);
    setAuthorMsg(null);
    setSearchingAuthors(false);
    synopsisSourceRef.current = book.extras?.synopsis?.source ?? null;
    manualSynopsisRef.current = false;
    metaSnapshot.current = { title: book.title, author: book.author ?? "" };
    setSaving(false);
  }, [open, book]);

  const { cover, searching, importing, fileRef, runCoverSearch, onPickFile } = useCoverManager({
    open,
    book,
    title,
    author,
    onSaved,
  });

  const metaValid = !!title.trim() && !!author.trim();
  const busy = saving || searching || importing || searchingSynopsis || searchingAuthors;

  /** Suggest authors from the current title; nothing is written until chosen. */
  const buscarAutores = async () => {
    if (!title.trim()) return;
    setSearchingAuthors(true);
    setAuthorMsg(null);
    try {
      const names = await searchAuthors(title);
      setAuthorResults(names);
      if (names.length === 0) setAuthorMsg(t("edit.authorNotFound"));
    } finally {
      setSearchingAuthors(false);
    }
  };

  /** Acción explícita: propone un texto; guardarlo sigue siendo decisión del lector. */
  const buscarSinopsis = async () => {
    if (!title.trim()) return;
    setSearchingSynopsis(true);
    setSynopsisMsg(null);
    try {
      const hit = await searchSynopsis(title, author);
      if (hit) {
        setSynopsisDraft(hit.text);
        synopsisSourceRef.current = hit.source;
        manualSynopsisRef.current = false;
        setSynopsisMsg(
          t("edit.synopsisFound", {
            source:
              hit.source === "googlebooks"
                ? "Google Books"
                : hit.source === "openlibrary"
                  ? "Open Library"
                  : hit.source,
          }),
        );
      } else {
        setSynopsisMsg(t("edit.synopsisNotFound"));
      }
    } finally {
      setSearchingSynopsis(false);
    }
  };

  const save = async () => {
    if (!book) return;
    const trimmed = title.trim();
    if (!trimmed) {
      toast({ title: t("edit.titleRequired"), variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      const changedMeta =
        trimmed !== metaSnapshot.current.title || author.trim() !== metaSnapshot.current.author;
      const res = await fetch(`/api/books/${book.id}/meta`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: trimmed, author: author.trim() || null, dailyGoal: goalValue }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? t("edit.errorSaving"));

      // La edición manual manda; la búsqueda automática solo entra cuando
      // cambió la ficha y aún no había sinopsis (nunca pisa texto del lector).
      const extras: BookExtras = { ...(book.extras ?? {}) };
      let draft = synopsisDraft.trim();
      if (!draft && changedMeta && !book.extras?.synopsis) {
        const hit = await searchSynopsis(trimmed, author.trim());
        if (hit) {
          draft = hit.text;
          synopsisSourceRef.current = hit.source;
        }
      }
      if (draft) {
        extras.synopsis = {
          text: draft,
          source: manualSynopsisRef.current
            ? "manual"
            : synopsisSourceRef.current ?? book.extras?.synopsis?.source ?? "manual",
        };
      } else {
        delete extras.synopsis;
      }
      // `extras` ya viaja por PATCH /api/books/:id y se espeja en el motor
      // offline: sin columna nueva y sin cambio de contrato. Un fallo aquí no
      // puede pintar en la tarjeta una sinopsis que no se guardó.
      const extrasRes = await fetch(`/api/books/${book.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ extras }),
      }).catch(() => null);
      const extrasGuardado = extrasRes?.ok === true;

      onSaved({
        id: book.id,
        title: data.book.title as string,
        author: (data.book.author ?? null) as string | null,
        coverPath: cover,
        dailyGoal: (data.book.dailyGoal ?? null) as number | null,
        ...(extrasGuardado ? { extras } : {}),
      });
      if (extrasGuardado) {
        toast({ title: t("edit.savedToast"), description: metaValid ? t("edit.savedOk") : t("edit.savedNo") });
      } else {
        toast({ title: t("edit.saveError"), description: t("edit.tryAgain"), variant: "destructive" });
      }
      // Portada automática: solo si el usuario especificó título + autor y la ficha cambió
      if (extrasGuardado && changedMeta && metaValid) {
        await runCoverSearch(false);
      }
      onOpenChange(false);
    } catch (e) {
      toast({
        title: t("edit.saveError"),
        description: e instanceof Error ? e.message : t("edit.tryAgain"),
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="sm:max-w-lg" data-testid="edit-book-dialog">
        <DialogHeader>
          <DialogTitle className="font-display text-xl">{t("edit.title")}</DialogTitle>
          <DialogDescription>
            {t("edit.desc")}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-1">
          <div className="flex gap-4">
            <CoverPreview cover={cover} />
            <div className="grid flex-1 content-center gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="edit-title">{t("lib.title")}</Label>
                <Input
                  id="edit-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={t("lib.titlePlaceholder")}
                  data-testid="edit-title"
                />
              </div>
              <div className="grid gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="edit-author">{t("edit.author")}</Label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 gap-1 px-2 text-xs"
                    onClick={() => void buscarAutores()}
                    disabled={busy || searchingAuthors || !title.trim()}
                    data-testid="edit-search-author"
                  >
                    {searchingAuthors ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Search className="h-3.5 w-3.5" />
                    )}
                    {searchingAuthors ? t("edit.searchingAuthors") : t("edit.searchAuthor")}
                  </Button>
                </div>
                <Input
                  id="edit-author"
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  placeholder={t("lib.authorPlaceholder")}
                  data-testid="edit-author"
                />
                {authorResults.length > 0 && (
                  <div className="border border-border bg-background" data-testid="edit-author-results">
                    <p className="editorial-label border-b border-border px-2.5 py-2 text-muted-foreground">
                      {t("edit.authorSuggestions")}
                    </p>
                    <div className="grid">
                      {authorResults.map((name) => (
                        <button
                          key={name}
                          type="button"
                          onClick={() => {
                            setAuthor(name);
                            setAuthorResults([]);
                            setAuthorMsg(null);
                          }}
                          className="flex items-center justify-between gap-3 px-2.5 py-2 text-left text-sm transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                          data-testid="edit-author-result"
                        >
                          <span>{name}</span>
                          <span className="editorial-label text-primary">{t("edit.useAuthor")}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {authorMsg && (
                  <p role="status" className="text-xs text-muted-foreground">
                    {authorMsg}
                  </p>
                )}
              </div>
            </div>
          </div>

          <EligibilityBadge metaValid={metaValid} />

          <GoalField book={book} defaultGoal={defaultGoal} onChange={setGoalValue} />

          <div className="grid gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="edit-synopsis">{t("edit.synopsis")}</Label>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 gap-1 text-xs"
                onClick={() => void buscarSinopsis()}
                disabled={busy || !title.trim()}
                data-testid="edit-search-synopsis"
              >
                {searchingSynopsis ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Search className="h-3.5 w-3.5" />
                )}
                {searchingSynopsis ? t("edit.searchingSynopsis") : t("edit.searchSynopsis")}
              </Button>
            </div>
            <Textarea
              id="edit-synopsis"
              rows={3}
              value={synopsisDraft}
              onChange={(e) => {
                setSynopsisDraft(e.target.value);
                manualSynopsisRef.current = true;
              }}
              placeholder={t("edit.synopsisPlaceholder")}
              data-testid="edit-synopsis"
            />
            {synopsisMsg && (
              <p role="status" className="text-xs text-muted-foreground">
                {synopsisMsg}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="gap-1.5"
              onClick={() => void runCoverSearch(false)}
              disabled={busy}
              data-testid="edit-search-cover"
            >
              {searching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5 text-primary" />}
              {searching ? t("edit.searching") : t("edit.searchCover")}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="gap-1.5"
              onClick={() => fileRef.current?.click()}
              disabled={busy}
              data-testid="edit-upload-cover"
            >
              {importing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="h-3.5 w-3.5" />}
              {t("edit.uploadImage")}
            </Button>
            <span className="ml-auto flex items-center gap-1 text-[11px] text-muted-foreground">
              <Search className="h-3 w-3" /> Open Library · Google Books
            </span>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                void onPickFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button onClick={() => void save()} disabled={busy || !title.trim()} className="gap-2" data-testid="edit-save">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {t("edit.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
