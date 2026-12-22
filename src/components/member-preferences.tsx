import { useEffect, useMemo, useRef, useState } from "react";
import { usePreventRemove } from "expo-router";
import { Modal, Platform, ScrollView, View } from "react-native";
import { Banner, Notice, Toast } from "./banner";
import { LabelFilter } from "./catalog/label-filter";
import { MenuButton, OverflowMenu } from "./menu";
import { leaderReviewPanel } from "./preferences/leader-review";
import { Segmented, StatusChip, Toolbar, type ChipTone } from "./toolbar";
import { Action, Actions, Label, Note } from "./ui";
import { PanelSection, WorkspacePage, type PagePanel } from "./workspace-page";
import { RankingList } from "./ranking-list";
import { RankingRows } from "./ranking-rows";
import { RankingTray } from "./ranking-tray";
import type { RankedItem } from "./ranking-types";
import { TitleDetails } from "./title-details";
import { TitleGallery, type GalleryTab } from "./title-gallery";
import { galleryColumns } from "./gallery-columns";
import { ballotKey, emptyBallot, moveInRanking, setMark, undoDismissal } from "../domain/ballot-draft";
import { titleLabelSummary } from "../domain/kit-label-search";
import type { Ballot, Club, Cycle, Data, Mark, Person } from "../domain/model";
import { loadLeaderReview, saveBallot } from "../state/api";
import { useBallotSync } from "../state/ballot-sync";
import { reconcileBallot, saveStagedBallots, stageBallot, type StagedBallot } from "../state/staged-ballots";
import { useShared } from "../state/shared";
import { useNavigationGuard } from "./navigation-guard";
import { useHasRail } from "../theme/layout";
import { makeStyles } from "../theme/make-styles";
import { Text } from "./text";
import { dialogPanel } from "../theme/dialog";

export type MemberController = ReturnType<typeof useMemberPreferences>;

