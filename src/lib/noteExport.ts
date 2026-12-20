// Exports a note to a file the user picks: Markdown, Word, HTML or plain
// text are written by the backend; PDF goes through the system print dialog,
// whose "Save as PDF" makes the file.

import { save } from "@tauri-apps/plugin-dialog";
import { api } from "./api";

export type ExportFormat = "pdf" | "docx" | "md" | "html" | "txt";

const EXTENSIONS: Record<Exclude<ExportFormat, "pdf">, { ext: string; name: string }> = {
  docx: { ext: "doc", name: "Word" },
  md: { ext: "md", name: "Markdown" },
  html: { ext: "html", name: "HTML" },
  txt: { ext: "txt", name: "Text" },
};

/** Styles shared by the HTML, Word and PDF copies, so all three look alike. */
const DOC_CSS = `
body { font-family: Calibri, "Inter", system-ui, sans-serif; font-size: 11pt; line-height: 1.55; color: #1a1a1a; }
h1 { font-size: 22pt; margin: 0 0 10pt; } h2 { font-size: 16pt; margin: 16pt 0 6pt; } h3 { font-size: 13pt; margin: 14pt 0 4pt; }
p, ul, ol, blockquote, pre, table { margin: 0 0 9pt; }
table { border-collapse: collapse; }
th, td { border: 1px solid #999; padding: 4pt 8pt; vertical-align: top; text-align: start; }
th { background: #f0f0f0; font-weight: bold; }
td p, th p { margin: 0; }
blockquote { border-left: 3px solid #ccc; padding-left: 10pt; color: #555; }
code { font-family: Consolas, "JetBrains Mono", monospace; background: #f3f3f3; padding: 0 3pt; }
pre { background: #f3f3f3; padding: 8pt; white-space: pre-wrap; }
pre code { background: none; padding: 0; }
ul[data-type="taskList"] { list-style: none; padding-left: 0; }
ul[data-type="taskList"] li { display: flex; gap: 6pt; }
ul[data-type="taskList"] li > div > p { margin: 0; }
a { color: #0b5d63; }
img { max-width: 100%; }
`;

function escapeHtml(s: string) {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);
}

/** A whole HTML document; Word opens it as a .doc with the tables intact. */
function htmlDocument(title: string, bodyHtml: string, forWord: boolean) {
  const dir = /[\u0600-\u06FF]/.test(title + bodyHtml) ? ' dir="auto"' : "";
  const ns = forWord
    ? ' xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"'
    : "";
  return `<!DOCTYPE html>
<html${ns}${dir}><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>${DOC_CSS}</style></head>
<body><h1>${escapeHtml(title)}</h1>
${bodyHtml}
</body></html>`;
}

function safeFileName(title: string) {
  return title.replace(/[\\/:*?"<>|]+/g, " ").trim() || "Note";
}

/** Prints the note alone, so the dialog's "Save as PDF" gives a clean file. */
function printNote(title: string, bodyHtml: string) {
  const root = document.createElement("div");
  root.id = "note-print";
  root.innerHTML = `<style>${DOC_CSS}</style><h1>${escapeHtml(title)}</h1>${bodyHtml}`;
  document.body.appendChild(root);
  document.body.classList.add("printing-note");
  const done = () => {
    document.body.classList.remove("printing-note");
    root.remove();
    window.removeEventListener("afterprint", done);
  };
  window.addEventListener("afterprint", done);
  window.print();
  // Some webviews return from print() without firing afterprint.
  window.setTimeout(done, 1000);
}

export type ExportSource = { title: string; markdown: string; html: string; text: string };

/** Returns the path written, or null if the user cancelled. */
export async function exportNote(format: ExportFormat, src: ExportSource): Promise<string | null> {
  if (format === "pdf") {
    printNote(src.title, src.html);
    return null;
  }
  const { ext, name } = EXTENSIONS[format];
  const path = await save({
    defaultPath: `${safeFileName(src.title)}.${ext}`,
    filters: [{ name, extensions: [ext] }],
  });
  if (!path) return null;
  const contents =
    format === "md"
      ? src.markdown
      : format === "txt"
        ? src.text
        : htmlDocument(src.title, src.html, format === "docx");
  await api.noteExport(path, contents);
  return path;
}
