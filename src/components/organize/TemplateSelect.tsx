import { useTemplates } from "../../lib/organize";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

import { t } from "../../i18n";
/** Picks a saved template, or none (the next level down is used then). */
export function TemplateSelect({
  value,
  onChange,
  noneLabel,
  label = t("Template"),
}: {
  value: number | null;
  onChange: (id: number | null) => void;
  noneLabel: string;
  label?: string;
}) {
  const templates = useTemplates().data ?? [];
  return (
    <Select
      value={value === null ? "none" : String(value)}
      onValueChange={(x) => onChange(x === "none" ? null : Number(x))}
    >
      <SelectTrigger aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="none">{noneLabel}</SelectItem>
        {templates.map((t) => (
          <SelectItem key={t.id} value={String(t.id)}>
            {t.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
