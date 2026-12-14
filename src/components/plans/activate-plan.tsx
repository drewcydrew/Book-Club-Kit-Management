import { useEffect, useState } from 'react';
import { Modal, View } from 'react-native';
import { formatDay, formatMonth } from '../../domain/assignment-issue';
import type { Cycle, Data } from '../../domain/model';
import { scheduleWarning } from '../../domain/schedule-warning';
import { activatePlan, previewActivation, type ActivationPreview } from '../../state/api';
import { useShared } from '../../state/shared';
import { DialogFrame } from '../dialog';
import { Message } from '../message';
import { Text } from '../text';
import { Action, Actions, Label, Note } from '../ui';

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
// A meeting without a date yet is known only by its month.
const when = (value: string) => value.length === 7 ? formatMonth(value) : formatDay(value);
const errorText = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback;
const maxListed = 12;

// Shows what switching to a plan will change for members, then makes the switch. data and plan
// include draft changes where the caller has them, so every warning can name its meeting.
export function ActivatePlanDialog({ data, plan, onActivated, onClose }: { data: Data; plan: Cycle; onActivated: (message: string) => void; onClose: () => void }) {
  const shared = useShared();
  const { id, revision } = plan;
  const [preview, setPreview] = useState<ActivationPreview | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    previewActivation(id, revision).then(
      (value) => { if (!cancelled) { setPreview(value); setError(''); } },
      (reason: unknown) => { if (!cancelled) setError(errorText(reason, 'Unable to check the plan.')); });
    return () => { cancelled = true; };
  }, [id, revision, attempt]);

  function activate() {
    if (!preview) return;
    void shared.mutate(() => activatePlan(preview)).then(
      () => onActivated(`${plan.name} is now the active plan. Members can see its schedule.`),
      (reason: unknown) => { setPreview(null); setError(errorText(reason, 'Unable to activate the plan.')); });
  }

  const blocked = !preview ? '' : !preview.meetings ? 'This plan has no meetings. Add some before activating it.'
    : preview.unassigned ? `${plural(preview.unassigned, 'meeting')} ${preview.unassigned === 1 ? 'needs' : 'need'} a kit before this plan can be activated.` : '';
  return <Modal transparent visible onRequestClose={() => { if (!shared.saving) onClose(); }} accessibilityLabel="Activate plan">
    <DialogFrame scroll>
      <Label>{`Activate ${plan.name}?`}</Label>
      {!preview && !error && <Note>Checking what will change…</Note>}
      {preview && (blocked ? <Message>{blocked}</Message> : <ActivationDetails data={data} plan={plan} preview={preview} />)}
      {error ? <Message accessibilityRole="alert">{error}</Message> : null}
      <Actions>
        {preview && !blocked && <Action tone="primary" title={preview.warnings.length ? `Activate with ${plural(preview.warnings.length, 'warning')}` : 'Activate now'} disabled={shared.saving} onPress={activate} />}
        {error ? <Action title="Check again" disabled={shared.saving} onPress={() => {
          setError('');
          void shared.refresh().catch(() => undefined).finally(() => setAttempt((value) => value + 1));
        }} /> : null}
        <Action title="Cancel" disabled={shared.saving} onPress={onClose} />
      </Actions>
    </DialogFrame>
  </Modal>;
}

function ActivationDetails({ data, plan, preview }: { data: Data; plan: Cycle; preview: ActivationPreview }) {
  const { replaces, firstMeeting, kitsOut, warnings } = preview;
  const clubName = (clubId: string) => data.clubs.find((club) => club.id === clubId)?.name ?? 'Another club';
  const remaining = replaces?.remaining.reduce((total, item) => total + item.meetings, 0) ?? 0;
  const outlook = firstMeeting ? `Members will see ${plural(preview.upcomingMeetings, 'upcoming meeting')}, from ${when(firstMeeting)}.`
    : 'This plan has no upcoming meetings, so members will see only past ones.';
  return <>
    <Note>{`This takes effect straight away.${preview.hasDraft ? ' The saved draft changes are included.' : ''} ${outlook}`}</Note>
    {replaces && <>
      <Text style={{ fontWeight: '600' }}>{`Replaces ${replaces.name}`}</Text>
      {remaining > 0 && replaces.nextMeeting ? <>
        {(!firstMeeting || firstMeeting > replaces.nextMeeting) && <Message tone="warning">
          {`${replaces.name} still has a meeting ${replaces.nextMeeting.length === 7 ? 'in' : 'on'} ${when(replaces.nextMeeting)}. ` +
            (firstMeeting ? `Members will see no meetings until ${when(firstMeeting)}.` : 'Members will see no upcoming meetings.')}</Message>}
        <Note>{`Members stop seeing its ${plural(remaining, 'remaining meeting')}:`}</Note>
        <View>
          {replaces.remaining.slice(0, maxListed).map((item) => <Note key={item.clubId}>{`${clubName(item.clubId)}: ${item.meetings}`}</Note>)}
          {replaces.remaining.length > maxListed && <Note>{`…and ${replaces.remaining.length - maxListed} more clubs.`}</Note>}
        </View>
      </> : <Note>It has no meetings left.</Note>}
      <Note>{`${replaces.name} is kept. To go back, activate it again.`}</Note>
    </>}
    {kitsOut.length > 0 && <>
      <Text style={{ fontWeight: '600' }}>{`${plural(kitsOut.length, 'kit')} out now`}</Text>
      <Note>Their due dates stay the same in Circulation.</Note>
      {kitsOut.map((kit) => kit.neededOn && <Message key={kit.kitId} tone="warning">
        {`${kit.barcode}${kit.clubId ? ` is with ${clubName(kit.clubId)}` : ' is out'}${kit.due ? `, due ${formatDay(kit.due)}` : ', with no due date'}. This plan needs it on ${formatDay(kit.neededOn)}.`}</Message>)}
    </>}
    {warnings.length > 0 && <>
      <Text style={{ fontWeight: '600' }}>{plural(warnings.length, 'warning')}</Text>
      {warnings.slice(0, maxListed).map((warning, index) => <Message key={`${warning.slotId}-${index}`}>{scheduleWarning(data, plan, warning)}</Message>)}
      {warnings.length > maxListed && <Note>{`…and ${warnings.length - maxListed} more. Open Conflicts on the Schedule page to see them all.`}</Note>}
    </>}
  </>;
}
