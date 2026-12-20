// Exports a note to a file the user picks: PDF, Word (.docx), Markdown, HTML
// or plain text. Every format is made inside the app and written straight to
// the chosen file: no print window is involved.

import { save } from "@tauri-apps/plugin-dialog";
import { api } from "./api";

export type ExportFormat = "pdf" | "docx" | "md" | "html" | "txt";

const EXTENSIONS: Record<ExportFormat, { ext: string; name: string }> = {
  pdf: { ext: "pdf", name: "PDF" },
  docx: { ext: "docx", name: "Word" },
  md: { ext: "md", name: "Markdown" },
  html: { ext: "html", name: "HTML" },
  txt: { ext: "txt", name: "Text" },
};

/** Styles shared by the HTML, Word and PDF copies, so all three look alike. */
const DOC_CSS = `
body { font-family: Calibri, "Inter", system-ui, sans-serif; font-size: 11pt; line-height: 1.55; color: #1a1a1a; }
h1 { font-size: 22pt; margin: 0 0 10pt; } h2 { font-size: 16pt; margin: 16pt 0 6pt; } h3 { font-size: 13pt; margin: 14pt 0 4pt; }
p, ul, ol, blockquote, pre, table { margin: 0 0 9pt; }
ul { list-style: disc; padding-inline-start: 22pt; } ol { list-style: decimal; padding-inline-start: 22pt; }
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
  return s.replace(
    /[&<>"]/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string,
  );
}

/** A whole HTML document with the note's styles. */
function htmlDocument(title: string, bodyHtml: string) {
  const dir = isArabic(title + bodyHtml) ? ' dir="auto"' : "";
  return `<!DOCTYPE html>
<html${dir}><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>${DOC_CSS}</style></head>
<body><h1>${escapeHtml(title)}</h1>
${bodyHtml}
</body></html>`;
}

function safeFileName(title: string) {
  return title.replace(/[\\/:*?"<>|]+/g, " ").trim() || "Note";
}

const isArabic = (text: string) => /[\u0600-\u06FF]/.test(text);

function toBase64(bytes: ArrayBuffer) {
  const view = new Uint8Array(bytes);
  let out = "";
  for (let i = 0; i < view.length; i += 0x8000) {
    out += String.fromCharCode(...view.subarray(i, i + 0x8000));
  }
  return btoa(out);
}

/** The note as a paged A4 PDF. The browser draws the page (so Arabic, tables
 *  and fonts come out as they look in the app), and it is cut into pages at
 *  the gaps between paragraphs, rows and list items, not through a line. The
 *  pages are pictures: they look right everywhere, but their text can't be
 *  selected. */
export async function pdfBytes(
  title: string,
  bodyHtml: string,
): Promise<ArrayBuffer> {
  const [{ jsPDF }, { default: html2canvas }] = await Promise.all([
    import("jspdf"),
    import("html2canvas"),
  ]);
  const rtl = isArabic(title + bodyHtml);
  const width = 700; // px; fitted onto the printable width of an A4 page below
  const host = document.createElement("div");
  host.setAttribute("dir", rtl ? "rtl" : "ltr");
  // Off-screen elements come out blank in html2canvas, so the page sits at the
  // top left, under the app (nothing can see it, and nothing can click it).
  host.style.cssText = `position:fixed;left:0;top:0;width:${width}px;background:#fff;color:#1a1a1a;z-index:-9999;pointer-events:none;`;
  host.innerHTML = `<style>${DOC_CSS}</style><h1>${escapeHtml(title)}</h1>${bodyHtml}`;
  document.body.appendChild(host);
  try {
    const scale = 2;
    const canvas = await html2canvas(host, {
      scale,
      backgroundColor: "#ffffff",
      useCORS: true,
      width,
      windowWidth: width,
    });

    const doc = new jsPDF({ unit: "pt", format: "a4" });
    const margin = 42;
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const ratio = (pageW - margin * 2) / width; // pt per px of the host
    const pageRows = Math.floor((pageH - margin * 2) / ratio); // host px per page

    const top = host.getBoundingClientRect().top;
    const total = host.scrollHeight;
    const gaps = [...host.querySelectorAll(":scope > *:not(style), tr, li")]
      .map((el) => Math.round(el.getBoundingClientRect().bottom - top))
      .filter((y) => y > 0 && y < total);

    let y = 0;
    let first = true;
    while (y < total) {
      let end = Math.min(y + pageRows, total);
      if (end < total) {
        // Cut at the last gap on this page, unless that would leave it mostly empty.
        const gap = Math.max(
          0,
          ...gaps.filter((g) => g > y + pageRows * 0.3 && g <= end),
        );
        if (gap) end = gap;
      }
      const slice = document.createElement("canvas");
      slice.width = canvas.width;
      slice.height = Math.max(1, Math.round((end - y) * scale));
      const ctx = slice.getContext("2d")!;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, slice.width, slice.height);
      ctx.drawImage(
        canvas,
        0,
        Math.round(y * scale),
        canvas.width,
        slice.height,
        0,
        0,
        slice.width,
        slice.height,
      );
      if (!first) doc.addPage();
      doc.addImage(
        slice.toDataURL("image/jpeg", 0.92),
        "JPEG",
        margin,
        margin,
        pageW - margin * 2,
        (end - y) * ratio,
      );
      first = false;
      y = end;
    }
    doc.setProperties({ title });
    return doc.output("arraybuffer");
  } finally {
    host.remove();
  }
}

/** The note as a real Word document (.docx). */
export async function docxBytes(
  title: string,
  bodyHtml: string,
): Promise<ArrayBuffer> {
  const { default: HTMLtoDOCX } = await import("html-to-docx");
  const rtl = isArabic(title + bodyHtml);
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head><body dir="${
    rtl ? "rtl" : "ltr"
  }"><h1>${escapeHtml(title)}</h1>${bodyHtml}</body></html>`;
  const out = await HTMLtoDOCX(html, undefined, {
    title,
    pageSize: { width: 11906, height: 16838 }, // A4, in twips
    margins: { top: 1134, right: 1134, bottom: 1134, left: 1134 },
    font: "Calibri",
    fontSize: "11pt",
    lang: rtl ? "ar-SA" : "en-US",
    table: { row: { cantSplit: true } },
  });
  return out instanceof Blob ? out.arrayBuffer() : (out as ArrayBuffer);
}

export type ExportSource = {
  title: string;
  markdown: string;
  html: string;
  text: string;
};

/** Returns the path written, or null if the user cancelled. */
export async function exportNote(
  format: ExportFormat,
  src: ExportSource,
): Promise<string | null> {
  const { ext, name } = EXTENSIONS[format];
  const path = await save({
    defaultPath: `${safeFileName(src.title)}.${ext}`,
    filters: [{ name, extensions: [ext] }],
  });
  if (!path) return null;
  if (format === "pdf" || format === "docx") {
    const bytes =
      format === "pdf"
        ? await pdfBytes(src.title, src.html)
        : await docxBytes(src.title, src.html);
    await api.noteExportFile(path, toBase64(bytes));
    return path;
  }
  const contents =
    format === "md"
      ? src.markdown
      : format === "txt"
        ? src.text
        : htmlDocument(src.title, src.html);
  await api.noteExport(path, contents);
  return path;
}
