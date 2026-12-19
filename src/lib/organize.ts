// Organizer: rules, plans, apply and undo.

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type OrganizeScope, type PlanItem, type RuleInput, type TemplateInput } from "./api";
import { plural } from "./format";
import { queryKeys } from "./queries";
import { markUndone } from "./lastBatch";
import { toast } from "./toast";

import { t } from "../i18n";
export function useRules() {
  return useQuery({
    queryKey: [...queryKeys.organize, "rules"],
    queryFn: api.ruleList,
  });
}

export function useTemplates() {
  return useQuery({
    queryKey: [...queryKeys.organize, "templates"],
    queryFn: api.templateList,
  });
}

export function useSavedTemplate() {
  return useQuery({
    queryKey: [...queryKeys.organize, "template"],
    queryFn: api.organizeTemplate,
  });
}

/** A fresh plan every time it's asked for: the disk may have changed. */
export function usePlan(scope: OrganizeScope, template: string | null, enabled: boolean) {
  return useQuery({
    queryKey: [...queryKeys.organize, "plan", scope, template],
    queryFn: () => api.organizePlan(scope, template),
    enabled,
    staleTime: 0,
    gcTime: 0,
    placeholderData: keepPreviousData,
  });
}

export function useBatches(rootId: number | null) {
  return useQuery({
    queryKey: [...queryKeys.organize, "batches", rootId],
    queryFn: () => api.organizeBatches(rootId),
  });
}

/** Files moved: every list that shows paths or counts may be stale. */
function useRefreshAfterMoves() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: queryKeys.organize });
    void qc.invalidateQueries({ queryKey: queryKeys.files });
    void qc.invalidateQueries({ queryKey: queryKeys.roots });
    void qc.invalidateQueries({ queryKey: queryKeys.workspaces });
    void qc.invalidateQueries({ queryKey: queryKeys.scripts });
  };
}

export function useApply() {
  const refresh = useRefreshAfterMoves();
  return useMutation({
    mutationFn: ({ items, template }: { items: PlanItem[]; template: string }) => api.organizeApply(items, template),
    onSettled: refresh,
  });
}

export function useUndo() {
  const refresh = useRefreshAfterMoves();
  return useMutation({ mutationFn: api.organizeUndo, onSettled: refresh });
}

/**
 * Undoes one or more batches and says how it went in a toast. Resolves to
 * whether the call went through, so callers can clear what they were showing.
 */
export function useUndoBatches() {
  const undo = useUndo();
  const run = (batches: number[]) =>
    Promise.all(batches.map((b) => undo.mutateAsync(b)))
      .then((reports) => {
        const left = reports.flatMap((r) => r.skipped);
        toast(
          left.length
            ? t("Put back {files}; {left} changed since and stayed", {
                files: plural(
                  reports.reduce((n, r) => n + r.restored, 0),
                  "file",
                ),
                left: left.length,
              })
            : t("Everything is back where it was"),
          { error: left.length > 0 },
        );
        markUndone(batches);
        return true;
      })
      .catch((e: Error) => {
        toast(e.message, { error: true });
        return false;
      });
  return { run, pending: undo.isPending };
}

function useRuleMutation<A, R>(fn: (a: A) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.organize }),
  });
}

export const useCreateRule = () => useRuleMutation((input: RuleInput) => api.ruleCreate(input));
export const useUpdateRule = () =>
  useRuleMutation(({ id, input }: { id: number; input: RuleInput }) => api.ruleUpdate(id, input));
export const useDeleteRule = () => useRuleMutation((id: number) => api.ruleDelete(id));

// Deleting or renaming a template changes which one a workspace shows.
function useTemplateMutation<A, R>(fn: (a: A) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: queryKeys.organize }),
        qc.invalidateQueries({ queryKey: queryKeys.workspaces }),
      ]),
  });
}

export const useCreateTemplate = () => useTemplateMutation((input: TemplateInput) => api.templateCreate(input));
export const useUpdateTemplate = () =>
  useTemplateMutation(({ id, input }: { id: number; input: TemplateInput }) => api.templateUpdate(id, input));
export const useDeleteTemplate = () => useTemplateMutation((id: number) => api.templateDelete(id));
