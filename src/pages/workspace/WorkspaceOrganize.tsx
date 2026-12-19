import { useQueryClient } from "@tanstack/react-query";
import type { Workspace } from "../../lib/api";
import { useRoots } from "../../lib/queries";
import { queryKeys, useSetWorkspaceTemplate } from "../../lib/queries";
import { useSavedTemplate, useTemplates } from "../../lib/organize";
import { TemplateSelect } from "../../components/organize/TemplateSelect";
import { OrganizePanel } from "../../components/organize/OrganizePanel";

import { t, tx } from "../../i18n";
const noop = () => undefined;

/** The Organize tab: the plan for this workspace's files, in the page instead of a modal. */
export function WorkspaceOrganize({ ws }: { ws: Workspace }) {
  const roots = useRoots();
  const qc = useQueryClient();
  const setTemplate = useSetWorkspaceTemplate();
  const templates = useTemplates().data;
  const general = useSavedTemplate().data;
  const pattern = templates?.find((t) => t.id === ws.template_id)?.pattern ?? general;
  const hasManaged = !!roots.data?.some((r) => r.mode === "managed" && r.online);

  if (roots.data && !hasManaged) {
    return (
      <div className="empty-state">
        {t("Organize moves files, so it needs a folder in Managed mode that you can reach. Switch a folder to Managed under its Index and mode tab.")}</div>
    );
  }
  return (
    <div className="organize-tab">
      <div className="workspace-template-pick">
        <label>{t("Template for this workspace")}</label>
        <TemplateSelect
          value={ws.template_id}
          onChange={(id) =>
            setTemplate.mutate(
              { id: ws.id, templateId: id },
              {
                onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.organize }),
              },
            )
          }
          noneLabel={t("General template")}
        />
      </div>
      {pattern && (
        <p className="field-hint">
          {tx("Files here follow {pattern}. A rule with its own template still comes first.", { pattern: <code>{pattern}</code> })}
        </p>
      )}
      <OrganizePanel scope={{ workspace_id: ws.id }} title={ws.name} variant="tab" hideTemplate onClose={noop} />
    </div>
  );
}
