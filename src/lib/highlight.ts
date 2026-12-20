// Colours a script's text, as an editor does. Only the languages a script can
// be written in are bundled, so the app stays small and works offline.

import hljs from "highlight.js/lib/core";
import bash from "highlight.js/lib/languages/bash";
import javascript from "highlight.js/lib/languages/javascript";
import powershell from "highlight.js/lib/languages/powershell";
import python from "highlight.js/lib/languages/python";
import type { Runtime } from "./api";

hljs.registerLanguage("bash", bash);
hljs.registerLanguage("javascript", javascript);
hljs.registerLanguage("powershell", powershell);
hljs.registerLanguage("python", python);

const LANGUAGE: Record<Runtime, string> = {
  python: "python",
  node: "javascript",
  shell: "bash",
  powershell: "powershell",
  command: "bash",
};

/** The text as HTML with `hljs-*` spans. Everything in it is escaped. */
export function highlight(text: string, runtime: Runtime): string {
  return hljs.highlight(text, {
    language: LANGUAGE[runtime],
    ignoreIllegals: true,
  }).value;
}
