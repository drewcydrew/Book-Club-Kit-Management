import { View } from 'react-native';
import { rankings } from '../../domain/logic';
import { finalizeRanking } from '../../state/api';
import { makeStyles } from '../../theme/make-styles';
import type { MemberController } from '../member-preferences';
import { Message } from '../message';
import { Text } from '../text';
import { StatusChip } from '../toolbar';
import { Action, IconButton, Note } from '../ui';
import type { PagePanel } from '../workspace-page';

function moved(list: string[], index: number, direction: -1 | 1): string[] {
  const target = index + direction;
  if (target < 0 || target >= list.length) return list;
  const next = [...list];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

// Where a club's leader settles the order the club will be scheduled from.
export function leaderReviewPanel(controller: MemberController, onClose: () => void): PagePanel | null {
  const { data, shared, cycle, club, editable, reviewKey, reviewRanking, setReview, sync, syncRefreshing, syncRefreshError, leaderReady, leaderError, reviewData, currentDraft, draftSaving,
    setLeaderFinalizing, leaderFinalizingRef } = controller;
  if (!cycle || !club) return null;
  const order = reviewRanking ?? cycle.finalized[club.id] ?? rankings(reviewData, cycle, club.id);
  const unsynced = syncRefreshing || !!syncRefreshError || sync.status.state === 'saving' || sync.status.state === 'error';
  function finalize() {
    if (leaderFinalizingRef.current || !cycle || !club) return;
    leaderFinalizingRef.current = true;
    setLeaderFinalizing(true);
    void shared.mutate(() => finalizeRanking(cycle.id, club.id, order, cycle.revision, data.selectedPersonId))
      .then(() => setReview(null))
      .catch(() => undefined)
      .finally(() => { leaderFinalizingRef.current = false; setLeaderFinalizing(false); });
  }
  return {
    key: `leader:${reviewKey}`, title: `Leader review · ${club.name}`, onClose,
    content: <LeaderReview controller={controller} order={order} onMove={(index, direction) => setReview({ key: reviewKey, ranking: moved(order, index, direction) })} />,
    footer: leaderReady && !leaderError ? <>
      <Action tone="primary" title="Finalize club ranking" disabled={!editable || shared.saving || unsynced || !!shared.error || !!currentDraft || draftSaving} onPress={finalize} />
      {!editable ? <Note>Leader review is available only while preferences are open.</Note>
        : unsynced ? <Note>Save all choices and refresh successfully before finalizing.</Note>
          : currentDraft ? <Note>Save or discard this club and cycle&apos;s draft before finalizing.</Note> : null}
    </> : undefined,
  };
}

function LeaderReview({ controller, order, onMove }: { controller: MemberController; order: string[]; onMove: (index: number, direction: -1 | 1) => void }) {
  const styles = useStyles();
  const { data, shared, cycle, club, editable, reviewRanking, setReview, leaderReady, leaderError, setLeaderRetry } = controller;
  if (!cycle || !club) return null;
  if (leaderError) return <><Message>{leaderError}</Message><Action title="Retry club rankings" onPress={() => setLeaderRetry((value) => value + 1)} /></>;
  if (!leaderReady) return <Note>Loading club rankings...</Note>;
  const finalized = Object.prototype.hasOwnProperty.call(cycle.finalized, club.id);
  const names = new Map(data.titles.map((title) => [title.id, title.name]));
  return <>
    <View style={styles.status}>
      <StatusChip tone={reviewRanking ? 'warning' : finalized ? 'success' : 'neutral'}>{reviewRanking ? 'Order changed, not finalized' : finalized ? 'Finalized' : 'Not finalized'}</StatusChip>
      {reviewRanking && <Action title="Undo changes" disabled={shared.saving} onPress={() => setReview(null)} />}
    </View>
    <Note>Members&apos; rankings, combined with points for each position. Move titles if the club agreed another order, then finalize. Any later ballot change undoes it.</Note>
    {order.length === 0 && <Note>No member has ranked a title yet.</Note>}
    <View>{order.map((titleId, index) => {
      const name = names.get(titleId) ?? 'Unavailable title';
      return <View key={titleId} style={styles.row}>
        <Text style={styles.rank}>{index + 1}</Text>
        <Text numberOfLines={2} style={styles.name}>{name}</Text>
        <IconButton icon="chevronUp" size={17} label={`Move ${name} up`} disabled={!editable || shared.saving || index === 0} onPress={() => onMove(index, -1)} />
        <IconButton icon="chevronDown" size={17} label={`Move ${name} down`} disabled={!editable || shared.saving || index === order.length - 1} onPress={() => onMove(index, 1)} />
      </View>;
    })}</View>
  </>;
}

const useStyles = makeStyles((colors) => ({
  status: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, borderBottomWidth: 1, borderBottomColor: colors.border },
  rank: { width: 26, fontSize: 14, fontWeight: '700', color: colors.primaryText },
  name: { flex: 1, fontSize: 14, lineHeight: 19 },
}));
