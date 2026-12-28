import {
  useTeam,
  useTheme,
  usePrepPreferences,
  useDocumentTitle,
  useIsMobile,
} from "../../hooks";
import { PrepPreferencesProvider } from "../../context/PrepPreferencesProvider";
import { PrepToolbar } from "../PrepToolbar";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type FC } from "react";
import { useSession, Descope } from "@descope/react-sdk";
import { StaticHeroImage } from "../StaticHeroImage";
import Button from "../Button";
import Alert from "../Alert";
import {
  Library,
  PlusIcon,
  FileText,
  BookOpen,
  Lightbulb,
  Users,
  ArrowRight,
  HelpCircle,
  History,
  Pencil,
  Trash2,
  ClipboardList,
} from "lucide-react";
import { Card } from "../Card";
import { AddSectionModal } from "../modals/AddSectionModal";
import Badge from "../Badge";
import { AddNoteModal } from "../modals/AddNoteModal";
import { MarkdownGuideModal } from "../modals/MarkdownGuideModal";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  useCreateNote,
  useCreateSection,
  useDeleteNote,
  useDeleteSection,
  useUpdateNote,
  useUpdateSection,
} from "../../api/mutationHooks";
import {
  useAssignmentNote,
  useCurrentExpansion,
  useGetRaidplanById,
  useTeamAndBossSections,
  type Section,
} from "../../api/queryHooks";
import { MarkdownRenderer } from "../MarkdownRenderer";
import { noteThemes, themeCssVars } from "../../data/noteThemes";
import { BossDropdown } from "../BossSelection";
import PlanViewer from "./PlanViewer";
import { NoteDiffView } from "../NoteDiffView";
import { AssignmentsModal } from "../modals/AssignmentsModal";
import { RaidplanFloatingViewer } from "../RaidplanFloatingViewer";

