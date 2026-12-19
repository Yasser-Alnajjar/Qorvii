import { useEffectEvent, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { FileRow } from "../../lib/api";
import { dirOf, useSetPinned } from "../../lib/files";
import { REVEAL_LABEL, copyName, copyPath, fail, openFile, openTerminal, revealFile } from "../../lib/fileActions";

import { t } from "../../i18n";
export type MenuState = { file: FileRow; x: number; y: number };
export type DialogState = { kind: "assign" | "tags" | "ignore-file" | "ignore-folder" | "forget"; file: FileRow };

export function FileMenu({
  file,
  x,
  y,
  onClose,
  onDialog,
}: MenuState & { onClose: () => void; onDialog: (kind: DialogState["kind"]) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });
  const pin = useSetPinned();
  const there = file.online && !file.missing_since;
  const close = useEffectEvent(() => onClose());
  // A file right in an added folder has no folder of its own to ignore.
  const dir = dirOf(file.rel_path);
  const folderName = dir ? dir.slice(dir.lastIndexOf("/") + 1) : null;

  // Keep it inside the window, focus the first item, and close on the outside.
  useLayoutEffect(() => {
    const el = ref.current!;
    const r = el.getBoundingClientRect();
    setPos({
      left: Math.max(8, Math.min(x, window.innerWidth - r.width - 8)),
      top: y + r.height > window.innerHeight - 8 ? Math.max(8, y - r.height) : y,
    });
    el.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();

    const away = (e: Event) => {
      if (!el.contains(e.target as Node)) close();
    };
    const shut = () => close();
    document.addEventListener("pointerdown", away, true);
    window.addEventListener("blur", shut);
    window.addEventListener("resize", shut);
    document.addEventListener("scroll", shut, true);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      window.removeEventListener("blur", shut);
      window.removeEventListener("resize", shut);
      document.removeEventListener("scroll", shut, true);
    };
  }, [x, y]);

  const run = (fn: () => void) => () => {
    onClose();
    fn();
  };

  function onKeyDown(e: React.KeyboardEvent) {
    const items = [...ref.current!.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "Escape" || e.key === "Tab") {
      e.preventDefault();
      onClose();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      items[(i + 1) % items.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      items[(i - 1 + items.length) % items.length]?.focus();
    }
  }

  return (
    <div
      ref={ref}
      className="menu"
      role="menu"
      aria-label={t("Actions for {name}", { name: file.name })}
      style={pos}
      onKeyDown={onKeyDown}
    >
      <Item onClick={run(() => openFile(file))} disabled={!there}>
        {t("Open")}</Item>
      <Item onClick={run(() => revealFile(file))} disabled={!there}>
        {REVEAL_LABEL}
      </Item>
      <Item onClick={run(() => openTerminal(file))} disabled={!there}>
        {t("Open terminal in path")}</Item>
      <Item onClick={run(() => copyPath(file))}>{t("Copy path")}</Item>
      <Item onClick={run(() => copyName(file))}>{t("Copy name")}</Item>
      <div className="menu-sep" role="separator" />
      <Item
        onClick={run(() =>
          pin.mutate({ id: file.id, pinned: !file.pinned }, { onError: fail }),
        )}
      >
        {file.pinned ? t("Unpin") : t("Pin")}
      </Item>
      <Item onClick={run(() => onDialog("assign"))}>{t("Workspace…")}</Item>
      <Item onClick={run(() => onDialog("tags"))}>{t("Tags…")}</Item>
      <div className="menu-sep" role="separator" />
      {file.missing_since && <Item onClick={run(() => onDialog("forget"))}>{t("Forget this file…")}</Item>}
      <Item onClick={run(() => onDialog("ignore-file"))}>{t("Ignore this file…")}</Item>
      {folderName && (
        <Item onClick={run(() => onDialog("ignore-folder"))}>{t("Ignore folder “{folderName}”…", { folderName })}</Item>
      )}
    </div>
  );
}

function Item({
  children,
  onClick,
  disabled,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button role="menuitem" className="menu-item" onClick={onClick} disabled={disabled}>
      {children}
    </button>
  );
}
