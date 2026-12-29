import { useState, type CSSProperties, type FC, type ReactNode } from "react";
import { Check, History, Link2, Pencil, Trash2 } from "lucide-react";
import { MarkdownRenderer } from "../MarkdownRenderer";
import { NoteDiffView } from "../NoteDiffView";
import {
  noteThemes,
  themeCssVars,
  type ThemeId,
  type ThemePalette,
} from "../../data/noteThemes";
import type { MarkdownSize } from "../../context/PrepPreferencesContext";
import type { Section } from "../../api/queryHooks";

type Note = Section["notes"][number];

const formatDate = (value: string) => {
  const date = new Date(value);
  if (isNaN(date.getTime())) return null;
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
};

// "Updated …" when the note has been edited since it was written, otherwise
// when it was posted: the last change is what a raider cares about.
const noteTimestamp = (note: Note) => {
  const created = formatDate(note.created_at);
  const updated = formatDate(note.updated_at);
  const wasEdited =
    updated &&
    new Date(note.updated_at).getTime() - new Date(note.created_at).getTime() >
      60_000;
  if (wasEdited) return `Updated ${updated}`;
  return created ? `Posted ${created}` : null;
};

export const IconAction: FC<{
  label: string;
  onClick: () => void;
  tone?: "default" | "danger";
  active?: boolean;
  children: ReactNode;
}> = ({ label, onClick, tone = "default", active, children }) => (
  <button
    type="button"
    onClick={onClick}
    aria-label={label}
    title={label}
    className={`p-1.5 rounded-lg transition-colors ${
      active
        ? "text-amber-500 dark:text-amber-400 bg-amber-500/10 hover:bg-amber-500/20"
        : tone === "danger"
          ? "text-slate-400 hover:text-rose-500 dark:hover:text-rose-400 hover:bg-slate-200/60 dark:hover:bg-slate-700/50"
          : "text-slate-400 hover:text-cyan-600 dark:hover:text-cyan-400 hover:bg-slate-200/60 dark:hover:bg-slate-700/50"
    }`}
  >
    {children}
  </button>
);

// Inline "Delete? Yes / No" used for both notes and sections.
export const ConfirmDelete: FC<{ onConfirm: () => void; onCancel: () => void }> = ({
  onConfirm,
  onCancel,
}) => (
  <div className="flex items-center gap-1">
    <span className="text-xs text-rose-500 dark:text-rose-400 font-medium font-montserrat mr-1">
      Delete?
    </span>
    <button
      type="button"
      onClick={onConfirm}
      className="px-2 py-1 rounded-lg text-xs font-medium font-montserrat bg-rose-500/20 text-rose-600 dark:text-rose-400 hover:bg-rose-500/40 transition-colors"
    >
      Yes
    </button>
    <button
      type="button"
      onClick={onCancel}
      className="px-2 py-1 rounded-lg text-xs font-medium font-montserrat bg-slate-200/60 dark:bg-slate-700/50 text-slate-500 dark:text-slate-400 hover:bg-slate-300/60 dark:hover:bg-slate-600/50 transition-colors"
    >
      No
    </button>
  </div>
);

type NoteCardProps = {
  note: Note;
  theme: ThemeId;
  palette: ThemePalette;
  size: MarkdownSize;
  isHighlighted: boolean;
  isAdmin: boolean;
  showDiff: boolean;
  onToggleDiff: () => void;
  linkUrl: string;
  onEdit: () => void;
  onDelete: () => void;
};

export const NoteCard: FC<NoteCardProps> = ({
  note,
  theme,
  palette,
  size,
  isHighlighted,
  isAdmin,
  showDiff,
  onToggleDiff,
  linkUrl,
  onEdit,
  onDelete,
}) => {
  const noteTheme = noteThemes[theme];
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [copied, setCopied] = useState(false);
  const timestamp = noteTimestamp(note);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(linkUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard blocked (insecure context / permissions) — nothing useful to show
    }
  };

  return (
    <article
      data-note-id={note.id}
      style={themeCssVars(palette) as CSSProperties}
      className={`bg-(--nt-card-bg) border border-(--nt-card-border) ${noteTheme.card.radius} ${noteTheme.card.shadow} px-4 py-4 lg:px-6 lg:py-5 scroll-mt-16 ${
        isHighlighted ? "animate-note-highlight" : ""
      }`}
    >
      <div className="flex items-center gap-2 mb-3 min-h-8">
        <p className="flex-1 text-xs text-slate-500 dark:text-slate-400 font-montserrat">
          {timestamp}
        </p>
        {confirmingDelete ? (
          <ConfirmDelete
            onConfirm={() => {
              setConfirmingDelete(false);
              onDelete();
            }}
            onCancel={() => setConfirmingDelete(false)}
          />
        ) : (
          <div className="flex items-center gap-0.5 shrink-0">
            {note.has_diff && (
              <button
                type="button"
                onClick={onToggleDiff}
                aria-pressed={showDiff}
                title={showDiff ? "Hide what changed" : "Show what changed"}
                className={`flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs font-semibold font-montserrat transition-colors ${
                  showDiff
                    ? "text-amber-600 dark:text-amber-400 bg-amber-500/10 hover:bg-amber-500/20"
                    : "text-slate-400 hover:text-amber-500 dark:hover:text-amber-400 hover:bg-slate-200/60 dark:hover:bg-slate-700/50"
                }`}
              >
                <History className="w-3.5 h-3.5" />
                Changes
              </button>
            )}
            <IconAction label={copied ? "Link copied" : "Copy link to note"} onClick={copyLink}>
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-500" />
              ) : (
                <Link2 className="w-3.5 h-3.5" />
              )}
            </IconAction>
            {isAdmin && (
              <>
                <IconAction label="Edit note" onClick={onEdit}>
                  <Pencil className="w-3.5 h-3.5" />
                </IconAction>
                <IconAction
                  label="Delete note"
                  tone="danger"
                  onClick={() => setConfirmingDelete(true)}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </IconAction>
              </>
            )}
          </div>
        )}
      </div>

      <div className="font-montserrat text-slate-700 dark:text-slate-300 prose prose-sm dark:prose-invert max-w-none">
        {note.has_diff && showDiff && note.diffs ? (
          <NoteDiffView diffs={note.diffs} theme={theme} size={size} />
        ) : (
          <MarkdownRenderer size={size} theme={theme}>
            {note.content}
          </MarkdownRenderer>
        )}
      </div>
    </article>
  );
};
