// Notes: queries and mutations. The open note's cache entry is replaced by
// what each save returns, so coming back to a note shows what was saved.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type Note, type NoteKind, type NotePatch } from "./api";
import { queryKeys } from "./queries";

import { t } from "../i18n";
export const KIND_LABELS: Record<NoteKind, string> = {
  markdown: t("Markdown"),
  diagram: t("Diagram"),
};

const noteKey = (id: number) => [...queryKeys.notes, "one", id] as const;

export function useNotes() {
  return useQuery({ queryKey: [...queryKeys.notes, "list"], queryFn: api.noteList });
}

export function useNote(id: number | null) {
  return useQuery({
    queryKey: noteKey(id ?? 0),
    queryFn: () => api.noteGet(id as number),
    enabled: id !== null,
  });
}

function useAfterSave() {
  const qc = useQueryClient();
  return (note: Note) => {
    qc.setQueryData(noteKey(note.id), note);
    return qc.invalidateQueries({ queryKey: [...queryKeys.notes, "list"] });
  };
}

export function useCreateNote() {
  const after = useAfterSave();
  return useMutation({ mutationFn: api.noteCreate, onSuccess: after });
}

export function useUpdateNote() {
  const after = useAfterSave();
  return useMutation({
    mutationFn: ({ id, patch }: { id: number; patch: NotePatch }) => api.noteUpdate(id, patch),
    onSuccess: after,
  });
}

export function useDeleteNote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.noteDelete,
    onSuccess: (_, id) => {
      qc.removeQueries({ queryKey: noteKey(id) });
      return qc.invalidateQueries({ queryKey: [...queryKeys.notes, "list"] });
    },
  });
}

const MARKDOWN_FILE = /\.(md|markdown|mdown|mkd|mdx|txt)$/i;

export type ImportedFile = { title: string; body: string };

/** Reads Markdown files the user picked. The title is the file's first
 * `# heading`, else its name without the extension. */
export async function readMarkdownFiles(files: File[]): Promise<ImportedFile[]> {
  const out: ImportedFile[] = [];
  for (const file of files) {
    if (!MARKDOWN_FILE.test(file.name)) continue;
    const body = await file.text();
    const heading = /^#\s+(.+?)\s*#*\s*$/m.exec(body)?.[1];
    out.push({ title: heading || file.name.replace(MARKDOWN_FILE, ""), body });
  }
  return out;
}
