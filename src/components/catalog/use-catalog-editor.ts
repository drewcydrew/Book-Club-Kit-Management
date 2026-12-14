import { usePreventRemove } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { useNavigationGuard } from "../navigation-guard";
import type { PendingAction } from "../pending-status";
import type { Data, Kit, KitLabel, Title } from "../../domain/model";
import { replaceWithLookup } from "../../domain/title-lookup";
import {
  ApiError,
  deleteRecord,
  lookupIsbn,
  loadDiscussionNotes,
  saveDiscussionNotes,
  saveKitLabel,
  saveRecord,
  searchIsbns,
  type TitleSearchResult,
} from "../../state/api";
import { saveCatalogChange } from "../../state/catalog-save";
import { useShared } from "../../state/shared";

const blankTitle = (): Title => ({
  id: "",
  name: "",
  author: "",
  isbn: "",
  pages: 0,
  genres: "",
  labelIds: [],
  notes: "",
  largePrint: false,
  audio: false,
  coverUrl: null,
  publisher: null,
  synopsis: null,
  datePublished: null,
  binding: null,
  language: null,
});
const blankKit = (branch: string): Kit => ({
  id: "",
  titleId: "",
  barcode: "",
  branch,
  copies: 1,
  extras: "",
  components: [],
  status: "available",
  labelIds: [],
});

export type TitleDraft = {
  kind: "title";
  value: Title;
  pages: string;
  revision: number | null;
};
export type KitDraft = {
  kind: "kit";
  value: Kit;
  copies: string;
  components: string;
  revision: number | null;
};
type Draft = TitleDraft | KitDraft;
type NotesState = {
  titleId: string;
  status: "loading" | "ready" | "error";
  text: string;
  saved: string;
  revision: number;
  saving: boolean;
  error: string;
};

function titleDraft(value: Title, revision: number | null): TitleDraft {
  return {
    kind: "title",
    value,
    pages: value.pages ? String(value.pages) : "",
    revision,
  };
}
function kitDraft(value: Kit, revision: number | null): KitDraft {
  return {
    kind: "kit",
    value,
    copies: String(value.copies),
    components: value.components.join(", "),
    revision,
  };
}

type LookupStatus = "loading" | "found" | "none" | "invalid" | "error";

export function lookupMessage(status: LookupStatus): string {
  switch (status) {
    case "loading":
      return "Looking up book details…";
    case "found":
      return "Filled in from ISBNdb. Check the details before saving.";
    case "none":
      return "No book found for this ISBN. Enter the details manually.";
    case "invalid":
      return "Enter a valid ISBN-10 or ISBN-13 to look up the book.";
    case "error":
      return "Book lookup is unavailable right now. Enter the details manually.";
  }
}

type TitleSearchStatus = "loading" | "done" | "none" | "invalid" | "error";

export function titleSearchMessage(status: TitleSearchStatus, count: number): string {
  switch (status) {
    case "loading":
      return "Searching ISBNdb…";
    case "done":
      return `${count} match${count === 1 ? "" : "es"}. The first is used for details; tap another to switch.`;
    case "none":
      return "No ISBNs found for that title.";
    case "invalid":
      return "Enter a title to search.";
    case "error":
      return "Title search is unavailable right now.";
  }
}

function sameLabels(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id) => b.includes(id));
}

export type CatalogEditor = ReturnType<typeof useCatalogEditor>;

