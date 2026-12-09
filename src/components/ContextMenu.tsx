// The window's own right-click menu, in place of the webview's default one.
// Places that bring their own menu (file rows, pinned cards) call
// preventDefault first and are left alone.

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "../lib/toast";

type Field = HTMLInputElement | HTMLTextAreaElement;

type Target = {
  x: number;
  y: number;
  selection: string;
  field: Field | null;
  editable: boolean;
  link: string | null;
};

const TEXT_INPUTS = new Set(["text", "search", "url", "tel", "email", "password", "number", ""]);

function fieldOf(el: Element | null): Field | null {
  const f = el?.closest("input, textarea") as Field | null;
  if (!f) return null;
  if (f instanceof HTMLInputElement && !TEXT_INPUTS.has(f.type)) return null;
  return f;
}

function selectionIn(field: Field | null): string {
  if (field) {
    const { selectionStart: a, selectionEnd: b } = field;
    return a != null && b != null ? field.value.slice(a, b) : "";
  }
  return window.getSelection()?.toString() ?? "";
}

export function ContextMenuHost() {
  const [t, setT] = useState<Target | null>(null);

  useEffect(() => {
    const onMenu = (e: MouseEvent) => {
      if (e.defaultPrevented) return; // someone else owns this menu
      e.preventDefault();
      const el = e.target instanceof Element ? e.target : null;
      const field = fieldOf(el);
      const editable = field
        ? !field.readOnly && !field.disabled
        : !!el?.closest("[contenteditable='true'], [contenteditable='']");
      setT({
        x: e.clientX,
        y: e.clientY,
        selection: selectionIn(field),
        field,
        editable,
        link: el?.closest("a[href]")?.getAttribute("href") ?? null,
      });
    };
    window.addEventListener("contextmenu", onMenu);
    return () => window.removeEventListener("contextmenu", onMenu);
  }, []);

  return t ? <Menu {...t} onClose={() => setT(null)} /> : null;
}

function Menu({ x, y, selection, field, editable, link, onClose }: Target & { onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });
  const hasSel = selection.length > 0;

  useLayoutEffect(() => {
    const el = ref.current!;
    const r = el.getBoundingClientRect();
    setPos({
      left: Math.max(8, Math.min(x, window.innerWidth - r.width - 8)),
      top: y + r.height > window.innerHeight - 8 ? Math.max(8, y - r.height) : y,
    });
    el.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();

    const away = (e: Event) => {
      if (!el.contains(e.target as Node)) onClose();
    };
    document.addEventListener("pointerdown", away, true);
    window.addEventListener("blur", onClose);
    window.addEventListener("resize", onClose);
    document.addEventListener("scroll", onClose, true);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      window.removeEventListener("blur", onClose);
      window.removeEventListener("resize", onClose);
      document.removeEventListener("scroll", onClose, true);
    };
  }, [x, y, onClose]);

  const refocus = () => field?.focus();
  const run = (fn: () => void | Promise<unknown>) => () => {
    onClose();
    Promise.resolve(fn()).catch((e) => toast(e instanceof Error ? e.message : String(e), { error: true }));
  };

  const copy = async () => {
    await navigator.clipboard.writeText(selection);
    toast("Copied");
  };
  const cut = async () => {
    await navigator.clipboard.writeText(selection);
    refocus();
    document.execCommand("delete");
  };
  const paste = async () => {
    const text = await navigator.clipboard.readText();
    refocus();
    document.execCommand("insertText", false, text);
  };
  const selectAll = () => {
    if (field) {
      field.focus();
      field.select();
    } else {
      document.execCommand("selectAll");
    }
  };

  function onKeyDown(e: React.KeyboardEvent) {
    const items = [...ref.current!.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "Escape" || e.key === "Tab") {
      e.preventDefault();
      onClose();
      refocus();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      items[(i + 1) % items.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      items[(i - 1 + items.length) % items.length]?.focus();
    }
  }

  return (
    <div ref={ref} className="menu" role="menu" aria-label="Quick actions" style={pos} onKeyDown={onKeyDown}>
      {editable && (
        <Item onClick={run(cut)} disabled={!hasSel}>
          Cut
        </Item>
      )}
      <Item onClick={run(copy)} disabled={!hasSel}>
        Copy
      </Item>
      {editable && <Item onClick={run(paste)}>Paste</Item>}
      <Item onClick={run(selectAll)}>Select all</Item>
      {link && (
        <>
          <div className="menu-sep" role="separator" />
          <Item
            onClick={run(async () => {
              await navigator.clipboard.writeText(link);
              toast("Link copied");
            })}
          >
            Copy link
          </Item>
        </>
      )}
      <div className="menu-sep" role="separator" />
      <Item onClick={run(() => window.history.back())}>Back</Item>
      <Item onClick={run(() => window.history.forward())}>Forward</Item>
      <Item onClick={run(() => window.location.reload())}>Reload</Item>
    </div>
  );
}

function Item({ children, onClick, disabled }: { children: ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button role="menuitem" className="menu-item" onClick={onClick} disabled={disabled}>
      {children}
    </button>
  );
}
