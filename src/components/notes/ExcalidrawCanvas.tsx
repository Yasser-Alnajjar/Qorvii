import { useEffect, useMemo, useRef, useState } from "react";
import { Excalidraw, MainMenu, serializeAsJSON } from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import { DiagramHelp } from "./DiagramHelp";
import type { ExcalidrawInitialDataState } from "@excalidraw/excalidraw/types";

import { getLang, t } from "../../i18n";
type Props = { initial: string; onChange: (json: string) => void; theme: "light" | "dark" };

function parse(body: string): ExcalidrawInitialDataState | null {
  if (!body) return null;
  try {
    const d = JSON.parse(body);
    return {
      elements: d.elements ?? [],
      appState: { ...d.appState, collaborators: new Map() },
      files: d.files ?? {},
      scrollToContent: true,
    };
  } catch {
    return null;
  }
}

/** What identifies the drawing: change it and the note needs saving. Moving
 * the view or selecting things changes none of it. */
function signature(
  elements: readonly { id: string; version: number; isDeleted?: boolean }[],
  background: unknown,
  files: object,
) {
  const live = elements.filter((e) => !e.isDeleted);
  return `${background}|${Object.keys(files).sort().join(",")}|${live.map((e) => `${e.id}:${e.version}`).join(",")}`;
}

/** Excalidraw: shapes, arrows, text, sketches, images; pan and zoom. Loaded on
 * demand because it is large. */
export default function ExcalidrawCanvas({ initial, onChange, theme }: Props) {
  const [help, setHelp] = useState(false);
  const initialData = useMemo(() => parse(initial), [initial]);
  // The drawing as last saved. Null until the canvas reports its first state,
  // which is what was loaded, so opening a note never saves it again.
  const last = useRef<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const latest = useRef<{ json: string; sig: string } | null>(null);

  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });

  // A save waiting when the canvas goes away still happens.
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      if (latest.current) onChangeRef.current(latest.current.json);
    },
    [],
  );

  return (
    <div
      className="diagram-canvas"
      // "?" opens our shortcuts. Excalidraw's own Help is a list of links to
      // its websites, so its handler never sees the key.
      onKeyDownCapture={(e) => {
        const t = e.target;
        const typing =
          t instanceof HTMLElement && (t.isContentEditable || t instanceof HTMLTextAreaElement || t instanceof HTMLInputElement);
        if (e.key === "?" && !typing) {
          e.stopPropagation();
          e.preventDefault();
          setHelp(true);
        }
      }}
    >
      <Excalidraw
        initialData={initialData}
        theme={theme}
        langCode={getLang() === "ar" ? "ar-SA" : "en"}
        UIOptions={{ canvasActions: { loadScene: false, saveToActiveFile: false } }}
        onChange={(elements, appState, files) => {
          const sig = signature(elements, appState.viewBackgroundColor, files);
          if (last.current === null) last.current = sig;
          if (sig === last.current) {
            latest.current = null;
            return;
          }
          const live = elements.filter((e) => !e.isDeleted);
          const json = serializeAsJSON(live, appState, files, "local");
          latest.current = { json, sig };
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(() => {
            if (!latest.current) return;
            last.current = latest.current.sig;
            onChangeRef.current(latest.current.json);
            latest.current = null;
          }, 400);
        }}
      >
        {/* Only what works offline here: no Excalidraw+, GitHub, Discord or Help links. */}
        <MainMenu>
          <MainMenu.DefaultItems.SaveAsImage />
          <MainMenu.DefaultItems.ClearCanvas />
          <MainMenu.DefaultItems.ChangeCanvasBackground />
        </MainMenu>
      </Excalidraw>
      <button className="diagram-help-btn" onClick={() => setHelp(true)} aria-label={t("Shortcuts")} title={t("Shortcuts (?)")}>
        ?
      </button>
      {help && <DiagramHelp onClose={() => setHelp(false)} />}
    </div>
  );
}
