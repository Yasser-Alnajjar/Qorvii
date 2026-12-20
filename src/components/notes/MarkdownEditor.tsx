import { useState, type MouseEvent, type ReactNode } from "react";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { TableKit } from "@tiptap/extension-table";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { Placeholder } from "@tiptap/extensions";
import { Markdown } from "@tiptap/markdown";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  Bold,
  ChevronDown,
  Code,
  Columns3,
  Download,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  Rows3,
  SquareCode,
  Strikethrough,
  Table,
  Trash2,
  Underline,
  Undo2,
} from "lucide-react";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { exportNote, type ExportFormat } from "../../lib/noteExport";
import { toast } from "../../lib/toast";
import { t } from "../../i18n";

const EXTENSIONS = [
  StarterKit.configure({
    link: { openOnClick: false, autolink: true, defaultProtocol: "https" },
  }),
  TableKit.configure({ table: { resizable: true } }),
  TaskList,
  TaskItem.configure({ nested: true }),
  Placeholder.configure({ placeholder: t("Start writing…") }),
  Markdown,
];

/** One blank line between blocks, as people write Markdown by hand; code
 * blocks keep theirs. */
function tidy(md: string) {
  return md
    .split(/(^```[\s\S]*?^```)/m)
    .map((part, i) => (i % 2 ? part : part.replace(/\n{3,}/g, "\n\n")))
    .join("")
    .replace(/\s+$/, "\n");
}

/** A Word-like editor. What it saves is still Markdown, so imports, sync and
 * the AI tools read and write the same text as before. */
export function MarkdownEditor({
  initial,
  title,
  onChange,
}: {
  initial: string;
  title: string;
  onChange: (body: string) => void;
}) {
  const [source, setSource] = useState(false);
  const [text, setText] = useState(initial);
  const editor = useEditor({
    extensions: EXTENSIONS,
    content: initial,
    contentType: "markdown",
    autofocus: initial ? false : "end",
    editorProps: {
      attributes: { class: "doc-page", dir: "auto", spellcheck: "true" },
      handleClickOn: (_view, _pos, _node, _nodePos, event) => {
        const a = (event.target as HTMLElement).closest("a");
        // The window must not navigate away from the app; ⌘/Ctrl-click opens a link.
        if (a && (event.metaKey || event.ctrlKey)) {
          const href = a.getAttribute("href");
          if (href && /^(https?:|mailto:)/i.test(href)) void openUrl(href);
          return true;
        }
        return false;
      },
    },
    onUpdate: ({ editor }) => {
      const md = tidy(editor.getMarkdown());
      setText(md);
      onChange(md);
    },
  });

  function toggleSource() {
    if (source && editor) editor.commands.setContent(text, { contentType: "markdown" });
    setSource(!source);
  }

  const words = text.trim() ? text.trim().split(/\s+/).length : 0;

  return (
    <div className="md-editor">
      <div className="doc-toolbar" role="toolbar" aria-label={t("Formatting")}>
        {editor && !source ? <FormatTools editor={editor} /> : <span className="muted small">{t("Markdown source")}</span>}
        <span className="doc-toolbar-end">
          <span className="muted small">
            {words.toLocaleString()} {t("words")}
          </span>
          <button
            className={`doc-btn text ${source ? "on" : ""}`}
            aria-pressed={source}
            onClick={toggleSource}
            title={t("Show the Markdown behind the note")}
          >
            {"</>"}
          </button>
          {editor && <ExportMenu editor={editor} title={title} />}
        </span>
      </div>
      {source ? (
        <textarea
          className="md-source"
          value={text}
          spellCheck={false}
          aria-label={t("Markdown")}
          onChange={(e) => {
            setText(e.target.value);
            onChange(e.target.value);
          }}
        />
      ) : (
        <div className="doc-scroll" onClick={(e) => e.target === e.currentTarget && editor?.commands.focus("end")}>
          <EditorContent editor={editor} />
        </div>
      )}
    </div>
  );
}

/** Clicking a toolbar or menu button leaves focus, and the cursor, in the editor. */
const keepFocus = (e: MouseEvent) => e.preventDefault();

