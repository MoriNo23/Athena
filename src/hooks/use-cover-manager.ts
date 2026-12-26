"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useToast } from "@/hooks/use-toast";
import { searchCover, uploadCover, type CoverHit, type UploadedCoverBook } from "@/lib/cover-search";
import { portadaUrlDe } from "@/core/cover";
import { useI18n } from "@/lib/i18n";

type CoverSource = "openlibrary" | "googlebooks";

function sourceLabel(source: CoverSource): string {
  return source === "openlibrary" ? "Open Library" : "Google Books";
}

/**
 * Portada del libro: búsqueda automática en APIs gratuitas (solo con título +
 * autor) y subida manual de imagen. Aplica al instante vía /api/books/[id]/cover
 * y avisa con tostadas; los estados searching/importing bloquean el diálogo.
 */
export function useCoverManager(opts: {
  open: boolean;
  book: { id: string; title: string; author: string | null; coverPath: string | null } | null;
  title: string;
  author: string;
  onSaved: (book: {
    id: string;
    coverPath: string;
    title?: string;
    author?: string | null;
  }) => void;
}) {
  const { open, book, title, author, onSaved } = opts;
  const { toast } = useToast();
  const { t } = useI18n();
  const [cover, setCover] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [importing, setImporting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  /** La portada la sirve la app (change ficheros-servidos-por-la-app): el
      estático de public/ no existe para ficheros creados tras el arranque.
      En la app APK el motor offline responde la subida con la portada como
      data URL (las <img> no pasan por fetch): se usa tal cual. */
  const urlPortada = (coverPath: string | null, bust = false): string | null =>
    portadaUrlDe({ id: book?.id ?? "", coverPath }, bust ? Date.now() : undefined);

  /** Refleja la portada persistida en la vista previa y en la biblioteca. */
  const aplicarPortada = (coverPath: string, serverBook?: UploadedCoverBook) => {
    if (!book) return;
    // bust: la URL /api/books/[id]/cover es la misma pero la imagen cambió
    setCover(urlPortada(coverPath, true));
    onSaved({
      id: book.id,
      coverPath,
      // solo metadatos persistidos que devuelve el servidor, nunca el borrador
      ...(serverBook?.title !== undefined ? { title: serverBook.title } : {}),
      ...(serverBook && "author" in serverBook ? { author: serverBook.author ?? null } : {}),
    });
  };

  // al abrir el diálogo, la portada parte de la actual del libro
  useEffect(() => {
    if (!open || !book) return;
    setCover(urlPortada(book.coverPath));
    setSearching(false);
    setImporting(false);
  }, [open, book]);

  /** Sube/aplica el hit encontrado y avisa; devuelve si la portada quedó aplicada */
  const applyHit = useCallback(
    async (hit: CoverHit): Promise<boolean> => {
      if (!book || !hit) return false;
      const up = await uploadCover(book.id, hit);
      if (!up.ok || !up.coverPath) {
        toast({
          title: t("cover.applyFailTitle"),
          description: t("edit.tryAgain"),
          variant: "destructive",
        });
        return false;
      }
      aplicarPortada(up.coverPath, up.book);
      const src = sourceLabel(hit.source);
      toast({
        title: t("cover.updatedTitle"),
        description: hit.downloaded
          ? t("cover.downloadedBody", { src })
          : t("cover.linkedBody", { src }),
      });
      return true;
    },
    [book, onSaved, toast, t]
  );

  /** Busca la portada en la API y la aplica al libro; silent = sin tostadas de aviso */
  const runCoverSearch = useCallback(
    async (silent = false): Promise<boolean> => {
      if (!book) return false;
      const meta = { title: title.trim(), author: author.trim() };
      if (!meta.title || !meta.author) {
        if (!silent) {
          toast({
            title: t("cover.missingTitle"),
            description: t("cover.missingBody"),
          });
        }
        return false;
      }
      setSearching(true);
      try {
        const hit = await searchCover(meta.title, meta.author);
        if (!hit) {
          if (!silent) {
            toast({
              title: t("cover.noResultsTitle"),
              description: t("cover.noResultsBody"),
            });
          }
          return false;
        }
        return await applyHit(hit);
      } catch {
        if (!silent) {
          toast({
            title: t("cover.searchFailTitle"),
            description: t("cover.searchFailBody"),
          });
        }
        return false;
      } finally {
        setSearching(false);
      }
    },
    [book, title, author, applyHit, toast, t]
  );

  /** Portada manual: sube la imagen elegida y la aplica al instante */
  const onPickFile = useCallback(
    async (file: File | undefined | null) => {
      if (!book || !file) return;
      if (!file.type.startsWith("image/")) {
        toast({ title: t("cover.notImage"), variant: "destructive" });
        return;
      }
      setImporting(true);
      try {
        const up = await uploadCover(book.id, { blob: file, url: "" });
        if (!up.ok || !up.coverPath) throw new Error(up.error ?? t("cover.uploadError"));
        aplicarPortada(up.coverPath, up.book);
        toast({ title: t("cover.appliedTitle"), description: t("cover.appliedBody") });
      } catch {
        toast({
          title: t("cover.imageFailTitle"),
          description: t("edit.tryAgain"),
          variant: "destructive",
        });
      } finally {
        setImporting(false);
      }
    },
    [book, onSaved, toast, t]
  );

  return { cover, searching, importing, fileRef, runCoverSearch, onPickFile };
}
