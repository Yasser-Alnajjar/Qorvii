/** Ctrl/⌘+A selects the text of the field being typed in, never the whole page. */
export function blockPageSelectAll() {
  window.addEventListener(
    "keydown",
    (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== "a") return;
      const el = e.target instanceof Element ? e.target : null;
      if (el?.closest("input, textarea, select, [contenteditable='true'], [contenteditable='']")) return;
      e.preventDefault();
    },
    true,
  );
}