function Btn({
  on,
  disabled,
  label,
  onClick,
  children,
}: {
  on?: boolean;
  disabled?: boolean;
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={`doc-btn ${on ? "on" : ""}`}
      aria-label={label}
      aria-pressed={on}
      title={label}
      disabled={disabled}
      // Keep the selection in the editor while clicking the toolbar.
      onMouseDown={keepFocus}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

const BLOCKS = [
  { id: "p", label: t("Normal text") },
  { id: "h1", label: t("Heading 1") },
  { id: "h2", label: t("Heading 2") },
  { id: "h3", label: t("Heading 3") },
] as const;

function FormatTools({ editor }: { editor: Editor }) {
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      block: e.isActive("heading", { level: 1 })
        ? "h1"
        : e.isActive("heading", { level: 2 })
          ? "h2"
          : e.isActive("heading", { level: 3 })
            ? "h3"
            : "p",
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      strike: e.isActive("strike"),
      code: e.isActive("code"),
      link: e.isActive("link"),
      bullet: e.isActive("bulletList"),
      ordered: e.isActive("orderedList"),
      task: e.isActive("taskList"),
      quote: e.isActive("blockquote"),
      codeBlock: e.isActive("codeBlock"),
      table: e.isActive("table"),
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
    }),
  });
  const c = () => editor.chain().focus();

  function setBlock(id: string) {
    if (id === "p") c().setParagraph().run();
    else c().toggleHeading({ level: Number(id[1]) as 1 | 2 | 3 }).run();
  }

  function editLink() {
    const prev = editor.getAttributes("link").href as string | undefined;
    const url = window.prompt(t("Link address"), prev ?? "https://");
    if (url === null) return;
    if (!url.trim()) c().extendMarkRange("link").unsetLink().run();
    else c().extendMarkRange("link").setLink({ href: url.trim() }).run();
  }

  return (
    <span className="doc-tools">
      <Btn label={t("Undo")} disabled={!s.canUndo} onClick={() => c().undo().run()}>
        <Undo2 size={15} />
      </Btn>
      <Btn label={t("Redo")} disabled={!s.canRedo} onClick={() => c().redo().run()}>
        <Redo2 size={15} />
      </Btn>
      <span className="doc-sep" />
      <select
        className="doc-select"
        value={s.block}
        aria-label={t("Text style")}
        onChange={(e) => setBlock(e.target.value)}
      >
        {BLOCKS.map((b) => (
          <option key={b.id} value={b.id}>
            {b.label}
          </option>
        ))}
      </select>
      <span className="doc-sep" />
      <Btn label={t("Bold")} on={s.bold} onClick={() => c().toggleBold().run()}>
        <Bold size={15} />
      </Btn>
      <Btn label={t("Italic")} on={s.italic} onClick={() => c().toggleItalic().run()}>
        <Italic size={15} />
      </Btn>
      <Btn label={t("Underline")} on={s.underline} onClick={() => c().toggleUnderline().run()}>
        <Underline size={15} />
      </Btn>
      <Btn label={t("Strikethrough")} on={s.strike} onClick={() => c().toggleStrike().run()}>
        <Strikethrough size={15} />
      </Btn>
      <Btn label={t("Inline code")} on={s.code} onClick={() => c().toggleCode().run()}>
        <Code size={15} />
      </Btn>
      <Btn label={t("Link")} on={s.link} onClick={editLink}>
        <Link2 size={15} />
      </Btn>
      <span className="doc-sep" />
      <Btn label={t("Bulleted list")} on={s.bullet} onClick={() => c().toggleBulletList().run()}>
        <List size={15} />
      </Btn>
      <Btn label={t("Numbered list")} on={s.ordered} onClick={() => c().toggleOrderedList().run()}>
        <ListOrdered size={15} />
      </Btn>
      <Btn label={t("Checklist")} on={s.task} onClick={() => c().toggleTaskList().run()}>
        <ListChecks size={15} />
      </Btn>
      <Btn label={t("Quote")} on={s.quote} onClick={() => c().toggleBlockquote().run()}>
        <Quote size={15} />
      </Btn>
      <Btn label={t("Code block")} on={s.codeBlock} onClick={() => c().toggleCodeBlock().run()}>
        <SquareCode size={15} />
      </Btn>
      <Btn label={t("Divider")} onClick={() => c().setHorizontalRule().run()}>
        <Minus size={15} />
      </Btn>
      <span className="doc-sep" />
      <TableMenu editor={editor} inTable={s.table} />
    </span>
  );
}

const GRID = 8;

/** Puts a table in its own block: never inside a list, quote or another
 * table. An empty paragraph at the cursor is replaced; otherwise the table
 * goes after the block the cursor is in. */
function insertTable(editor: Editor, rows: number, cols: number) {
  const { $from } = editor.state.selection;
  const top = $from.depth > 0 ? $from.node(1) : null;
  if (top && top.type.name === "paragraph" && top.content.size === 0) {
    editor.chain().focus().insertTable({ rows, cols, withHeaderRow: true }).run();
    return;
  }
  const cell = (type: string) => ({ type, content: [{ type: "paragraph" }] });
  const row = (type: string) => ({ type: "tableRow", content: Array.from({ length: cols }, () => cell(type)) });
  const table = {
    type: "table",
    content: Array.from({ length: rows }, (_, i) => row(i === 0 ? "tableHeader" : "tableCell")),
  };
  const at = $from.depth > 0 ? $from.after(1) : editor.state.doc.content.size;
  editor
    .chain()
    .insertContentAt(at, table)
    // Into the first cell: past the openings of table, row, cell and paragraph.
    // focus() goes last, or it puts back the cursor it found.
    .setTextSelection(at + 4)
    .focus()
    .run();
}