// Adding, editing and deleting titles and kits, and changing a title's genres and vibes. It belongs to the screen, so
// closing a panel or resizing the window never loses what has been typed.
export function useCatalogEditor(data: Data, onSaved: (titleId: string) => void) {
  const shared = useShared();
  const navigationGuard = useNavigationGuard();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [initial, setInitial] = useState("");
  const [pendingIsbn, setPendingIsbn] = useState("");
  const [preview, setPreview] = useState<{
    isbn: string;
    status: LookupStatus;
  } | null>(null);
  const [message, setMessage] = useState("");
  const [isbnTitleQuery, setIsbnTitleQuery] = useState("");
  const [titleSearch, setTitleSearch] = useState<{
    status: TitleSearchStatus;
    results: TitleSearchResult[];
  } | null>(null);
  const [formError, setFormError] = useState("");
  const [recovery, setRecovery] = useState<"conflict" | "uncertain" | null>(
    null,
  );
  const [refreshing, setRefreshing] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const [pendingNavigation, setPendingNavigation] = useState<
    (() => void) | null
  >(null);
  const saving = useRef(false);
  const [deleting, setDeleting] = useState<{
    kind: "titles" | "kits";
    id: string;
    revision: number;
    name: string;
  } | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const [pending, setPending] = useState<{
    kind: "titles" | "kits";
    id: string;
    action: PendingAction;
  } | null>(null);
  const pendingFor = (
    kind: "titles" | "kits",
    id: string,
  ): PendingAction | null =>
    pending?.kind === kind && pending.id === id ? pending.action : null;
  const [notes, setNotes] = useState<NotesState | null>(null);
  const notesDirty =
    draft !== null && notes?.status === "ready" && notes.text !== notes.saved;
  // Genres and vibes being changed in the detail panel, held until they are saved.
  const [labelDraft, setLabelDraft] = useState<{ titleId: string; labelIds: string[] } | null>(null);
  const [labelError, setLabelError] = useState("");
  const labelsDirty = labelDraft !== null && !sameLabels(labelDraft.labelIds, data.titles.find((title) => title.id === labelDraft.titleId)?.labelIds ?? []);
  const formDirty = (draft !== null && JSON.stringify(draft) !== initial) || notesDirty;
  const dirty = formDirty || labelsDirty;
  const busy = shared.saving || refreshing;

  const disablePrevention = usePreventRemove(
    dirty || (draft !== null && busy),
    ({ repeat }) => {
      if (busy) {
        setFormError("Wait for the shared change to finish before leaving.");
        return;
      }
      setPendingNavigation(() => repeat);
      setConfirmDiscard(true);
    },
  );

  useEffect(() => {
    if (!dirty && !(draft && busy)) return;
    return navigationGuard.register((continueNavigation) => {
      if (busy) {
        setFormError("Wait for the shared change to finish before leaving.");
        return;
      }
      setPendingNavigation(() => () => {
        disablePrevention();
        continueNavigation();
      });
      setConfirmDiscard(true);
    });
  }, [busy, dirty, disablePrevention, draft, navigationGuard]);

  useEffect(() => {
    if (!pendingIsbn) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      setPreview({ isbn: pendingIsbn, status: "loading" });
      lookupIsbn(pendingIsbn)
        .then((found) => {
          if (cancelled) return;
          setPreview({ isbn: pendingIsbn, status: "found" });
          // Only update the form while it still holds this ISBN.
          setDraft((current) =>
            current?.kind === "title" &&
            current.value.isbn.trim() === pendingIsbn
              ? { ...current, ...replaceWithLookup(current.value, current.pages, found) }
              : current,
          );
        })
        .catch((error: unknown) => {
          if (cancelled) return;
          const notFound = error instanceof ApiError && error.status === 404;
          const status: LookupStatus = notFound
            ? "none"
            : error instanceof ApiError && error.status === 400
              ? "invalid"
              : "error";
          setPreview({ isbn: pendingIsbn, status });
          if (notFound) {
            setDraft((current) =>
              current?.kind === "title" &&
              current.value.isbn.trim() === pendingIsbn
                ? { ...current, ...replaceWithLookup(current.value, current.pages, null) }
                : current,
            );
          }
        });
    }, 600);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [pendingIsbn]);

  function open(next: Draft) {
    setDraft(next);
    setInitial(JSON.stringify(next));
    setPendingIsbn("");
    setPreview(null);
    setIsbnTitleQuery("");
    setTitleSearch(null);
    setFormError("");
    setRecovery(null);
    setConfirmDiscard(false);
    setPendingNavigation(null);
    setMessage("");
    setNotes(null);
  }
  function changeIsbn(isbn: string) {
    if (!draft || draft.kind !== "title") return;
    const trimmed = isbn.trim();
    const changed = trimmed !== draft.value.isbn.trim();
    // A cover belongs to one ISBN, so editing the ISBN drops the previous cover until a new preview arrives.
    setDraft({
      ...draft,
      value: {
        ...draft.value,
        isbn,
        coverUrl: changed ? null : draft.value.coverUrl,
      },
    });
    if (!changed) return;
    setPendingIsbn(trimmed);
    setPreview(trimmed ? { isbn: trimmed, status: "loading" } : null);
  }

  // Uses a functional update because a title search resolves after the user may have edited other fields.
  function selectTitleIsbn(isbn: string) {
    const trimmed = isbn.trim();
    if (
      !trimmed ||
      (draft?.kind === "title" && draft.value.isbn.trim() === trimmed)
    )
      return;
    setDraft((current) =>
      current?.kind === "title"
        ? {
            ...current,
            value: { ...current.value, isbn: trimmed, coverUrl: null },
          }
        : current,
    );
    setPendingIsbn(trimmed);
    setPreview({ isbn: trimmed, status: "loading" });
  }

  async function searchTitle() {
    const query = isbnTitleQuery.trim();
    if (!query) {
      setTitleSearch({ status: "invalid", results: [] });
      return;
    }
    setTitleSearch({ status: "loading", results: [] });
    try {
      const results = await searchIsbns(query);
      setTitleSearch({ status: "done", results });
      selectTitleIsbn(results[0].isbn);
    } catch (error: unknown) {
      const status: TitleSearchStatus =
        error instanceof ApiError && error.status === 404
          ? "none"
          : error instanceof ApiError && error.status === 400
            ? "invalid"
            : "error";
      setTitleSearch({ status, results: [] });
    }
  }

  function close() {
    if (busy || saving.current) return;
    if (formDirty) {
      setConfirmDiscard(true);
      return;
    }
    setDraft(null);
  }
  function keepEditing() {
    setConfirmDiscard(false);
    setPendingNavigation(null);
  }
  // Runs an action that would drop unsaved genre and vibe changes, asking first if there are any.
  function leaveLabels(run: () => void) {
    if (busy || saving.current) return;
    const next = () => { setLabelDraft(null); setLabelError(""); run(); };
    if (!labelsDirty) { next(); return; }
    setPendingNavigation(() => next);
    setConfirmDiscard(true);
  }
  function changeLabels(titleId: string, labelIds: string[]) {
    setLabelError("");
    setLabelDraft({ titleId, labelIds });
  }
  async function saveLabels() {
    if (!labelDraft || saving.current || shared.saving) return;
    const record = shared.data.titles.find((title) => title.id === labelDraft.titleId);
    if (!record) { setLabelError("This title is no longer available. Refresh the shared catalog."); return; }
    saving.current = true;
    setLabelError("");
    try {
      const result = await saveCatalogChange(shared.mutate, () => saveRecord("titles", { ...record, labelIds: labelDraft.labelIds }));
      if (result.ok) { setLabelDraft(null); setMessage("Genres and vibes saved."); }
      else setLabelError(`${result.message}${result.recovery ? " Refresh the page data, then check this title before trying again." : ""}`);
    } finally {
      saving.current = false;
    }
  }
  // Adds a label to the shared lists, so it can be used straight away.
  async function createLabel(category: KitLabel["category"], name: string): Promise<KitLabel> {
    let created: KitLabel | null = null;
    await shared.mutate(async () => { created = await saveKitLabel({ category, name }); return created; });
    if (!created) throw new Error("Unable to add the label.");
    return created;
  }
  function discard() {
    const navigate = pendingNavigation;
    setDraft(null);
    setLabelDraft(null);
    setLabelError("");
    setConfirmDiscard(false);
    setPendingNavigation(null);
    if (navigate) navigate();
  }

  async function save() {
    if (!draft || saving.current || shared.saving || recovery) return;
    setFormError("");
    try {
      let operation: () => Promise<unknown>;
      let savedTitleId = "";
      if (draft.kind === "title") {
        const pages = draft.pages.trim() ? Number(draft.pages) : 0;
        if (
          !draft.value.name.trim() ||
          !draft.value.author.trim() ||
          !Number.isInteger(pages) ||
          pages < 0
        ) {
          setFormError(
            "Enter a title, author and a nonnegative whole page count.",
          );
          return;
        }
        const value = {
          ...draft.value,
          name: draft.value.name.trim(),
          author: draft.value.author.trim(),
          pages,
          ...(draft.revision === null ? {} : { revision: draft.revision }),
        };
        operation = async () => { const saved = await saveRecord("titles", value); savedTitleId = saved.id; return saved; };
      } else {
        const copies = Number(draft.copies);
        const components = draft.components
          .split(",")
          .map((value) => value.trim())
          .filter(Boolean);
        if (
          !draft.value.titleId ||
          !draft.value.barcode.trim() ||
          !draft.value.branch.trim() ||
          !Number.isInteger(copies) ||
          copies < 1 ||
          components.length > copies
        ) {
          setFormError(
            "Select a title, enter a barcode and branch, and use a positive copy count at least as large as the component list.",
          );
          return;
        }
        const old = data.kits.find((item) => item.id === draft.value.id);
        if (
          old &&
          old.titleId !== draft.value.titleId &&
          data.assignments.some((item) => item.kitId === draft.value.id)
        ) {
          setFormError(
            "Cannot change the title of a kit referenced by a shared schedule.",
          );
          return;
        }
        const { status: _status, labelIds: _labelIds, ...fields } = draft.value;
        const value = {
          ...fields,
          barcode: draft.value.barcode.trim(),
          branch: draft.value.branch.trim(),
          copies,
          components,
          ...(draft.revision === null ? {} : { revision: draft.revision }),
        };
        operation = () => saveRecord("kits", value);
        savedTitleId = value.titleId;
      }
      saving.current = true;
      setPending({
        kind: draft.kind === "title" ? "titles" : "kits",
        id: draft.value.id,
        action: "Saving",
      });
      const result = await saveCatalogChange(shared.mutate, operation);
      if (!result.ok) {
        setFormError(result.message);
        setRecovery(result.recovery);
        return;
      }
      setDraft(null);
      setMessage(draft.kind === "title" ? "Title saved." : "Kit saved.");
      onSaved(savedTitleId);
    } finally {
      saving.current = false;
      setPending(null);
    }
  }

  function startDelete(value: {
    kind: "titles" | "kits";
    id: string;
    revision: number;
    name: string;
  }) {
    setDeleteError("");
    setDeleting(value);
  }

  function closeDelete() {
    if (shared.saving) return;
    setDeleting(null);
    setDeleteError("");
  }

  async function confirmDelete() {
    if (!deleting) return;
    setPending({ kind: deleting.kind, id: deleting.id, action: "Deleting" });
    try {
      await shared.mutate(() =>
        deleteRecord(deleting.kind, deleting.id, deleting.revision),
      );
      setDeleting(null);
      setMessage("Record deleted.");
    } catch (error: unknown) {
      setDeleteError(
        error instanceof Error
          ? error.message
          : "Unable to delete this record.",
      );
    } finally {
      setPending(null);
    }
  }

  async function refreshAndReload() {
    if (!draft || busy) return;
    setRefreshing(true);
    try {
      await shared.refresh();
      // Refresh completes before React updates the shared context; reload is explicit below.
      setFormError(
        "Shared data refreshed. Close this form and reopen the record to review the latest version.",
      );
      setRecovery("uncertain");
    } catch (error: unknown) {
      setFormError(
        error instanceof Error
          ? error.message
          : "Unable to refresh shared data.",
      );
    } finally {
      setRefreshing(false);
    }
  }

  function addTitle() {
    open(titleDraft(blankTitle(), null));
  }
  function addKit(titleId = "") {
    open(
      kitDraft({ ...blankKit(data.library.branches[0] ?? ""), titleId }, null),
    );
  }
  function editTitle(id: string) {
    const record = shared.data.titles.find((title) => title.id === id);
    const item = data.titles.find((title) => title.id === id);
    if (record && item) {
      open(titleDraft(item, record.revision));
      loadNotes(id);
    } else
      setMessage(
        "This title is no longer available. Refresh the shared catalog.",
      );
  }
  function loadNotes(titleId: string) {
    setNotes({
      titleId,
      status: "loading",
      text: "",
      saved: "",
      revision: 0,
      saving: false,
      error: "",
    });
    loadDiscussionNotes(titleId)
      .then((value) =>
        setNotes((current) =>
          current?.titleId === titleId
            ? {
                ...current,
                status: "ready",
                text: value.notes,
                saved: value.notes,
                revision: value.revision,
              }
            : current,
        ),
      )
      .catch((error: unknown) =>
        setNotes((current) =>
          current?.titleId === titleId
            ? {
                ...current,
                status: "error",
                error:
                  error instanceof Error
                    ? error.message
                    : "Unable to load discussion notes.",
              }
            : current,
        ),
      );
  }
  async function saveNotes() {
    if (
      !notes ||
      notes.status !== "ready" ||
      notes.saving ||
      notes.text === notes.saved ||
      notes.text.length > 4000
    )
      return;
    const { titleId, text, revision } = notes;
    setNotes({ ...notes, saving: true, error: "" });
    try {
      await shared.mutate(async () => {
        const value = await saveDiscussionNotes(titleId, text, revision);
        setNotes((current) =>
          current?.titleId === titleId
            ? {
                ...current,
                saving: false,
                saved: value.notes,
                revision: value.revision,
              }
            : current,
        );
      });
    } catch (error: unknown) {
      setNotes((current) =>
        current?.titleId === titleId
          ? {
              ...current,
              saving: false,
              error:
                error instanceof Error
                  ? error.message
                  : "Unable to save discussion notes.",
            }
          : current,
      );
    }
  }
  function deleteTitle(id: string) {
    const record = shared.data.titles.find((title) => title.id === id);
    if (record)
      startDelete({
        kind: "titles",
        id: record.id,
        revision: record.revision,
        name: record.name,
      });
  }
  function editKit(id: string) {
    const record = shared.data.kits.find((kit) => kit.id === id);
    const item = data.kits.find((kit) => kit.id === id);
    if (record && item) open(kitDraft(item, record.revision));
    else
      setMessage(
        "This kit is no longer available. Refresh the shared catalog.",
      );
  }
  function deleteKit(id: string) {
    const record = shared.data.kits.find((kit) => kit.id === id);
    if (record)
      startDelete({
        kind: "kits",
        id: record.id,
        revision: record.revision,
        name: record.barcode,
      });
  }

  return {
    draft, setDraft, preview, isbnTitleQuery, setIsbnTitleQuery, titleSearch, formError, recovery, confirmDiscard, deleting, deleteError,
    pending, pendingFor, notes, setNotes, busy, saving: shared.saving, message, setMessage, labelDraft, labelsDirty, labelError,
    changeIsbn, selectTitleIsbn, searchTitle, close, discard, keepEditing, save, saveNotes, closeDelete, confirmDelete, refreshAndReload,
    addTitle, addKit, editTitle, deleteTitle, editKit, deleteKit, leaveLabels, changeLabels, saveLabels, createLabel,
  };
}
