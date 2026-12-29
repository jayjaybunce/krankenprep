import {
  useTeam,
  useTheme,
  usePrepPreferences,
  useDocumentTitle,
  useIsMobile,
} from "../../hooks";
import { PrepPreferencesProvider } from "../../context/PrepPreferencesProvider";
import { useCallback, useEffect, useMemo, useRef, useState, type FC } from "react";
import { useSession, Descope } from "@descope/react-sdk";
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
  Pencil,
  Trash2,
  X,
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
import { noteThemes } from "../../data/noteThemes";
import type { MarkdownSize } from "../../context/PrepPreferencesContext";
import { BossDropdown } from "../BossSelection";
import { AssignmentsModal } from "../modals/AssignmentsModal";
import { parsePrepSplat, prepPath, type PrepRoute } from "../Prep/prepRoute";
import { PrepHeader } from "../Prep/PrepHeader";
import { SectionPicker, SectionsSidebar } from "../Prep/SectionNav";
import { ConfirmDelete, IconAction, NoteCard } from "../Prep/NoteCard";
import { RaidplanPanel } from "../Prep/RaidplanPanel";
import { SplitHandle } from "../Prep/SplitHandle";
import { clampSplit } from "../Prep/split";

// Notes read best at a limited line length; bigger text gets a bit more room.
const readingWidth: Record<MarkdownSize, string> = {
  small: "max-w-3xl",
  medium: "max-w-4xl",
  large: "max-w-5xl",
};

export const Prep: FC = () => {
  const { boss, setBoss } = useTeam();
  const { isAuthenticated, isSessionLoading } = useSession();
  const { "*": splat = "" } = useParams();
  const route = useMemo(() => parsePrepSplat(splat), [splat]);
  const { data: expData } = useCurrentExpansion();

  useDocumentTitle("Prep", boss?.name);

  // Keep the selected boss in step with the URL. This runs whenever they
  // differ (not only when no boss is selected yet), so back/forward and
  // pasted links to another boss show the boss the URL names.
  useEffect(() => {
    if (!route.bossId || !expData) return;
    if (boss?.id === Number(route.bossId)) return;

    for (const exp of expData) {
      for (const season of exp.seasons ?? []) {
        for (const raid of season.raids ?? []) {
          for (const b of raid.bosses ?? []) {
            if (b.id === Number(route.bossId)) {
              setBoss(b);
              return;
            }
          }
        }
      }
    }
  }, [route.bossId, expData, boss, setBoss]);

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
      {boss ? (
        <div className="w-full flex flex-col px-3 py-3 lg:px-5 lg:py-4 lg:h-screen">
          <BossDisplay route={route} />
        </div>
      ) : (
        <div className="w-full h-full flex flex-col items-center px-4 py-5">
          <NoSelectedBossDisplay />
        </div>
      )}
    </PrepPreferencesProvider>
  );
};

const formatSectionTags = (tags: string) => tags.split("-$-").filter(Boolean);

