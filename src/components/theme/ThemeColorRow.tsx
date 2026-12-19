import { useState } from "react";
import { normalizeHex, type ColorKey } from "../../app/themes";

import { t } from "../../i18n";
type Props = {
  colorKey: ColorKey;
  label: string;
  hint: string;
  value: string;
  disabled: boolean;
  selected: boolean;
  onChange: (hex: string) => void;
  onHover: (key: ColorKey | null) => void;
  onSelect: (key: ColorKey) => void;
};

/** One colour: a swatch that opens the picker, and its hex code to type. */
export function ThemeColorRow({ colorKey, label, hint, value, disabled, selected, onChange, onHover, onSelect }: Props) {
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? value;
  const invalid = draft !== null && normalizeHex(draft) === null;

  function commit() {
    const hex = draft === null ? null : normalizeHex(draft);
    if (hex && hex !== value) onChange(hex);
    setDraft(null);
  }

  return (
    <div
      className={selected ? "color-row selected" : "color-row"}
      onMouseEnter={() => onHover(colorKey)}
      onMouseLeave={() => onHover(null)}
      onFocusCapture={() => onHover(colorKey)}
      onBlurCapture={() => onHover(null)}
      onClick={() => onSelect(colorKey)}
    >
      <label className="color-swatch" style={{ background: value }} title={t("Pick {toLowerCase}", { toLowerCase: label.toLowerCase() })}>
        <input
          type="color"
          value={value}
          disabled={disabled}
          aria-label={t("{label} colour", { label })}
          onChange={(e) => onChange(e.target.value)}
        />
      </label>
      <span className="color-text">
        <strong>{label}</strong>
        <span>{hint}</span>
      </span>
      <input
        className="input mono color-hex"
        value={text}
        disabled={disabled}
        maxLength={7}
        spellCheck={false}
        aria-label={t("{label} hex code", { label })}
        aria-invalid={invalid}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          if (e.key === "Escape") setDraft(null);
        }}
      />
    </div>
  );
}