export const Prep: FC = () => {
  const { boss, setBoss } = useTeam();
  const { isAuthenticated, isSessionLoading } = useSession();
  const { "*": splat = "" } = useParams();
  const [bossId, , sectionId, , raidplanId, , tabId] = splat.split("/");
  const noteId = 1;
  // "1/section/2/note/3" → ["1", "section", "2", "note", "3"]
  const navigate = useNavigate();
  const { data: expData } = useCurrentExpansion();

  useDocumentTitle("Prep", boss?.name);

  // Hydrate boss from URL param
  useEffect(() => {
    if (!bossId || !expData || boss) return;

    for (const exp of expData) {
      for (const season of exp.seasons ?? []) {
        for (const raid of season.raids ?? []) {
          for (const b of raid.bosses ?? []) {
            if (b.id === Number(bossId)) {
              setBoss(b);
              return;
            }
          }
        }
      }
    }
  }, [bossId, expData, boss, setBoss]);

  if (isSessionLoading) {
    return (
      <div className="w-full h-full flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-cyan-500"></div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <UnauthenticatedPrepView />;
  }

  return (
    <PrepPreferencesProvider>
      <div className="w-full h-full flex flex-col items-center px-4 py-5">
        <div className="h-full w-full flex flex-col gap-5">
          {boss ? (
            <BossDisplay
              raidplanShareId={raidplanId}
              tabId={tabId}
              urlBossId={bossId}
              urlSectionId={sectionId ? Number(sectionId) : null}
              urlNoteId={noteId ? Number(noteId) : null}
              navigate={navigate}
            />
          ) : (
            <NoSelectedBossDisplay />
          )}
        </div>
      </div>
      <PrepToolbar />
    </PrepPreferencesProvider>
  );
};

type BossProps = {
  urlSectionId: number | null;
  urlNoteId: number | null;
  navigate: ReturnType<typeof useNavigate>;
  raidplanShareId: string | null;
  tabId: string | null;
  urlBossId: string | null;
};

const BossDisplay: FC<BossProps> = ({
  urlSectionId,
  urlNoteId,
  navigate,
  raidplanShareId,
  tabId,
  urlBossId,
}) => {
  const { team, boss } = useTeam();
  const { name, splash_img_url } = boss ?? {};
  const { markdownSize, markdownTheme, layoutMode } = usePrepPreferences();
  const { colorMode } = useTheme();
  const noteTheme = noteThemes[markdownTheme];
  const notePalette = colorMode === "dark" ? noteTheme.dark : noteTheme.light;
  const [isAddingSection, setIsAddingSection] = useState(false);
  const [isAddingNote, setIsAddingNote] = useState(false);
  const [showMarkdownGuide, setShowMarkdownGuide] = useState(false);
  // Section/note CRUD had no failure feedback at all before — a failed
  // save/delete just silently did nothing.
  const [actionError, setActionError] = useState<string | null>(null);
  const onActionError = (fallback: string) => (err: unknown) =>
    setActionError(err instanceof Error ? err.message : fallback);
  const [highlightedNoteId, setHighlightedNoteId] = useState<number | null>(
    null,
  );
  const [editingSection, setEditingSection] = useState<Section | null>(null);
  const [editingNote, setEditingNote] = useState<{
    id: number;
    content: string;
  } | null>(null);

  // Memoized so these stay referentially stable across re-renders that
  // don't actually change editingSection/editingNote (e.g. a Descope token
  // refresh re-rendering this page). AddSectionModal/AddNoteModal reset
  // their in-progress form state whenever the initialValues object they're
  // passed changes identity — an inline object literal here would be a new
  // reference on every render and silently wipe whatever the user was
  // mid-typing.
  const editSectionInitialValues = useMemo(
    () =>
      editingSection
        ? {
            sectionName: editingSection.name,
            variant: editingSection.variant,
            tags: editingSection.tags.split("-$-").filter(Boolean),
            description: editingSection.description,
            tagInput: "",
          }
        : undefined,
    [editingSection],
  );
  const editNoteInitialValues = useMemo(
    () => (editingNote ? { content: editingNote.content } : undefined),
    [editingNote],
  );
  const [pendingDeleteSectionId, setPendingDeleteSectionId] = useState<
    number | null
  >(null);
  const [pendingDeleteNoteId, setPendingDeleteNoteId] = useState<number | null>(
    null,
  );

  const [showAssignments, setShowAssignments] = useState(false);
  const [hiddenDiffIds, setHiddenDiffIds] = useState<Set<number>>(new Set());
  const toggleDiff = (id: number) =>
    setHiddenDiffIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });

  const hasScrolledToNote = useRef(false);
  const isMobile = useIsMobile();
  const [activePanel, setActivePanel] = useState<0 | 1 | 2>(0);
  const touchStartX = useRef(0);
  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
  };
  const handleTouchEnd = (e: React.TouchEvent) => {
    const delta = e.changedTouches[0].clientX - touchStartX.current;
    if (delta < -50 && activePanel < 2)
      setActivePanel((activePanel + 1) as 0 | 1 | 2);
    if (delta > 50 && activePanel > 0)
      setActivePanel((activePanel - 1) as 0 | 1 | 2);
  };

  const selectedSectionId = urlSectionId ?? null;

  const { data: planData, isLoading: isPlanLoading } = useGetRaidplanById(
    raidplanShareId ?? "",
    !!raidplanShareId,
  );

  const isUserAdmin = ["owner", "admin"].includes(team?.name ?? "");

  // Poll while the assignments modal is open so the 20-30 people who might
  // be looking at it during raid get told a newer note exists, instead of
  // everyone needing to refresh the page whenever assignments change.
  const { data: assignmentNoteData } = useAssignmentNote(
    team?.team_id?.toString(),
    boss?.id?.toString(),
    showAssignments ? 20000 : false,
  );

  const { mutate: createSection } = useCreateSection(
    boss?.id?.toString(),
    team?.id?.toString(),
  );
  const { mutate: updateSection } = useUpdateSection(
    boss?.id?.toString(),
    team?.team_id?.toString(),
  );
  const { mutate: deleteSection } = useDeleteSection(
    boss?.id?.toString(),
    team?.team_id?.toString(),
  );

  const { mutate: createNote } = useCreateNote(
    boss?.id?.toString(),
    team?.id?.toString(),
  );
  const { mutate: updateNote } = useUpdateNote(
    boss?.id?.toString(),
    team?.team_id?.toString(),
  );
  const { mutate: deleteNote } = useDeleteNote(
    boss?.id?.toString(),
    team?.team_id?.toString(),
  );

  const { data } = useTeamAndBossSections(
    boss?.id?.toString(),
    team?.team_id?.toString(),
  );

  const sections = useMemo(() => data?.sections ?? [], [data?.sections]);
  const selectedSection = sections.find((s) => s.id === selectedSectionId);

  // Auto-select the most recently added section when boss is selected and no section is in the URL
  useEffect(() => {
    if (urlSectionId || sections.length === 0) return;
    const newest = sections.reduce((a, b) =>
      new Date(a.created_at) > new Date(b.created_at) ? a : b,
    );
    navigate(`/prep/${boss?.id}/section/${newest.id}`, { replace: true });
  }, [sections, urlSectionId, boss?.id, navigate]);

  // Scroll to and highlight a linked note
  useEffect(() => {
    if (hasScrolledToNote.current) return;
    if (urlNoteId == null || !selectedSection) return;

    const noteExists = selectedSection.notes?.some((n) => n.id === urlNoteId);
    if (!noteExists) return;

    requestAnimationFrame(() => {
      const el = document.querySelector(`[data-note-id="${urlNoteId}"]`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        setHighlightedNoteId(urlNoteId);
        hasScrolledToNote.current = true;
        setTimeout(() => setHighlightedNoteId(null), 2000);
      }
    });
  }, [urlNoteId, selectedSection]);

  const closeRaidplan = () => {
    navigate(`/prep/${urlBossId}/section/${urlSectionId}`);
  };
  const changeRaidplanTab = (newTabId: string) => {
    navigate(
      `/prep/${urlBossId}/section/${urlSectionId}/raidplan/${raidplanShareId}/tab/${newTabId}`,
      { replace: true },
    );
  };

  // Notes Fullscreen hides the sections column on desktop, which is where
  // the sticky raidplan viewer normally lives — fall back to a floating
  // window so raidplan links in notes still have somewhere to render.
  const showRaidplanFloating = layoutMode === "notes" && !!raidplanShareId;

  const raidplanJsx = (
    <div className="sticky top-0 z-10 pb-3">
      {raidplanShareId && isPlanLoading ? (
        <Card variant="elevated" hover={false}>
          <div className="flex flex-col gap-1">
            <div className="flex flex-row gap-2 items-center">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-8 w-10 rounded-xl bg-slate-200 dark:bg-slate-700 animate-pulse"
                />
              ))}
              <div className="h-8 w-10 rounded-xl bg-slate-200 dark:bg-slate-700 animate-pulse" />
            </div>
            <div className="aspect-video w-full rounded-lg bg-slate-200 dark:bg-slate-700 animate-pulse" />
          </div>
        </Card>
      ) : planData ? (
        <div className="w-full">
          <PlanViewer
            viewUrl={`${planData?.sequence}/${planData?.share_id}`}
            onClose={closeRaidplan}
            onTabChange={changeRaidplanTab}
            tabs={planData?.content}
            startingId={tabId}
          />
        </div>
      ) : (
        <>
        <StaticHeroImage
          imageUrl={splash_img_url ?? ""}
          className="aspect-video rounded-lg"
          title={
            <h1 className="font-montserrat text-2xl font-bold dark:text-white text-black bg-blend-color-burn">
              {name}
            </h1>
          }
          backgroundPosition="center 10%"
        />
        <button
          onClick={() => setShowAssignments(true)}
          className="mt-2 flex items-center gap-2 px-4 py-2 rounded-lg font-semibold font-montserrat text-sm bg-slate-800/70 hover:bg-slate-700/80 border border-slate-700 text-slate-300 hover:text-white transition-all duration-200"
        >
          <ClipboardList className="w-4 h-4" />
          Assignments
          <span className="text-[9px] font-bold font-montserrat px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-400 border border-cyan-500/30 uppercase tracking-wider leading-none">
            Beta
          </span>
        </button>
        </>
      )}
    </div>
  );

  return (
    <>
      {/* Mobile tab switcher */}
      <div className="flex lg:hidden gap-1 mb-2 p-1 bg-slate-200/30 dark:bg-slate-800/30 rounded-xl shrink-0">
        {(["Raidplan", "Sections", "Notes"] as const).map((label, i) => (
          <button
            key={label}
            onClick={() => setActivePanel(i as 0 | 1 | 2)}
            className={`flex-1 py-2 text-sm font-montserrat font-semibold rounded-lg transition-all duration-150 ${
              activePanel === i
                ? "bg-white dark:bg-slate-700 text-black dark:text-white shadow-sm"
                : "text-slate-500"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div
        className="flex-1 min-h-0 lg:h-[calc(100vh-10rem)] overflow-hidden"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        <div
          className="flex h-full transition-transform duration-300 ease-out"
          style={
            isMobile
              ? {
                  width: "300%",
                  transform: `translateX(-${activePanel * 33.333}%)`,
                }
              : undefined
          }
        >
          {/* Panel 0: Raidplan (mobile only) */}
          <div
            className="lg:hidden flex flex-col h-full overflow-y-auto"
            style={isMobile ? { width: "33.333%" } : undefined}
          >
            {raidplanJsx}
          </div>

          {/* Panel 1: Sections */}
          <div
            className={`flex flex-col h-full overflow-y-auto ${
              layoutMode === "notes" ? "lg:hidden" : "lg:w-1/2"
            }`}
            style={isMobile ? { width: "33.333%" } : undefined}
          >
            {/* Desktop only: sticky raidplan above sections */}
            <div className="hidden lg:block">{raidplanJsx}</div>
            <div className="flex flex-row gap-2 items-center justify-between pl-3">
              <div className="flex flex-row items-center gap-2">
                <div className="w-1 h-5 bg-gradient-to-b from-indigo-500 to-purple-600 rounded-full" />
                <h1 className="font-montserrat text-black dark:text-white text-4xl">
                  Sections
                </h1>
              </div>
              {isUserAdmin && (
                <Button
                  variant="primary"
                  size="xs"
                  onClick={() => setIsAddingSection(true)}
                  className="mt-2"
                >
                  Add Section <PlusIcon className="w-4 h-4 ml-1" />
                </Button>
              )}
            </div>
            {actionError && (
              <div className="px-3 pt-2">
                <Alert type="danger" title="Something went wrong">
                  {actionError}
                </Alert>
              </div>
            )}
            <div className="flex flex-col flex-2 gap-3 mt-3 p-4 overflow-y-scroll scrollbar-indigo">
              {sections.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 px-6">
                  <div className="relative mb-6">
                    <div className="absolute inset-0 bg-gradient-to-r from-cyan-500/20 to-blue-600/20 blur-2xl rounded-full" />
                    <div className="relative bg-slate-800/50 backdrop-blur-sm border border-slate-700/50 rounded-full p-6">
                      <Library className="w-12 h-12 text-cyan-400" />
                    </div>
                  </div>
                  <h3 className="font-montserrat text-2xl font-bold text-black dark:text-white mb-2">
                    No Sections Yet
                  </h3>
                  <p className="font-montserrat text-sm text-slate-600 dark:text-slate-400 text-center max-w-md mb-4">
                    {isUserAdmin
                      ? "Click the 'Add Section' button above to create your first section and start organizing your boss strategy."
                      : "No sections yet. Contact your team admin to start organizing this boss's strategy."}
                  </p>
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {sections.map((section) => {
                    const isSelected = selectedSection?.id === section?.id;
                    return (
                      <Card
                        key={section.id}
                        variant={section.variant}
                        hover={false}
                        isActive={isSelected}
                        onClick={() => {
                          if (isSelected) return;
                          navigate(`/prep/${boss?.id}/section/${section.id}`, {
                            replace: true,
                          });
                        }}
                      >
                        <div className="flex flex-col gap-2">
                          <div className="flex flex-row justify-between items-center">
                            <h2 className="font-montserrat text-xl font-bold text-black dark:text-white">
                              {section?.name || "Section Name"}
                            </h2>
                            <div className="flex items-center gap-2">
                              {section.tags.length > 0 && (
                                <div className="flex flex-wrap gap-2">
                                  {section.tags.split("-$-").map((tag) => (
                                    <Badge
                                      key={tag}
                                      variant="primary"
                                      uppercase={false}
                                    >
                                      {tag}
                                    </Badge>
                                  ))}
                                </div>
                              )}
                              {isUserAdmin && (
                                <div
                                  className="flex items-center gap-1"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  {pendingDeleteSectionId === section.id ? (
                                    <>
                                      <span className="text-xs text-rose-400 font-medium font-montserrat mr-1">
                                        Delete?
                                      </span>
                                      <button
                                        onClick={() => {
                                          deleteSection(section.id, {
                                            onError: onActionError("Couldn't delete that section — try again."),
                                          });
                                          setPendingDeleteSectionId(null);
                                        }}
                                        className="px-2 py-1 rounded-lg text-xs font-medium font-montserrat bg-rose-500/20 text-rose-400 hover:bg-rose-500/40 transition-colors"
                                      >
                                        Yes
                                      </button>
                                      <button
                                        onClick={() =>
                                          setPendingDeleteSectionId(null)
                                        }
                                        className="px-2 py-1 rounded-lg text-xs font-medium font-montserrat bg-slate-700/50 text-slate-400 hover:bg-slate-600/50 transition-colors"
                                      >
                                        No
                                      </button>
                                    </>
                                  ) : (
                                    <>
                                      <button
                                        onClick={() =>
                                          setEditingSection(section)
                                        }
                                        className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-400 hover:bg-slate-700/50 transition-colors"
                                      >
                                        <Pencil className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        onClick={() =>
                                          setPendingDeleteSectionId(section.id)
                                        }
                                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-700/50 transition-colors"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      </Card>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div
            className={
              layoutMode === "split"
                ? "hidden lg:block w-px bg-slate-300 dark:bg-slate-700 mx-4 shrink-0"
                : "hidden"
            }
          />

          {/* Panel 2: Notes */}
          <div
            className={`flex flex-col h-full overflow-y-auto ${
              layoutMode === "notes" ? "lg:w-full" : "lg:w-1/2"
            }`}
            style={isMobile ? { width: "33.333%" } : undefined}
          >
            {layoutMode === "notes" && sections.length > 0 && (
              <div className="hidden lg:flex flex-row gap-2 overflow-x-auto pb-3 mb-4 border-b border-slate-300 dark:border-slate-700 shrink-0">
                {sections.map((section) => {
                  const isSelected = selectedSection?.id === section?.id;
                  return (
                    <button
                      key={section.id}
                      onClick={() => {
                        if (isSelected) return;
                        navigate(`/prep/${boss?.id}/section/${section.id}`, {
                          replace: true,
                        });
                      }}
                      className={`shrink-0 px-3 py-1.5 rounded-lg text-sm font-montserrat font-medium whitespace-nowrap transition-colors duration-150 border ${
                        isSelected
                          ? "bg-cyan-500/20 border-cyan-500 text-cyan-400"
                          : "bg-slate-200/50 dark:bg-slate-800/50 border-transparent text-slate-600 dark:text-slate-400 hover:bg-slate-300/50 dark:hover:bg-slate-700/50 hover:text-slate-900 dark:hover:text-slate-200"
                      }`}
                    >
                      {section?.name || "Section"}
                    </button>
                  );
                })}
              </div>
            )}
            <div className="flex flex-row gap-2 items-center justify-between">
              <div className="flex flex-row gap-2 items-center">
                <div className="w-1 h-5 bg-gradient-to-b from-orange-500 to-red-600 rounded-full" />
                <h1 className="font-montserrat text-black dark:text-white text-4xl">
                  Notes
                </h1>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowMarkdownGuide(true)}
                >
                  <HelpCircle className="w-4 h-4" /> Markdown Guide
                </Button>
                {selectedSection && isUserAdmin && (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => setIsAddingNote(true)}
                  >
                    Add Note <PlusIcon className="w-4 h-4" />
                  </Button>
                )}
              </div>
            </div>

            <div className="overflow-y-auto h-full scrollbar-warm mt-4">
              {!selectedSection ? (
                <div className="flex flex-col items-center justify-center py-16 px-6">
                  <div className="relative mb-6">
                    <div className="absolute inset-0 bg-gradient-to-r from-orange-500/20 to-red-600/20 blur-2xl rounded-full" />
                    <div className="relative bg-slate-800/50 backdrop-blur-sm border border-slate-700/50 rounded-full p-6">
                      <FileText className="w-12 h-12 text-orange-400" />
                    </div>
                  </div>
                  <h3 className="font-montserrat text-2xl font-bold text-black dark:text-white mb-2">
                    No Section Selected
                  </h3>
                  <p className="font-montserrat text-sm text-slate-600 dark:text-slate-400 text-center max-w-md">
                    Select a section from the left to view and edit its notes.
                  </p>
                </div>
              ) : (
                <div className="flex flex-col gap-4">
                  {selectedSection.notes && selectedSection.notes.length > 0 ? (
                    selectedSection.notes.map((note) => (
                      <div
                        key={note.id}
                        data-note-id={note.id}
                        style={themeCssVars(notePalette) as CSSProperties}
                        className={`bg-(--nt-card-bg) backdrop-blur-sm border border-(--nt-card-border) ${noteTheme.card.radius} p-5 ${noteTheme.card.shadow} ${
                          highlightedNoteId === note.id
                            ? "animate-note-highlight"
                            : ""
                        }`}
                      >
                        <div className="flex items-start gap-3 mb-3">
                          <div className="w-1 h-5 bg-gradient-to-b from-blue-500 to-cyan-600 rounded-full" />
                          <div className="flex-1">
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {(() => {
                                const date = new Date(note.created_at);

                                if (isNaN(date.getTime())) {
                                  return "Date unavailable";
                                }

                                return date.toLocaleString("en-US", {
                                  month: "short",
                                  day: "numeric",
                                  year: "numeric",
                                  hour: "numeric",
                                  minute: "2-digit",
                                  hour12: true,
                                });
                              })()}
                            </p>
                          </div>
                          {note.has_diff && (
                            <button
                              onClick={() => toggleDiff(note.id)}
                              title={
                                hiddenDiffIds.has(note.id)
                                  ? "Show changes"
                                  : "Hide changes"
                              }
                              className={`p-1.5 rounded-lg transition-colors ${
                                hiddenDiffIds.has(note.id)
                                  ? "text-slate-400 hover:text-amber-400 hover:bg-slate-200/50 dark:hover:bg-slate-700/50"
                                  : "text-amber-400 bg-amber-500/10 hover:bg-amber-500/20"
                              }`}
                            >
                              <History className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {isUserAdmin && (
                            <div className="flex items-center gap-1 shrink-0">
                              {pendingDeleteNoteId === note.id ? (
                                <>
                                  <span className="text-xs text-rose-400 font-medium font-montserrat mr-1">
                                    Delete?
                                  </span>
                                  <button
                                    onClick={() => {
                                      deleteNote(note.id, {
                                        onError: onActionError("Couldn't delete that note — try again."),
                                      });
                                      setPendingDeleteNoteId(null);
                                    }}
                                    className="px-2 py-1 rounded-lg text-xs font-medium font-montserrat bg-rose-500/20 text-rose-400 hover:bg-rose-500/40 transition-colors"
                                  >
                                    Yes
                                  </button>
                                  <button
                                    onClick={() => setPendingDeleteNoteId(null)}
                                    className="px-2 py-1 rounded-lg text-xs font-medium font-montserrat bg-slate-200/50 dark:bg-slate-700/50 text-slate-400 hover:bg-slate-300/50 dark:hover:bg-slate-600/50 transition-colors"
                                  >
                                    No
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    onClick={() =>
                                      setEditingNote({
                                        id: note.id,
                                        content: note.content,
                                      })
                                    }
                                    className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-400 hover:bg-slate-200/50 dark:hover:bg-slate-700/50 transition-colors"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    onClick={() =>
                                      setPendingDeleteNoteId(note.id)
                                    }
                                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-200/50 dark:hover:bg-slate-700/50 transition-colors"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="font-montserrat text-slate-700 dark:text-slate-300 prose prose-sm dark:prose-invert max-w-none">
                          {note.has_diff && !hiddenDiffIds.has(note.id) ? (
                            <NoteDiffView
                              diffs={note.diffs!}
                              theme={markdownTheme}
                              size={markdownSize}
                            />
                          ) : (
                            <MarkdownRenderer
                              size={markdownSize}
                              theme={markdownTheme}
                            >
                              {note.content}
                            </MarkdownRenderer>
                          )}
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="flex flex-col items-center justify-center py-12 px-6 border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-lg">
                      <FileText className="w-10 h-10 text-slate-400 dark:text-slate-600 mb-3" />
                      <p className="font-montserrat text-sm text-slate-600 dark:text-slate-400 text-center mb-4">
                        {isUserAdmin
                          ? "No notes added yet. Click the button above to add your first note."
                          : "No notes added yet. Contact your team admin to add notes."}
                      </p>
                      {isUserAdmin && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setIsAddingNote(true)}
                        >
                          Add Your First Note <PlusIcon className="w-4 h-4" />
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
        {/* end sliding track */}
      </div>
      {/* end overflow container */}

      <AddSectionModal
        isOpen={isAddingSection || editingSection !== null}
        onClose={() => {
          setIsAddingSection(false);
          setEditingSection(null);
        }}
        title={`${boss?.name} for ${team?.team?.name}`}
        initialValues={editSectionInitialValues}
        onSave={(form) => {
          setActionError(null);
          const variant = Array.isArray(form.variant)
            ? form.variant.join("-$-")
            : form.variant;
          const tags = form.tags.join("-$-");
          if (editingSection) {
            updateSection(
              {
                sectionId: editingSection.id,
                name: form.sectionName,
                description: form.description,
                variant,
                tags,
              },
              {
                onSuccess: () => setEditingSection(null),
                onError: onActionError("Couldn't save that section — try again."),
              },
            );
          } else {
            createSection(
              {
                boss_id: boss?.id as number,
                team_id: team?.team_id as number,
                description: form.description,
                name: form.sectionName,
                variant,
                tags,
              },
              {
                onSuccess: () => setIsAddingSection(false),
                onError: onActionError("Couldn't create that section — try again."),
              },
            );
          }
        }}
      />

      <AddNoteModal
        isOpen={isAddingNote || editingNote !== null}
        onClose={() => {
          setIsAddingNote(false);
          setEditingNote(null);
        }}
        title={`${selectedSection?.name}`}
        initialValues={editNoteInitialValues}
        urlBossId={boss?.id?.toString()}
        urlSectionId={selectedSection?.id?.toString()}
        onSave={(formState) => {
          setActionError(null);
          if (editingNote) {
            updateNote(
              { noteId: editingNote.id, content: formState.content },
              {
                onSuccess: () => setEditingNote(null),
                onError: onActionError("Couldn't save that note — try again."),
              },
            );
          } else {
            createNote(
              {
                section_id: selectedSection?.id as number,
                content: formState.content,
              },
              {
                onSuccess: () => setIsAddingNote(false),
                onError: onActionError("Couldn't create that note — try again."),
              },
            );
          }
        }}
      />

      <MarkdownGuideModal
        isOpen={showMarkdownGuide}
        onClose={() => setShowMarkdownGuide(false)}
      />

      <AssignmentsModal
        isOpen={showAssignments}
        onClose={() => setShowAssignments(false)}
        assignments={boss?.assignment_map?.assignments ?? []}
        note={assignmentNoteData?.assignment_note?.note}
        noteUpdatedAt={assignmentNoteData?.assignment_note?.updated_at}
        teamId={team?.team_id?.toString()}
        bossId={boss?.id?.toString()}
        isAdmin={isUserAdmin}
      />

      <RaidplanFloatingViewer
        isVisible={showRaidplanFloating}
        raidplanShareId={raidplanShareId}
        isLoading={isPlanLoading}
        planData={planData}
        tabId={tabId}
        onClose={closeRaidplan}
      />

      {/*
        Notes Fullscreen hides the sections column on desktop, which is
        where the Assignments button normally lives (below the raidplan
        hero image) — same gap the raidplan drawer/floating-viewer fixed
        earlier, same fix shape: a floating trigger for just this layout.
        Top-right rather than bottom-right/bottom-left: the raidplan pill
        and the app-wide Droptimizer popup already claim those corners.
      */}
      {layoutMode === "notes" && (
        <button
          onClick={() => setShowAssignments(true)}
          className="hidden lg:flex fixed top-6 right-6 z-(--z-floating) items-center gap-2 px-4 py-2 rounded-lg font-semibold font-montserrat text-sm bg-slate-800/70 hover:bg-slate-700/80 border border-slate-700 text-slate-300 hover:text-white shadow-lg transition-all duration-200"
        >
          <ClipboardList className="w-4 h-4" />
          Assignments
          <span className="text-[9px] font-bold font-montserrat px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-400 border border-cyan-500/30 uppercase tracking-wider leading-none">
            Beta
          </span>
        </button>
      )}
    </>
  );
};

const UnauthenticatedPrepView: FC = () => {
  const { colorMode } = useTheme();
  const [authError, setAuthError] = useState<string | null>(null);

  return (
    <div className="w-full min-h-screen flex flex-col items-center justify-center p-8">
      <div className="max-w-5xl w-full space-y-12">
        {/* Hero Section */}
        <div className="text-center space-y-6">
          <div className="inline-flex p-4 bg-gradient-to-br from-purple-500/20 to-pink-600/20 rounded-2xl backdrop-blur-sm border border-purple-500/30 mb-4">
            <BookOpen className="w-16 h-16 text-purple-400" />
          </div>
          <div className="space-y-4">
            <h1 className="font-montserrat text-5xl font-black bg-gradient-to-r from-purple-400 via-pink-500 to-rose-600 bg-clip-text text-transparent">
              Strategy Prep
            </h1>
            <p className="text-2xl font-semibold text-slate-600 dark:text-slate-300">
              Build Comprehensive Boss Guides
            </p>
          </div>
          <p className="text-lg text-slate-500 dark:text-slate-400 max-w-2xl mx-auto">
            Create detailed strategy notes, organize mechanics by phase, and
            collaborate with your team to master every encounter.
          </p>
        </div>

        {/* Feature Highlights */}
        <div className="grid md:grid-cols-3 gap-6">
          <Card variant="elevated" hover={true}>
            <div className="flex flex-col items-center text-center gap-4 p-4">
              <div className="p-3 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-xl shadow-lg shadow-indigo-500/30">
                <Library className="w-8 h-8 text-white" />
              </div>
              <div className="space-y-2">
                <h3 className="font-montserrat text-xl font-bold dark:text-white text-black">
                  Organized Sections
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Break down encounters into manageable sections - phases,
                  mechanics, positioning, and more.
                </p>
              </div>
            </div>
          </Card>

          <Card variant="elevated" hover={true}>
            <div className="flex flex-col items-center text-center gap-4 p-4">
              <div className="p-3 bg-gradient-to-br from-orange-500 to-red-600 rounded-xl shadow-lg shadow-orange-500/30">
                <FileText className="w-8 h-8 text-white" />
              </div>
              <div className="space-y-2">
                <h3 className="font-montserrat text-xl font-bold dark:text-white text-black">
                  Markdown Notes
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Write detailed notes with full markdown support for
                  formatting, lists, and emphasis.
                </p>
              </div>
            </div>
          </Card>

          <Card variant="elevated" hover={true}>
            <div className="flex flex-col items-center text-center gap-4 p-4">
              <div className="p-3 bg-gradient-to-br from-cyan-500 to-blue-600 rounded-xl shadow-lg shadow-cyan-500/30">
                <Users className="w-8 h-8 text-white" />
              </div>
              <div className="space-y-2">
                <h3 className="font-montserrat text-xl font-bold dark:text-white text-black">
                  Team Collaboration
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Work together with your raid team to build and refine
                  strategies for progression.
                </p>
              </div>
            </div>
          </Card>
        </div>

        {/* How It Works */}
        <Card variant="bordered" hover={false}>
          <div className="space-y-6 p-4">
            <div className="flex items-center gap-2">
              <div className="w-1 h-6 bg-gradient-to-b from-purple-500 to-pink-600 rounded-full" />
              <h2 className="font-montserrat text-2xl font-bold dark:text-white text-black">
                How It Works
              </h2>
            </div>
            <div className="grid md:grid-cols-2 gap-6">
              <div className="flex gap-4">
                <div className="flex-shrink-0 w-8 h-8 rounded-full bg-gradient-to-br from-purple-500 to-pink-600 flex items-center justify-center text-white font-bold">
                  1
                </div>
                <div className="space-y-1">
                  <h4 className="font-semibold dark:text-white text-black">
                    Select a Boss
                  </h4>
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    Choose a raid boss from the sidebar to start building your
                    strategy guide.
                  </p>
                </div>
              </div>
              <div className="flex gap-4">
                <div className="flex-shrink-0 w-8 h-8 rounded-full bg-gradient-to-br from-purple-500 to-pink-600 flex items-center justify-center text-white font-bold">
                  2
                </div>
                <div className="space-y-1">
                  <h4 className="font-semibold dark:text-white text-black">
                    Create Sections
                  </h4>
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    Organize your strategy into sections like phases,
                    assignments, or cooldown rotations, with optional tags
                    to label each one.
                  </p>
                </div>
              </div>
              <div className="flex gap-4">
                <div className="flex-shrink-0 w-8 h-8 rounded-full bg-gradient-to-br from-purple-500 to-pink-600 flex items-center justify-center text-white font-bold">
                  3
                </div>
                <div className="space-y-1">
                  <h4 className="font-semibold dark:text-white text-black">
                    Add Notes
                  </h4>
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    Write detailed notes for each section with full markdown
                    formatting.
                  </p>
                </div>
              </div>
              <div className="flex gap-4">
                <div className="flex-shrink-0 w-8 h-8 rounded-full bg-gradient-to-br from-purple-500 to-pink-600 flex items-center justify-center text-white font-bold">
                  4
                </div>
                <div className="space-y-1">
                  <h4 className="font-semibold dark:text-white text-black">
                    Share & Collaborate
                  </h4>
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    Your team can view, edit, and contribute to the strategy
                    guide together.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </Card>

        {/* Login Section */}
        <Card variant="gradient" hover={false}>
          <div className="flex flex-col items-center gap-6 p-8 text-center">
            <div className="space-y-3">
              <h2 className="font-montserrat text-3xl font-bold text-white">
                Ready to Start Prepping?
              </h2>
              <p className="text-white/90 text-lg max-w-2xl">
                Sign in to create your first boss strategy guide and start
                organizing your raid team's approach to challenging encounters.
              </p>
            </div>
            <div className="w-full max-w-md">
              <Descope
                flowId="sign-up-or-in"
                theme={colorMode}
                onError={() =>
                  setAuthError("We couldn't sign you in. Please try again.")
                }
              />
              {authError && (
                <p className="text-sm text-rose-300 font-montserrat text-center mt-2">
                  {authError}
                </p>
              )}
            </div>
          </div>
        </Card>

        {/* Quick Tip */}
        <div className="flex items-center justify-center gap-3 text-slate-500 dark:text-slate-400">
          <Lightbulb className="w-5 h-5" />
          <p className="text-sm">
            Pair strategy notes with visual raid plans for the ultimate prep
            experience
          </p>
        </div>
      </div>
    </div>
  );
};

const NoSelectedBossDisplay: FC = () => {
  const { boss, setBoss } = useTeam();
  const { data: expData } = useCurrentExpansion();

  const raids =
    expData
      ?.flatMap(
        (exp) =>
          exp?.seasons?.flatMap(
            (s) => s?.raids?.map((raid, i) => ({ raid, index: i })) ?? [],
          ) ?? [],
      )
      ?.sort((a, b) => a.raid.order - b.raid.order) ?? [];

  return (
    <div className="w-full flex flex-col items-center justify-center py-16">
      <div className="max-w-3xl w-full space-y-6">
        <Card variant="elevated" hover={false}>
          <div className="flex flex-col items-center text-center gap-5 p-10">
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-widest text-cyan-500">
                Encounter Guide
              </p>
              <h2 className="font-montserrat text-3xl font-bold dark:text-white text-black">
                Select a Boss to Begin
              </h2>
              <p className="text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                Pick a raid boss to view and edit strategy notes for your team.
              </p>
            </div>
            <div className="flex flex-col items-center gap-2 pt-2 w-72">
              <span className="text-xs text-slate-500 dark:text-slate-500">
                Choose a boss
              </span>
              <BossDropdown
                raids={raids}
                boss={boss}
                setBoss={setBoss}
                fullWidth
              />
            </div>
          </div>
        </Card>

        <div className="grid md:grid-cols-2 gap-4">
          <Card variant="bordered" hover={false}>
            <div className="flex items-start gap-4 p-4">
              <div className="shrink-0 p-2 bg-indigo-500/20 rounded-lg">
                <Library className="w-6 h-6 text-indigo-400" />
              </div>
              <div className="space-y-1">
                <h3 className="font-montserrat font-bold dark:text-white text-black">
                  Sections & Phases
                </h3>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Organize each encounter into phases, mechanics, and
                  role-specific assignments.
                </p>
              </div>
            </div>
          </Card>

          <Card variant="bordered" hover={false}>
            <div className="flex items-start gap-4 p-4">
              <div className="shrink-0 p-2 bg-orange-500/20 rounded-lg">
                <FileText className="w-6 h-6 text-orange-400" />
              </div>
              <div className="space-y-1">
                <h3 className="font-montserrat font-bold dark:text-white text-black">
                  Markdown Notes
                </h3>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Write rich notes with headers, lists, bold, and italics — no
                  special tools needed.
                </p>
              </div>
            </div>
          </Card>

          <Card variant="bordered" hover={false}>
            <div className="flex items-start gap-4 p-4">
              <div className="shrink-0 p-2 bg-cyan-500/20 rounded-lg">
                <Users className="w-6 h-6 text-cyan-400" />
              </div>
              <div className="space-y-1">
                <h3 className="font-montserrat font-bold dark:text-white text-black">
                  Team Collaboration
                </h3>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Admins author and update guides while the whole team follows
                  along in real time.
                </p>
              </div>
            </div>
          </Card>

          <Card variant="bordered" hover={false}>
            <div className="flex items-start gap-4 p-4">
              <div className="shrink-0 p-2 bg-purple-500/20 rounded-lg">
                <Lightbulb className="w-6 h-6 text-purple-400" />
              </div>
              <div className="space-y-1">
                <h3 className="font-montserrat font-bold dark:text-white text-black">
                  Role Tags
                </h3>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Tag sections by role — Tank, Healer, DPS — so everyone finds
                  what's relevant to them.
                </p>
              </div>
            </div>
          </Card>
        </div>

        <Card variant="outlined" hover={false}>
          <div className="flex flex-col md:flex-row items-center justify-between gap-4 p-6">
            <div className="text-center md:text-left">
              <h3 className="font-montserrat text-lg font-bold dark:text-white text-black mb-1">
                Need a Visual Layout Too?
              </h3>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Create positioning diagrams and movement guides with the Raid
                Planner.
              </p>
            </div>
            <Link to="/plan/midnight">
              <Button variant="primary" size="sm">
                Open Planner
                <ArrowRight className="w-4 h-4" />
              </Button>
            </Link>
          </div>
        </Card>
      </div>
    </div>
  );
};
