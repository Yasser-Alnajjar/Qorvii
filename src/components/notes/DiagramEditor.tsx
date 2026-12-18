import { useSyncExternalStore } from "react";
import ExcalidrawCanvas from "./ExcalidrawCanvas";

function subscribe(l: () => void) {
  const obs = new MutationObserver(l);
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => obs.disconnect();
}

const isDark = () => document.documentElement.dataset.theme === "dark";

/** The whiteboard, following the app's light or dark theme. */
export default function DiagramEditor({ initial, onChange }: { initial: string; onChange: (json: string) => void }) {
  const dark = useSyncExternalStore(subscribe, isDark);
  return <ExcalidrawCanvas initial={initial} onChange={onChange} theme={dark ? "dark" : "light"} />;
}