/** Insert a table by picking its size on a grid, like Word; inside a table,
 * add or remove rows and columns. */
function TableMenu({ editor, inTable }: { editor: Editor; inTable: boolean }) {
  const [open, setOpen] = useState(false);
  const [hover, setHover] = useState<[number, number]>([0, 0]);
  const c = () => editor.chain().focus();
  // The menu's buttons never take focus (see `keepFocus`), so the editor
  // keeps its cursor and the command acts where the user was typing.
  const act = (fn: () => void) => () => {
    fn();
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={`doc-btn text ${inTable ? "on" : ""}`}
          aria-label={t("Table")}
          title={t("Table")}
          onMouseDown={keepFocus}
        >
          <Table size={15} />
          <ChevronDown size={12} />
        </button>
      </PopoverTrigger>
      <PopoverContent
        className="doc-menu"
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        {inTable ? (
          <>
            <MenuItem icon={<Rows3 size={14} />} onClick={act(() => c().addRowBefore().run())}>
              {t("Insert row above")}
            </MenuItem>
            <MenuItem icon={<Rows3 size={14} />} onClick={act(() => c().addRowAfter().run())}>
              {t("Insert row below")}
            </MenuItem>
            <MenuItem icon={<Columns3 size={14} />} onClick={act(() => c().addColumnBefore().run())}>
              {t("Insert column before")}
            </MenuItem>
            <MenuItem icon={<Columns3 size={14} />} onClick={act(() => c().addColumnAfter().run())}>
              {t("Insert column after")}
            </MenuItem>
            <div className="doc-menu-sep" />
            <MenuItem icon={<Table size={14} />} onClick={act(() => c().toggleHeaderRow().run())}>
              {t("Toggle header row")}
            </MenuItem>
            <div className="doc-menu-sep" />
            <MenuItem icon={<Trash2 size={14} />} onClick={act(() => c().deleteRow().run())}>
              {t("Delete row")}
            </MenuItem>
            <MenuItem icon={<Trash2 size={14} />} onClick={act(() => c().deleteColumn().run())}>
              {t("Delete column")}
            </MenuItem>
            <MenuItem danger icon={<Trash2 size={14} />} onClick={act(() => c().deleteTable().run())}>
              {t("Delete table")}
            </MenuItem>
          </>
        ) : (
          <div className="table-grid-pick">
            <div className="table-grid" onMouseLeave={() => setHover([0, 0])}>
              {Array.from({ length: GRID * GRID }, (_, i) => {
                const r = Math.floor(i / GRID) + 1;
                const col = (i % GRID) + 1;
                return (
                  <button
                    key={i}
                    type="button"
                    className={r <= hover[0] && col <= hover[1] ? "on" : undefined}
                    aria-label={t("{r} by {c} table", { r, c: col })}
                    onMouseDown={keepFocus}
                    onMouseEnter={() => setHover([r, col])}
                    onFocus={() => setHover([r, col])}
                    onClick={act(() => insertTable(editor, r, col))}
                  />
                );
              })}
            </div>
            <span className="muted small">
              {hover[0] ? `${hover[1]} × ${hover[0]}` : t("Pick a size")}
            </span>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

function MenuItem({
  icon,
  danger,
  onClick,
  children,
}: {
  icon: ReactNode;
  danger?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={`doc-menu-item ${danger ? "danger" : ""}`}
      onMouseDown={keepFocus}
      onClick={onClick}
    >
      {icon}
      {children}
    </button>
  );
}

const FORMATS: { id: ExportFormat; label: string; hint: string }[] = [
  { id: "pdf", label: "PDF", hint: t("Choose “Save as PDF” in the print window") },
  { id: "docx", label: "Word", hint: ".doc" },
  { id: "md", label: "Markdown", hint: ".md" },
  { id: "html", label: "HTML", hint: ".html" },
  { id: "txt", label: t("Plain text"), hint: ".txt" },
];

function ExportMenu({ editor, title }: { editor: Editor; title: string }) {
  const [open, setOpen] = useState(false);

  async function run(format: ExportFormat) {
    setOpen(false);
    try {
      const path = await exportNote(format, {
        title,
        markdown: tidy(editor.getMarkdown()),
        html: editor.getHTML(),
        text: editor.getText({ blockSeparator: "\n\n" }),
      });
      if (path) toast(t("Exported to {path}", { path }));
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), { error: true });
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className="doc-btn text" title={t("Export")}>
          <Download size={15} />
          {t("Export")}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="doc-menu">
        {FORMATS.map((f) => (
          <button key={f.id} type="button" className="doc-menu-item two" onClick={() => void run(f.id)}>
            <strong>{f.label}</strong>
            <span className="muted small">{f.hint}</span>
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}