export function useMemberPreferences({ data, shared, person, cycle, club, isMember, isLeader, editable }: {
  data: Data; shared: ReturnType<typeof useShared>; person: Person | undefined;
  cycle: Cycle | undefined; club: Club | undefined; isMember: boolean; isLeader: boolean; editable: boolean;
}) {
  const [review, setReview] = useState<{ key: string; ranking: string[] } | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Ballot>>({});
  const draftRef = useRef<Record<string, Ballot>>({});
  const [mode, setMode] = useState<'auto' | 'draft'>('auto');
  const [staged, setStaged] = useState<Record<string, StagedBallot>>({});
  const stagedRef = useRef<Record<string, StagedBallot>>({});
  const [draftSaving, setDraftSaving] = useState(false);
  const draftSavingRef = useRef(false);
  const [draftMessage, setDraftMessage] = useState('');
  const [draftAction, setDraftAction] = useState<'autosave' | 'discard' | null>(null);
  const [syncRefreshing, setSyncRefreshing] = useState(false);
  const [syncRefreshError, setSyncRefreshError] = useState<string | null>(null);
  const refreshCount = useRef(0);
  const refreshSequence = useRef(0);
  const [leaderOpen, setLeaderOpen] = useState(false);
  const [leaderFinalizing, setLeaderFinalizing] = useState(false);
  const leaderFinalizingRef = useRef(false);
  const [leaderResult, setLeaderResult] = useState<{ key: string; ballots: Ballot[]; error: null } | { key: string; ballots: null; error: string } | null>(null);
  const [leaderRetry, setLeaderRetry] = useState(0);
  const [pendingNavigation, setPendingNavigation] = useState<(() => void) | null>(null);
  const [allowLeaving, setAllowLeaving] = useState(false);
  const [navigationMessage, setNavigationMessage] = useState("");
  const navigationGuard = useNavigationGuard();
  const [dismissalUndo, setDismissalUndo] = useState<{ key: string; titleId: string; dismissedAs: 'wont' | 'read'; previous: Mark | null; index: number } | null>(null);
  const [lastRemovedId, setLastRemovedId] = useState<string | null>(null);
  const [detailTitleId, setDetailTitleId] = useState<string | null>(null);
  const sync = useBallotSync(
    saveBallot,
    () => {
      const saved = draftRef.current;
      shared.invalidateOtherScopes();
      const request = ++refreshSequence.current;
      refreshCount.current += 1;
      setSyncRefreshing(true);
      void shared.refresh().then(() => {
        if (request === refreshSequence.current) setSyncRefreshError(null);
        const remaining = { ...draftRef.current };
        for (const [key, value] of Object.entries(saved)) {
          if (remaining[key] === value) delete remaining[key];
        }
        draftRef.current = remaining;
        setDrafts(remaining);
      }).catch((error: unknown) => {
        if (request === refreshSequence.current) setSyncRefreshError(error instanceof Error ? error.message : "Unable to refresh saved choices.");
      }).finally(() => {
        refreshCount.current -= 1;
        if (refreshCount.current === 0) { setSyncRefreshing(false); shared.setBackgroundSaving(false); }
      });
    },
    () => { shared.invalidateOtherScopes(); shared.setBackgroundSaving(false); },
  );

  const serverBallot =
    cycle && club && person
      ? data.ballots.find(
          (b) =>
            b.cycleId === cycle.id &&
            b.clubId === club.id &&
            b.personId === person.id,
        )
      : undefined;
  const currentKey =
    cycle && club && person
      ? ballotKey({ cycleId: cycle.id, clubId: club.id, personId: person.id })
      : "";
  const ballot = staged[currentKey]?.ballot ?? drafts[currentKey] ?? serverBallot;
  const reviewKey = `${cycle?.id ?? ""}:${club?.id ?? ""}:${person?.id ?? ""}`;
  const reviewRanking = review?.key === reviewKey ? review.ranking : null;
  const leaderKey = `${reviewKey}:${cycle?.revision ?? ""}:${leaderRetry}`;
  const leaderReady = leaderResult?.key === leaderKey && leaderResult.ballots !== null;
  const leaderError = leaderResult?.key === leaderKey ? leaderResult.error : null;
  const reviewData = leaderReady ? { ...data, ballots: leaderResult.ballots } : data;
  const personId = person?.id;
  const clubId = club?.id;
  const cycleId = cycle?.id;
  useEffect(() => {
    if (!leaderOpen || !isLeader || !personId || !clubId || !cycleId) return;
    const controller = new AbortController();
    void loadLeaderReview(personId, clubId, cycleId, controller.signal).then((ballots) => {
      if (!controller.signal.aborted) setLeaderResult({ key: leaderKey, ballots, error: null });
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setLeaderResult({ key: leaderKey, ballots: null, error: error instanceof Error ? error.message : "Unable to load club rankings." });
    });
    return () => controller.abort();
  }, [leaderOpen, isLeader, personId, clubId, cycleId, leaderKey]);
  // Choices for a plan whose voting has closed can't be saved any more. They are set aside here, so
  // they don't stop the member leaving or saving choices for the plan that is open now.
  const isOpen = (value: Ballot) => value.cycleId === cycleId;
  const openStaged = (entries: Record<string, StagedBallot>) => Object.keys(entries).filter((key) => isOpen(entries[key].ballot));
  const syncErrored = sync.status.state === "error";
  const lostDrafts = syncErrored ? Object.keys(drafts).filter((key) => !isOpen(drafts[key])) : [];
  const lostKeys = [...new Set([...Object.keys(staged).filter((key) => !isOpen(staged[key].ballot)), ...lostDrafts])];
  const syncError = syncErrored && !(sync.status.key && lostDrafts.includes(sync.status.key));
  const stagedCount = openStaged(staged).length;
  const busy = sync.status.state === "saving" || syncRefreshing || shared.saving || draftSaving;
  const dirty = !!cycle && (syncError || !!syncRefreshError || reviewRanking !== null || stagedCount > 0);
  const disablePrevention = usePreventRemove(!allowLeaving && (busy || dirty), ({ repeat }) => {
    if (busy) { setNavigationMessage("Wait for choices and shared changes to finish saving before leaving."); return; }
    setPendingNavigation(() => repeat);
  });
  useEffect(() => {
    if (!busy && !dirty) return;
    return navigationGuard.register((continueNavigation) => {
      if (busy) { setNavigationMessage("Wait for choices and shared changes to finish saving before leaving."); return; }
      setPendingNavigation(() => () => { disablePrevention(); continueNavigation(); });
    });
  }, [busy, dirty, disablePrevention, navigationGuard]);
  useEffect(() => {
    if (Platform.OS !== 'web' || (!busy && !dirty)) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [busy, dirty]);
  const clubRead = club
    ? data.titles.filter((title) => club.history.includes(title.id))
    : [];
  const detailTitle = data.titles.find((title) => title.id === detailTitleId);
  const labelById = useMemo(() => new Map(data.kitLabels.map((label) => [label.id, label])), [data.kitLabels]);
  const activeUndo = dismissalUndo?.key === currentKey && ballot?.marks[dismissalUndo.titleId] === dismissalUndo.dismissedAs ? dismissalUndo : null;
  const selectedCount = Object.values(ballot?.marks ?? {}).filter(
    (value) => value === "selected",
  ).length;

  // Revisions come from the server's copy when it is newer than the draft's, so retries are not rejected as conflicts.
  function withFreshRevision(value: Ballot): Ballot {
    return {
      ...value,
      revision: Math.max(value.revision, serverBallot?.revision ?? 0),
    };
  }

  function discardLost() {
    if (!lostKeys.length) return;
    const keep = <T,>(entries: Record<string, T>) => Object.fromEntries(Object.entries(entries).filter(([key]) => !lostKeys.includes(key)));
    updateStaged(keep(stagedRef.current));
    draftRef.current = keep(draftRef.current);
    setDrafts(draftRef.current);
    if (lostDrafts.length) sync.drop(lostDrafts);
  }

  function changeBallot(fn: (current: Ballot) => Ballot) {
    if (!club || !cycle || !person || !editable || !isMember || draftSavingRef.current || leaderFinalizingRef.current || stagedRef.current[currentKey]?.issue) return;
    discardLost();
    const latest = stagedRef.current[currentKey]?.ballot ?? draftRef.current[currentKey] ?? ballot;
    const current = latest ?? emptyBallot(cycle.id, club.id, person.id);
    const next = fn(current);
    if (mode === 'draft') {
      const baseline = serverBallot ?? emptyBallot(cycle.id, club.id, person.id);
      const updated = stageBallot(stagedRef.current, next, baseline);
      stagedRef.current = updated;
      setStaged(updated);
      setDraftMessage('');
      setReview(null);
      return;
    }
    draftRef.current = { ...draftRef.current, [currentKey]: next };
    setDrafts(draftRef.current);
    setReview(null);

    shared.setBackgroundSaving(true);
    sync.enqueue(withFreshRevision(next));
  }

  function updateStaged(next: Record<string, StagedBallot>) {
    stagedRef.current = next;
    setStaged(next);
  }

  function draftName(value: Ballot) {
    const clubName = data.clubs.find((item) => item.id === value.clubId)?.name ?? value.clubId;
    return clubName;
  }

  async function saveStaged(keys: string[], switchToAuto: boolean) {
    if (draftSavingRef.current) return;
    draftSavingRef.current = true;
    setDraftSaving(true);
    shared.setBackgroundSaving(true);
    setDraftMessage('');
    try {
      const { savedCount, problem } = await saveStagedBallots(
        keys, () => stagedRef.current, updateStaged, saveBallot, shared.refresh,
      );
      if (problem) {
        shared.invalidateOtherScopes();
        setDraftMessage(`${draftName(problem.ballot)}: ${problem.issue} ${savedCount} drafts saved.`);
        return;
      }
      if (switchToAuto && openStaged(stagedRef.current).length === 0) setMode('auto');
      setDraftMessage(`${savedCount} ${savedCount === 1 ? 'draft' : 'drafts'} saved.`);
    } finally {
      draftSavingRef.current = false;
      setDraftSaving(false);
      shared.setBackgroundSaving(false);
    }
  }

  async function reconcileDraft() {
    const entry = stagedRef.current[currentKey];
    if (!entry || draftSavingRef.current) return;
    draftSavingRef.current = true;
    setDraftSaving(true);
    shared.setBackgroundSaving(true);
    try {
      const refreshed = await shared.refresh();
      const latest = refreshed.ballots.find((item) => ballotKey(item) === currentKey)
        ?? emptyBallot(entry.ballot.cycleId, entry.ballot.clubId, entry.ballot.personId);
      const result = reconcileBallot(entry, latest);
      if (result === 'saved') {
        const remaining = { ...stagedRef.current };
        delete remaining[currentKey];
        updateStaged(remaining);
        setDraftMessage('The shared ballot matches your draft; no further save is needed.');
      } else if (result === 'retry') {
        updateStaged({ ...stagedRef.current, [currentKey]: { ...entry, issue: undefined } });
        setDraftMessage('The shared ballot has not changed. You can retry saving your draft.');
      } else {
        const issue = 'The shared ballot changed. Your draft is retained; discard it to view the shared choices and make your changes again.';
        updateStaged({ ...stagedRef.current, [currentKey]: { ...entry, issue } });
        setDraftMessage(issue);
      }
    } catch (reason: unknown) {
      setDraftMessage(`Unable to refresh: ${reason instanceof Error ? reason.message : 'Please try again.'}`);
    } finally {
      draftSavingRef.current = false;
      setDraftSaving(false);
      shared.setBackgroundSaving(false);
    }
  }

  async function discardStaged(keys: string[], switchToAuto: boolean) {
    if (draftSavingRef.current) return;
    draftSavingRef.current = true;
    setDraftSaving(true);
    shared.setBackgroundSaving(true);
    try {
      if (keys.some((key) => stagedRef.current[key]?.issue)) {
        await shared.refresh();
      }
      const remaining = { ...stagedRef.current };
      for (const key of keys) delete remaining[key];
      updateStaged(remaining);
      setDismissalUndo(null);
      setLastRemovedId(null);
      setDraftMessage('Draft changes discarded.');
      if (switchToAuto && openStaged(remaining).length === 0) setMode('auto');
    } catch (reason: unknown) {
      setDraftMessage(`Unable to refresh before discarding: ${reason instanceof Error ? reason.message : 'Please try again.'}`);
    } finally {
      draftSavingRef.current = false;
      setDraftSaving(false);
      shared.setBackgroundSaving(false);
    }
  }

  function requestMode(next: 'auto' | 'draft') {
    if (busy || syncError || syncRefreshError) return;
    if (next === 'auto' && stagedCount) setDraftAction('autosave');
    else { setMode(next); setDraftMessage(''); }
  }

  function saveChoices() {
    if (mode === 'draft') { void saveStaged([currentKey], false); return; }
    shared.setBackgroundSaving(true);
    const failedKey = sync.status.key;
    if (sync.status.state === "error" && failedKey && drafts[failedKey]) {
      const failedDraft = drafts[failedKey];
      const latest = data.ballots.find((item) => ballotKey(item) === failedKey);
      sync.enqueue({ ...failedDraft, revision: Math.max(failedDraft.revision, latest?.revision ?? 0) });
    }
    sync.flush().catch(() => undefined);
  }

  function refreshChoices() {
    const request = ++refreshSequence.current;
    const saved = sync.status.state === "saved" ? draftRef.current : null;
    void shared.refresh().then(() => {
      if (request === refreshSequence.current) setSyncRefreshError(null);
      if (saved) {
        const remaining = { ...draftRef.current };
        for (const [key, value] of Object.entries(saved)) {
          if (remaining[key] === value) delete remaining[key];
        }
        draftRef.current = remaining;
        setDrafts(remaining);
      }
    }).catch((error: unknown) => { if (request === refreshSequence.current) setSyncRefreshError(error instanceof Error ? error.message : "Unable to refresh choices."); });
  }

  function mark(titleId: string, value: Mark | null) {
    if (!club || !cycle || !person || !editable || !isMember) return;
    changeBallot((current) => {
      if (value === "wont" || value === "read") {
        setDismissalUndo({ key: currentKey, titleId, dismissedAs: value, previous: current.marks[titleId] ?? null, index: current.ranking.indexOf(titleId) });
        setLastRemovedId(null);
      } else {
        setDismissalUndo((undo) => undo?.key === currentKey && undo.titleId === titleId ? null : undo);
      }
      return setMark(current, titleId, value);
    });
  }

  function undoLastDismissal() {
    if (!activeUndo || !editable || !isMember) return;
    const latest = stagedRef.current[currentKey]?.ballot ?? draftRef.current[currentKey] ?? ballot;
    if (!latest || latest.marks[activeUndo.titleId] !== activeUndo.dismissedAs) {
      setDismissalUndo(null);
      return;
    }
    changeBallot((current) => undoDismissal(current, activeUndo.titleId, activeUndo.dismissedAs, activeUndo.previous, activeUndo.index));
    setDismissalUndo(null);
  }

  function removeSelection(titleId: string) {
    mark(titleId, null);
    setLastRemovedId(titleId);
  }

  function resetContext() {
    setReview(null);
    setDismissalUndo(null);
    setLastRemovedId(null);
  }
  return {
    data, shared, cycle, club, isMember, isLeader, editable, ballot, currentKey, reviewKey, reviewRanking, setReview,
    sync, syncRefreshing, syncRefreshError, leaderOpen, setLeaderOpen, leaderReady, leaderError, setLeaderRetry, reviewData,
    pendingNavigation, setPendingNavigation, setAllowLeaving, navigationMessage, setNavigationMessage, activeUndo, undoLastDismissal,
    lastRemovedId, setLastRemovedId, detailTitle, setDetailTitleId, labelById,
    clubRead, selectedCount, changeBallot, saveChoices, refreshChoices, mark, removeSelection, resetContext,
    mode, stagedCount, currentDraft: staged[currentKey], draftSaving, draftMessage, setDraftMessage, draftAction, setDraftAction,
    requestMode, saveStaged, reconcileDraft, discardStaged, stagedKeys: () => openStaged(stagedRef.current), syncError, lostCount: lostKeys.length, discardLost,
    leaderFinalizing, setLeaderFinalizing, leaderFinalizingRef,
  };
}

// Says that unsaved choices were lost because voting closed on their plan.
export function LostChoices({ controller }: { controller: MemberController }) {
  if (!controller.lostCount) return null;
  return <Notice onDismiss={controller.discardLost}>Voting closed on a plan before all of your choices were saved. The unsaved choices can&apos;t be used. Choices that were already saved still count.</Notice>;
}

// A member ranks the titles they want, beside the titles still to choose from. On a phone the two take turns.
export function MemberPreferences({ controller, wide, clubs, status, onClub }: {
  controller: MemberController; wide: boolean; clubs: Club[];
  // `deadline` is set only while voting is open.
  status: { label: string; detail: string; editable: boolean; deadline: string | null };
  onClub: (clubId: string) => void;
}) {
  const styles = useStyles();
  const hasRail = useHasRail();
  const [tab, setTab] = useState<GalleryTab | "ranking">("browse");
  const [panel, setPanel] = useState<"filter" | "help" | null>(null);
  const [labelIds, setLabelIds] = useState<string[]>([]);
  const [rankingWidth, setRankingWidth] = useState(0);
  const [paletteWidth, setPaletteWidth] = useState(0);
  const {
    data, shared, cycle, club, isMember, isLeader, editable, ballot, currentKey,
    sync, syncError, syncRefreshing, syncRefreshError, leaderOpen, setLeaderOpen,
    pendingNavigation, setPendingNavigation, setAllowLeaving, navigationMessage, setNavigationMessage, activeUndo, undoLastDismissal,
    lastRemovedId, setLastRemovedId, detailTitle, setDetailTitleId, labelById,
    clubRead, selectedCount, changeBallot, saveChoices, refreshChoices, mark, removeSelection,
    mode, stagedCount, currentDraft, draftSaving, draftMessage, setDraftMessage, draftAction, setDraftAction,
    requestMode, saveStaged, reconcileDraft, discardStaged, leaderFinalizing,
  } = controller;
  if (!club || !cycle) return null;

  const editingDisabled = !editable || !isMember || draftSaving || leaderFinalizing || !!currentDraft?.issue;
  const syncFailed = mode === "auto" && (syncError || !!syncRefreshError);
  const modeLocked = shared.saving || sync.status.state === "saving" || syncRefreshing || syncError || !!syncRefreshError;
  const activeLabels = labelIds.filter((id) => labelById.has(id));
  const titleName = (id: string) => data.titles.find((title) => title.id === id)?.name ?? "title";
  const [saveText, saveTone]: [string, ChipTone] = mode === "draft"
    ? draftSaving ? ["Saving draft…", "warning"] : currentDraft?.issue ? ["Draft needs attention", "danger"] : stagedCount ? ["Not saved yet", "warning"] : ["Draft mode", "neutral"]
    : syncFailed ? ["Not saved", "danger"] : sync.status.state === "saving" ? ["Saving…", "warning"] : sync.status.state === "saved" ? ["Saved", "success"] : ["Saves automatically", "neutral"];

  const show = (next: "filter" | "help" | null) => { setLeaderOpen(false); setPanel(next); };
  const onClose = () => show(null);
  const filterOpen = panel === "filter" && !leaderOpen;
  const pagePanel: PagePanel | null = leaderOpen && isLeader ? leaderReviewPanel(controller, onClose)
    : panel === "filter" ? { key: "filter", title: "Filter titles", onClose, content: <LabelFilter labels={data.kitLabels} selectedIds={activeLabels} onChange={setLabelIds}
      titles={data.titles.filter((title) => !club.history.includes(title.id) && !ballot?.marks[title.id])} /> }
      : panel === "help" ? { key: "help", title: "How this works", onClose, content: <>
        <PanelSection title="Voting"><Note>{`${status.label}. ${status.detail}`}</Note></PanelSection>
        <PanelSection title="Choosing titles">
          <Note>{Platform.OS === "web" ? "Hover a cover, or use the buttons with it, to add a title or set it aside." : "Tap + to add a title, or tap a cover for more actions."}</Note>
          {!wide && <Note>Each title you add joins Your ranking at the bottom of the screen. Open it to put them in order.</Note>}
          <Note>{wide ? "Drag a cover, or use its ← → buttons, to change your order. Your first choice is top left."
            : Platform.OS === "web" ? "In your ranking, use Top, ↑ and ↓ to change your order, or drag a row by its handle. Your first choice is at the top."
              : "In your ranking, use Top, ↑ and ↓ to change your order. Your first choice is at the top."}</Note>
          <Note>Titles you won&apos;t read or have already read move to their own tabs, where you can restore them.</Note>
        </PanelSection>
        <PanelSection title="Saving">
          <Note>Choices save automatically. To try out an order first, choose Save when I&apos;m ready from the ⋯ menu. Nothing is shared until you save.</Note>
        </PanelSection>
      </> } : null;

  const undo = activeUndo
    ? <Toast><Note>{`Moved “${titleName(activeUndo.titleId)}” to ${activeUndo.dismissedAs === "read" ? "Already read" : "Won’t read"}.`}</Note>
      <Action title="Undo" accessibilityLabel="Undo dismissal" disabled={editingDisabled} onPress={undoLastDismissal} /></Toast>
    : lastRemovedId && ballot?.marks[lastRemovedId] === undefined
      ? <Toast><Note>{`Removed “${titleName(lastRemovedId)}”.`}</Note>
        <Action title="Undo" accessibilityLabel="Undo removal" disabled={editingDisabled} onPress={() => { setLastRemovedId(null); mark(lastRemovedId, "selected"); }} /></Toast>
      : null;
  const draftBar = mode === "draft" && stagedCount > 0 ? <View style={styles.draftBar}>
    <View style={styles.draftText}><Note>{!currentDraft ? `${stagedCount} unsaved ${stagedCount === 1 ? "draft" : "drafts"} for other clubs.`
      : stagedCount > 1 ? `Unsaved changes here and for ${stagedCount - 1} other ${stagedCount === 2 ? "club" : "clubs"}.` : "Unsaved changes."}</Note></View>
    {currentDraft && <>
      <Action tone="primary" title="Save current draft" disabled={draftSaving || !!currentDraft.issue || !editable || !isMember} onPress={saveChoices} />
      <Action title="Discard current draft" disabled={draftSaving} onPress={() => setDraftAction("discard")} />
    </>}
  </View> : null;

  const banner = <>
    <LostChoices controller={controller} />
    {syncFailed && <Banner tone="danger" actions={<>
      {syncError && <Action title="Retry saving" disabled={syncRefreshing} onPress={saveChoices} />}
      <Action title="Refresh" disabled={syncRefreshing} onPress={refreshChoices} />
    </>}>{syncRefreshError ? `Unable to refresh choices: ${syncRefreshError}` : sync.status.message ?? "Unable to save choices."}</Banner>}
    {currentDraft?.issue && <Banner actions={<Action title="Refresh to reconcile" disabled={draftSaving} onPress={() => { void reconcileDraft(); }} />}>{currentDraft.issue}</Banner>}
    {!editable && <Banner>{status.detail}</Banner>}
    {!isMember && <Banner>Only a user assigned to this club can submit preferences for it.</Banner>}
    {draftMessage && draftMessage !== currentDraft?.issue ? <Notice onDismiss={() => setDraftMessage("")}>{draftMessage}</Notice> : null}
    {navigationMessage ? <Notice onDismiss={() => setNavigationMessage("")}>{navigationMessage}</Notice> : null}
  </>;

  const rankedItems: RankedItem[] = (ballot?.ranking ?? []).map((titleId) => {
    const title = data.titles.find((t) => t.id === titleId);
    return {
      id: titleId, label: title?.name ?? "Unavailable title", author: title?.author ?? "",
      coverUrl: title?.coverUrl ?? null, isbn: title?.isbn ?? "",
      kitLabels: title ? titleLabelSummary(title, labelById) : "Title unavailable.",
      clubRead: club.history.includes(titleId),
    };
  });
  const rankingProps = {
    items: rankedItems, disabled: editingDisabled,
    onReorder: (from: number, to: number) => changeBallot((current) => moveInRanking(current, from, to)),
    onRemove: removeSelection, onShowDetails: setDetailTitleId,
  };
  const ranking = <View key="ranking" style={[styles.column, wide ? styles.ranking : tab !== "ranking" && styles.hidden]}>
    {wide && <Text accessibilityRole="header" style={styles.heading}>{`Your ranking (${selectedCount})`}</Text>}
    <ScrollView style={styles.column} contentContainerStyle={styles.rankingContent} keyboardShouldPersistTaps="handled">
      <View onLayout={(event) => setRankingWidth(event.nativeEvent.layout.width)}>
        {(ballot?.ranking.length ?? 0) === 0 ? <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No choices yet</Text>
          <Note>{wide ? "Add titles on the left to start your ranking." : "Add titles to start your ranking."}</Note>
        </View> : wide ? <RankingList key={currentKey} columns={rankingWidth ? galleryColumns(rankingWidth) : undefined} {...rankingProps} />
          : <RankingRows key={currentKey} {...rankingProps} />}
      </View>
    </ScrollView>
  </View>;
  const markedRead = clubRead.filter((title) => ballot?.marks[title.id]);
  const palette = <View key="palette" style={[styles.column, !wide && tab === "ranking" && styles.hidden]} onLayout={(event) => setPaletteWidth(event.nativeEvent.layout.width)}>
    {data.titles.length === 0 ? <Note>No shared titles are available. Staff can add titles in the Catalog.</Note> :
      <TitleGallery titles={data.titles.filter((title) => !club.history.includes(title.id))}
        labels={data.kitLabels} marks={ballot?.marks ?? {}} disabled={editingDisabled}
        columns={wide && paletteWidth ? galleryColumns(paletteWidth) : undefined}
        tab={tab === "ranking" ? "browse" : tab} onTab={wide ? setTab : undefined}
        labelIds={activeLabels} filterOpen={filterOpen} onFilter={() => show(filterOpen ? null : "filter")}
        onMark={mark} onShowDetails={setDetailTitleId}
        footer={clubRead.length > 0 && <>
          <Note>{`${clubRead.length} ${clubRead.length === 1 ? "title your club has already read is" : "titles your club has already read are"} not shown.`}</Note>
          {markedRead.map((title) => <Actions key={title.id}>
            <Text>{title.name}: existing mark {ballot?.marks[title.id]}</Text>
            <Action title="Clear existing mark" disabled={editingDisabled} onPress={() => mark(title.id, null)} />
          </Actions>)}
        </>} />}
    {!wide && tab === "browse" && <RankingTray items={rankedItems} onOpen={() => setTab("ranking")} />}
  </View>;

  const votingChip = <StatusChip tone={status.editable ? "info" : "warning"}>{status.deadline ?? status.label}</StatusChip>;
  const markCount = (value: Mark) => data.titles.filter((title) => !club.history.includes(title.id) && ballot?.marks[title.id] === value).length;
  return <WorkspacePage title="Preferences" scroll={false} panel={pagePanel} banner={banner}
    context={<>
      <Text numberOfLines={1} style={styles.clubName}>{cycle.name}</Text>
      {clubs.length > 1 ? <MenuButton title={club.name} label="Club" disabled={draftSaving} items={clubs.map((item) => ({ title: item.name, selected: item.id === club.id, onPress: () => onClub(item.id) }))} />
        : <Text numberOfLines={1} style={styles.clubName}>{club.name}</Text>}
      {(hasRail || saveTone !== "neutral") && <StatusChip tone={saveTone} live>{saveText}</StatusChip>}
      {wide && !pagePanel && votingChip}
    </>}
    actions={<>
      {isLeader && hasRail && <Action title="Leader review" expanded={leaderOpen} onPress={() => { setPanel(null); setLeaderOpen(!leaderOpen); }} />}
      <OverflowMenu label="Preferences actions" items={[
        ...(isLeader && !hasRail ? [{ title: "Leader review", onPress: () => { setPanel(null); setLeaderOpen(true); } }] : []),
        { title: "Save automatically", selected: mode === "auto", disabled: modeLocked, onPress: () => requestMode("auto") },
        { title: "Save when I’m ready", detail: "Keeps changes on this device until you save", selected: mode === "draft", disabled: modeLocked, onPress: () => requestMode("draft") },
        { title: "How this works", icon: "help", onPress: () => show("help") },
      ]} />
    </>}
    toolbar={wide ? undefined : <Toolbar>
      <Segmented label="Preferences view" value={tab} onChange={setTab} options={[{ value: "browse", title: "Add titles" }, { value: "ranking", title: `Ranking (${selectedCount})` },
        { value: "wont", title: `Won’t read (${markCount("wont")})` }, { value: "read", title: `Already read (${markCount("read")})` }]} />
      {votingChip}
    </Toolbar>}
    footer={undo || draftBar ? <View style={styles.footer}>{undo}{draftBar}</View> : undefined}>
    <Modal transparent visible={!!pendingNavigation} onRequestClose={() => setPendingNavigation(null)} accessibilityLabel="Discard unsaved choices">
      <View style={styles.backdrop}><View style={styles.dialog}>
        <Label>Discard unsaved changes?</Label>
        <Note>Unsaved choices or ranking changes will be lost. Changes already saved on the server remain.</Note>
        <Actions><Action tone="danger" title="Discard and leave" onPress={() => { const next = pendingNavigation; setAllowLeaving(true); setPendingNavigation(null); next?.(); }} />
          <Action title="Keep editing" onPress={() => setPendingNavigation(null)} /></Actions>
      </View></View>
    </Modal>
    <Modal transparent visible={!!draftAction} onRequestClose={() => setDraftAction(null)} accessibilityLabel="Resolve draft changes">
      <View style={styles.backdrop}><View style={styles.dialog}>
        <Label>{draftAction === "autosave" ? "Switch to autosave?" : "Discard this draft?"}</Label>
        <Note>{draftAction === "autosave"
          ? `${stagedCount} unsaved ${stagedCount === 1 ? "draft" : "drafts"} across your clubs. Save all or discard all before switching.`
          : "Your local changes for this club will be lost."}</Note>
        <Actions>
          {draftAction === "autosave" && <Action title="Save all" tone="primary" onPress={() => {
            setDraftAction(null); void saveStaged(controller.stagedKeys(), true);
          }} />}
          <Action tone="danger" title={draftAction === "autosave" ? "Discard all" : "Discard draft"} onPress={() => {
            const all = draftAction === "autosave";
            setDraftAction(null); void discardStaged(all ? controller.stagedKeys() : [currentKey], all);
          }} />
          <Action title="Cancel" onPress={() => setDraftAction(null)} />
        </Actions>
      </View></View>
    </Modal>
    {detailTitle && <TitleDetails title={detailTitle} labels={data.kitLabels} onClose={() => setDetailTitleId(null)} />}
    <View style={wide ? styles.columns : styles.column}>{palette}{ranking}</View>
  </WorkspacePage>;
}

const useStyles = makeStyles((colors) => ({
  columns: { flex: 1, minHeight: 0, flexDirection: "row", gap: 20 },
  column: { flex: 1, minWidth: 0, minHeight: 0 },
  ranking: { borderLeftWidth: 1, borderLeftColor: colors.border, paddingLeft: 20 },
  rankingContent: { paddingTop: 4, paddingHorizontal: 4, paddingBottom: 32 },
  hidden: { display: "none" },
  heading: { fontSize: 16, lineHeight: 22, fontWeight: "700", paddingVertical: 7 },
  clubName: { flexShrink: 1, fontWeight: "600" },
  footer: { gap: 8, paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface },
  draftBar: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  draftText: { flexGrow: 1 },
  backdrop: { flex: 1, backgroundColor: colors.backdrop, justifyContent: "center", padding: 20 },
  dialog: { ...dialogPanel(colors), padding: 20, gap: 12, maxWidth: 600, width: "100%", alignSelf: "center" },
  empty: { alignItems: "center", gap: 4, padding: 24, borderWidth: 1, borderStyle: "dashed", borderColor: colors.controlBorder, borderRadius: 10, backgroundColor: colors.sunken },
  emptyTitle: { fontWeight: "700", color: colors.text, fontSize: 16 },
}));