const BossDisplay: FC<{ route: PrepRoute }> = ({ route }) => {
  const navigate = useNavigate();
  const { team, boss } = useTeam();
  const { data: expData } = useCurrentExpansion();
  const {
    markdownSize,
    markdownTheme,
    layoutMode,
    setLayoutMode,
    raidplanDock,
    setRaidplanDock,
    raidplanSplit,
    setRaidplanSplit,
  } = usePrepPreferences();
  const { colorMode } = useTheme();
  const noteTheme = noteThemes[markdownTheme];
  const notePalette = colorMode === "dark" ? noteTheme.dark : noteTheme.light;
  const isMobile = useIsMobile();

  const [isAddingSection, setIsAddingSection] = useState(false);
  const [isAddingNote, setIsAddingNote] = useState(false);
  const [showMarkdownGuide, setShowMarkdownGuide] = useState(false);
  const [showAssignments, setShowAssignments] = useState(false);
  const [confirmingSectionDelete, setConfirmingSectionDelete] = useState(false);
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
            tags: formatSectionTags(editingSection.tags),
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

  const isUserAdmin = ["owner", "admin"].includes(team?.name ?? "");
  const bossId = boss?.id?.toString();
  const raidName = useMemo(() => {
    for (const exp of expData ?? []) {
      for (const season of exp.seasons ?? []) {
        for (const raid of season.raids ?? []) {
          if (raid.id === boss?.raid_id) return raid.name;
        }
      }
    }
    return undefined;
  }, [expData, boss?.raid_id]);

  // Poll while the assignments modal is open so the 20-30 people who might
  // be looking at it during raid get told a newer note exists, instead of
  // everyone needing to refresh the page whenever assignments change.
  const { data: assignmentNoteData } = useAssignmentNote(
    team?.team_id?.toString(),
    bossId,
    showAssignments ? 20000 : false,
  );

  const { mutate: createSection } = useCreateSection(bossId, team?.id?.toString());
  const { mutate: updateSection } = useUpdateSection(bossId, team?.team_id?.toString());
  const { mutate: deleteSection } = useDeleteSection(bossId, team?.team_id?.toString());
  const { mutate: createNote } = useCreateNote(bossId, team?.id?.toString());
  const { mutate: updateNote } = useUpdateNote(bossId, team?.team_id?.toString());
  const { mutate: deleteNote } = useDeleteNote(bossId, team?.team_id?.toString());

  const { data, isLoading: isSectionsLoading } = useTeamAndBossSections(
    bossId,
    team?.team_id?.toString(),
  );
  const sections = useMemo(() => data?.sections ?? [], [data?.sections]);
  const selectedSection = sections.find((s) => s.id === route.sectionId);

  const raidplanShareId = route.raidplanId;
  const { data: planData, isLoading: isPlanLoading } = useGetRaidplanById(
    raidplanShareId ?? "",
    !!raidplanShareId,
  );

  // The URL and the selected boss can briefly disagree while the boss is
  // being synced from the URL; don't redirect on stale data in that window.
  const urlMatchesBoss = !route.bossId || route.bossId === bossId;

  // Land on the newest section (sections double as a weekly prog log, so
  // newest is usually what people came for), and recover when the URL's
  // section no longer exists, e.g. right after it was deleted.
  useEffect(() => {
    if (!urlMatchesBoss || sections.length === 0) return;
    if (route.sectionId && sections.some((s) => s.id === route.sectionId)) return;
    const newest = sections.reduce((a, b) =>
      new Date(a.created_at) > new Date(b.created_at) ? a : b,
    );
    navigate(prepPath({ bossId, sectionId: newest.id }), { replace: true });
  }, [sections, route.sectionId, urlMatchesBoss, bossId, navigate]);

  const goToSection = useCallback(
    (sectionId: number) => {
      if (sectionId === route.sectionId) return;
      setConfirmingSectionDelete(false);
      navigate(
        prepPath({
          bossId,
          sectionId,
          raidplanId: route.raidplanId,
          tabId: route.tabId,
        }),
        { replace: true },
      );
    },
    [navigate, bossId, route.sectionId, route.raidplanId, route.tabId],
  );

  const closeRaidplan = useCallback(() => {
    navigate(prepPath({ bossId, sectionId: route.sectionId }));
  }, [navigate, bossId, route.sectionId]);

  // When switching sections, start the new one at its top. Not on first
  // load (that would scroll the boss header away on mobile), and not for
  // note links (the note scroll below takes over).
  const mainRef = useRef<HTMLElement>(null);
  const sectionTopRef = useRef<HTMLDivElement>(null);
  const prevSectionId = useRef(route.sectionId);
  useEffect(() => {
    if (prevSectionId.current === route.sectionId) return;
    const isSwitch = prevSectionId.current != null;
    prevSectionId.current = route.sectionId;
    if (!isSwitch || route.noteId) return;

    if (!isMobile) {
      // Desktop: the notes column is its own scroller.
      mainRef.current?.scrollTo({ top: 0 });
      return;
    }
    // Mobile: the page scrolls. Only jump if the section's top is hidden
    // under the top bar.
    const el = sectionTopRef.current;
    if (el && el.getBoundingClientRect().top < 48) {
      el.scrollIntoView({ block: "start" });
    }
  }, [route.sectionId, route.noteId, isMobile]);

  // Scroll to and highlight a linked note, once per link.
  const scrolledToNoteId = useRef<number | null>(null);
  useEffect(() => {
    const noteId = route.noteId;
    if (noteId == null || scrolledToNoteId.current === noteId) return;
    if (!selectedSection?.notes?.some((n) => n.id === noteId)) return;

    const raf = requestAnimationFrame(() => {
      const el = document.querySelector(`[data-note-id="${noteId}"]`);
      if (!el) return;
      el.scrollIntoView({ behavior: "smooth", block: "start" });
      scrolledToNoteId.current = noteId;
      setHighlightedNoteId(noteId);
      setTimeout(() => setHighlightedNoteId(null), 2000);
    });
    return () => cancelAnimationFrame(raf);
  }, [route.noteId, selectedSection]);

  const sidebarPreferred = layoutMode !== "notes";
  // Mobile only has room to stack the plan above the notes.
  const dock = isMobile ? "top" : raidplanDock;
  const sideDocked = !!raidplanShareId && dock === "side";
  // A side-docked plan gets the sidebar's room too (the picker stands in),
  // so notes and plan can share the full width.
  const showSidebar = !isMobile && sidebarPreferred && !sideDocked;
  const showPicker = !showSidebar && sections.length > 0;
  const addSection = isUserAdmin ? () => setIsAddingSection(true) : undefined;
  const noteLink = (noteId: number) =>
    `${window.location.origin}${prepPath({ bossId, sectionId: route.sectionId, noteId })}`;

  // Live value while the divider is being dragged; persisted on release.
  const rowRef = useRef<HTMLDivElement>(null);
  const [dragSplit, setDragSplit] = useState<number | null>(null);
  const split = clampSplit(dragSplit ?? raidplanSplit);
  const toggleDock = isMobile
    ? undefined
    : () => setRaidplanDock(raidplanDock === "side" ? "top" : "side");

  const sectionTags = selectedSection ? formatSectionTags(selectedSection.tags) : [];

  return (
    <>
      <PrepHeader
        bossName={boss?.name ?? ""}
        raidName={raidName}
        iconUrl={boss?.icon_img_url}
        splashUrl={boss?.splash_img_url}
        onOpenAssignments={() => setShowAssignments(true)}
      />

      <div
        ref={rowRef}
        className={`flex-1 min-h-0 flex mt-3 lg:mt-4 ${sideDocked ? "gap-1" : "gap-4"}`}
      >
        {showSidebar && sections.length > 0 && (
          <SectionsSidebar
            sections={sections}
            selectedId={route.sectionId}
            onSelect={goToSection}
            onAdd={addSection}
            onCollapse={() => setLayoutMode("notes")}
          />
        )}

        <main
          ref={mainRef}
          className="flex-1 min-w-0 lg:overflow-y-auto scrollbar-warm lg:pr-2"
        >
          {/* Desktop: pinned to the top of the notes column (the section
              picker when there's no sidebar, and an open raid plan), with
              notes scrolling under it. Mobile: just the top of the page;
              pinning there leaves too little room to read. */}
          {(showPicker || (raidplanShareId && dock === "top")) && (
            <div className="lg:sticky lg:top-0 lg:z-10 pb-3 flex flex-col gap-2 bg-neutral-50 dark:bg-neutral-950">
              {showPicker && (
                <SectionPicker
                  sections={sections}
                  selectedId={route.sectionId}
                  onSelect={goToSection}
                  onAdd={addSection}
                  onExpand={
                    sidebarPreferred ? undefined : () => setLayoutMode("split")
                  }
                />
              )}
              {raidplanShareId && dock === "top" && (
                <RaidplanPanel
                  dock="top"
                  onToggleDock={toggleDock}
                  shareId={raidplanShareId}
                  planData={planData}
                  isLoading={isPlanLoading}
                  initialTabId={route.tabId}
                  onClose={closeRaidplan}
                  inline={isMobile}
                />
              )}
            </div>
          )}

          <div
            ref={sectionTopRef}
            className={`mx-auto w-full ${readingWidth[markdownSize]} flex flex-col gap-4 scroll-mt-16 lg:scroll-mt-0`}
          >
            {actionError && (
              <div className="relative">
                <Alert type="danger" title="Something went wrong">
                  {actionError}
                </Alert>
                <button
                  type="button"
                  onClick={() => setActionError(null)}
                  aria-label="Dismiss error"
                  className="absolute top-2 right-2 p-1 rounded-md text-slate-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {sections.length === 0 ? (
              !isSectionsLoading && (
                <EmptyState
                  icon={<Library className="w-10 h-10 text-cyan-500" />}
                  title="No sections yet"
                  body={
                    isUserAdmin
                      ? "Sections hold your strategy for this boss — phases, assignments, prog notes. Create the first one to get started."
                      : "Your team hasn't written any strategy for this boss yet. Ask a team admin to add some."
                  }
                  action={
                    addSection && (
                      <Button variant="primary" size="sm" onClick={addSection}>
                        Add section <PlusIcon className="w-4 h-4" />
                      </Button>
                    )
                  }
                />
              )
            ) : !selectedSection ? null : (
              <>
                <div className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
                    <div className="flex-1 min-w-48">
                      <h2 className="font-montserrat text-2xl lg:text-3xl font-bold text-black dark:text-white break-words">
                        {selectedSection.name || "Untitled section"}
                      </h2>
                      {sectionTags.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mt-2">
                          {sectionTags.map((tag) => (
                            <Badge key={tag} variant="primary" uppercase={false}>
                              {tag}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </div>

                    {isUserAdmin && (
                      <div className="flex items-center gap-1">
                        {confirmingSectionDelete ? (
                          <ConfirmDelete
                            onConfirm={() => {
                              setConfirmingSectionDelete(false);
                              setActionError(null);
                              deleteSection(selectedSection.id, {
                                onError: onActionError(
                                  "Couldn't delete that section — try again.",
                                ),
                              });
                            }}
                            onCancel={() => setConfirmingSectionDelete(false)}
                          />
                        ) : (
                          <>
                            <IconAction
                              label="Markdown guide"
                              onClick={() => setShowMarkdownGuide(true)}
                            >
                              <HelpCircle className="w-4 h-4" />
                            </IconAction>
                            <IconAction
                              label="Edit section"
                              onClick={() => setEditingSection(selectedSection)}
                            >
                              <Pencil className="w-4 h-4" />
                            </IconAction>
                            <IconAction
                              label="Delete section"
                              tone="danger"
                              onClick={() => setConfirmingSectionDelete(true)}
                            >
                              <Trash2 className="w-4 h-4" />
                            </IconAction>
                            <Button
                              variant="primary"
                              size="sm"
                              onClick={() => setIsAddingNote(true)}
                              className="ml-1"
                            >
                              Add note <PlusIcon className="w-4 h-4" />
                            </Button>
                          </>
                        )}
                      </div>
                    )}
                  </div>

                  {selectedSection.description?.trim() && (
                    <div className="text-slate-600 dark:text-slate-400">
                      <MarkdownRenderer size="small" theme={markdownTheme}>
                        {selectedSection.description}
                      </MarkdownRenderer>
                    </div>
                  )}
                </div>

                {selectedSection.notes?.length > 0 ? (
                  selectedSection.notes.map((note) => (
                    <NoteCard
                      key={note.id}
                      note={note}
                      theme={markdownTheme}
                      palette={notePalette}
                      size={markdownSize}
                      isHighlighted={highlightedNoteId === note.id}
                      isAdmin={isUserAdmin}
                      showDiff={!hiddenDiffIds.has(note.id)}
                      onToggleDiff={() => toggleDiff(note.id)}
                      linkUrl={noteLink(note.id)}
                      onEdit={() =>
                        setEditingNote({ id: note.id, content: note.content })
                      }
                      onDelete={() => {
                        setActionError(null);
                        deleteNote(note.id, {
                          onError: onActionError(
                            "Couldn't delete that note — try again.",
                          ),
                        });
                      }}
                    />
                  ))
                ) : (
                  <EmptyState
                    icon={<FileText className="w-10 h-10 text-slate-400" />}
                    title="No notes in this section"
                    body={
                      isUserAdmin
                        ? "Add a note to start writing up strategy for this section."
                        : "Nothing has been written here yet."
                    }
                    action={
                      isUserAdmin && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setIsAddingNote(true)}
                        >
                          Add note <PlusIcon className="w-4 h-4" />
                        </Button>
                      )
                    }
                  />
                )}
              </>
            )}
          </div>
        </main>

        {sideDocked && raidplanShareId && (
          <>
            <SplitHandle
              containerRef={rowRef}
              value={split}
              onChange={setDragSplit}
              onCommit={(value) => {
                setRaidplanSplit(value);
                setDragSplit(null);
              }}
            />
            <div
              className="shrink-0 min-w-0 min-h-0"
              style={{ width: `${split * 100}%` }}
            >
              <RaidplanPanel
                dock="side"
                onToggleDock={toggleDock}
                shareId={raidplanShareId}
                planData={planData}
                isLoading={isPlanLoading}
                initialTabId={route.tabId}
                onClose={closeRaidplan}
              />
            </div>
          </>
        )}
      </div>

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
        urlBossId={bossId}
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
        bossId={bossId}
        isAdmin={isUserAdmin}
      />
    </>
  );
};

const EmptyState: FC<{
  icon: React.ReactNode;
  title: string;
  body: string;
  action?: React.ReactNode;
}> = ({ icon, title, body, action }) => (
  <div className="flex flex-col items-center justify-center text-center gap-3 py-14 px-6 border-2 border-dashed border-slate-300 dark:border-slate-800 rounded-xl">
    {icon}
    <h3 className="font-montserrat text-lg font-bold text-black dark:text-white">
      {title}
    </h3>
    <p className="font-montserrat text-sm text-slate-600 dark:text-slate-400 max-w-md">
      {body}
    </p>
    {action}
  </div>
);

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
