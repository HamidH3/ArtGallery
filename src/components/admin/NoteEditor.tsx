"use client";

import { TaskItem, TaskList } from "@tiptap/extension-list";
import { Placeholder } from "@tiptap/extensions";
import { type Editor, EditorContent, type JSONContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import {
  Bold,
  Heading,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  type LucideIcon,
  Minus,
  Redo2,
  Underline,
  Undo2,
} from "lucide-react";
import { type ReactNode, type Ref, useEffect, useImperativeHandle, useRef, useState } from "react";

const EXTENSIONS = [
  StarterKit.configure({
    heading: { levels: [2, 3] },
    code: false,
    codeBlock: false,
    link: { openOnClick: true, autolink: true, defaultProtocol: "https", HTMLAttributes: { target: "_blank", rel: "noopener noreferrer" } },
  }),
  TaskList,
  TaskItem.configure({ nested: true }),
  Placeholder.configure({ placeholder: "Start writing…" }),
];

export interface NoteEditorHandle {
  focusStart: () => void;
}

/** The writing area and its tools. Mounted afresh for each note, so undo never crosses between notes. */
export function NoteEditor({
  body,
  onChange,
  title,
  ref,
}: {
  body: JSONContent | null;
  onChange: (body: () => JSONContent | null) => void;
  /** The title field, which scrolls away with the text. */
  title: ReactNode;
  ref?: Ref<NoteEditorHandle>;
}) {
  const editor = useEditor({
    extensions: EXTENSIONS,
    content: body,
    immediatelyRender: false,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: { class: "note-text", "aria-label": "Note", role: "textbox", "aria-multiline": "true" },
      // Keep the line being written clear of the toolbar and the bottom edge.
      scrollThreshold: { top: 70, bottom: 70, left: 0, right: 0 },
      scrollMargin: { top: 90, bottom: 90, left: 0, right: 0 },
    },
    onUpdate: ({ editor: e }) => {
      // The document never changes in place, so holding on to it is free and safe.
      const { doc } = e.state;
      onChange(() => (doc.childCount === 1 && doc.firstChild!.isTextblock && !doc.firstChild!.content.size ? null : doc.toJSON()));
    },
  });

  useImperativeHandle(
    ref,
    () => ({
      focusStart: () => {
        if (!editor) return;
        editor.commands.setTextSelection(0);
        // Straight away: the editor's own focus command waits a frame, long enough to miss a fast typist's first letter.
        editor.view.focus();
      },
    }),
    [editor],
  );

  return (
    <>
      <Toolbar editor={editor} />
      <div className="note-scroll">
        {title}
        <EditorContent editor={editor} className="note-body" />
      </div>
    </>
  );
}

function Toolbar({ editor }: { editor: Editor | null }) {
  const on = useEditorState({
    editor,
    selector: ({ editor: e }) =>
      e
        ? {
            heading: e.isActive("heading"),
            bold: e.isActive("bold"),
            italic: e.isActive("italic"),
            underline: e.isActive("underline"),
            bullets: e.isActive("bulletList"),
            numbers: e.isActive("orderedList"),
            checks: e.isActive("taskList"),
            link: e.isActive("link"),
            canUndo: e.can().undo(),
            canRedo: e.can().redo(),
          }
        : null,
  });
  const [linking, setLinking] = useState(false);

  const tool = (label: string, Icon: LucideIcon, run: (e: Editor) => void, active?: boolean, disabled?: boolean) => (
    <button
      type="button"
      className="note-tool"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={!editor || disabled}
      // Keep the cursor (and a phone's keyboard) where it is.
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => editor && run(editor)}
    >
      <Icon size={18} strokeWidth={1.6} aria-hidden />
    </button>
  );

  return (
    <div className="note-toolbar-wrap">
      <div className="note-toolbar" role="toolbar" aria-label="Formatting">
        {tool("Heading", Heading, (e) => e.chain().focus().toggleHeading({ level: 2 }).run(), on?.heading)}
        {tool("Bold", Bold, (e) => e.chain().focus().toggleBold().run(), on?.bold)}
        {tool("Italic", Italic, (e) => e.chain().focus().toggleItalic().run(), on?.italic)}
        {tool("Underline", Underline, (e) => e.chain().focus().toggleUnderline().run(), on?.underline)}
        <span className="note-tool-gap" aria-hidden />
        {tool("Checklist", ListChecks, (e) => e.chain().focus().toggleTaskList().run(), on?.checks)}
        {tool("Bulleted list", List, (e) => e.chain().focus().toggleBulletList().run(), on?.bullets)}
        {tool("Numbered list", ListOrdered, (e) => e.chain().focus().toggleOrderedList().run(), on?.numbers)}
        <span className="note-tool-gap" aria-hidden />
        {tool("Link", Link2, () => setLinking((v) => !v), on?.link || linking)}
        {tool("Dividing line", Minus, (e) => e.chain().focus().setHorizontalRule().run())}
        <span className="note-tool-gap" aria-hidden />
        {tool("Undo", Undo2, (e) => e.chain().focus().undo().run(), undefined, !on?.canUndo)}
        {tool("Redo", Redo2, (e) => e.chain().focus().redo().run(), undefined, !on?.canRedo)}
      </div>
      {linking && editor ? <LinkForm editor={editor} onDone={() => setLinking(false)} /> : null}
    </div>
  );
}

function LinkForm({ editor, onDone }: { editor: Editor; onDone: () => void }) {
  const existing = (editor.getAttributes("link").href as string | undefined) ?? "";
  const [url, setUrl] = useState(existing);
  const [bad, setBad] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);

  function apply() {
    const typed = url.trim();
    if (!typed) return remove();
    const href = /^(https?:\/\/|mailto:|tel:)/i.test(typed) ? typed : `https://${typed}`;
    if (!URL.canParse(href) || /\s/.test(typed)) return setBad(true);
    const chain = editor.chain().focus().extendMarkRange("link");
    if (editor.state.selection.empty && !existing) {
      chain.insertContent([{ type: "text", text: typed, marks: [{ type: "link", attrs: { href } }] }, { type: "text", text: " " }]).run();
    } else chain.setLink({ href }).run();
    onDone();
  }

  function remove() {
    editor.chain().focus().extendMarkRange("link").unsetLink().run();
    onDone();
  }

  return (
    <div
      className="note-link"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          onDone();
          editor.commands.focus();
        } else if (e.key === "Enter" && e.target === input.current) {
          e.preventDefault();
          apply();
        }
      }}
    >
      <input
        ref={input}
        className="admin-input"
        type="url"
        inputMode="url"
        placeholder="Paste a web address"
        aria-label="Web address"
        aria-invalid={bad || undefined}
        value={url}
        onChange={(e) => {
          setUrl(e.target.value);
          setBad(false);
        }}
      />
      <button type="button" className="admin-link" onClick={apply}>
        {existing ? "Update" : "Add"}
      </button>
      {existing ? (
        <button type="button" className="admin-link" onClick={remove}>
          Remove
        </button>
      ) : null}
      {bad ? (
        <span className="admin-error" role="alert">
          That isn&rsquo;t a web address.
        </span>
      ) : null}
    </div>
  );
}
