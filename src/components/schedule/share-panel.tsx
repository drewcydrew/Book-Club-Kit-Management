import { useState } from 'react';
import { Platform, type TextStyle } from 'react-native';
import { memberVisibleCycle } from '../../domain/cycle-overview';
import type { Cycle, Data } from '../../domain/model';
import { useLibraryService } from '../../state/library-service';
import { clubMembers, memberLinkUrl } from '../../state/member-link';
import { SearchPicker } from '../search-picker';
import { Text } from '../text';
import { Action, Actions, Note } from '../ui';
import { PanelSection } from '../workspace-page';

// A link needs the app's web address, which only the browser version knows.
export const canShareLinks = Platform.OS === 'web';

const memberGroups = [{ value: 'all', label: 'All members' }];

// A link that signs a new device in as one member and opens their schedule. For a club, staff choose which member.
export function SharePanel({ data, cycle, clubId, personId, onGoToClubs }: {
  data: Data; cycle: Cycle; clubId: string | null; personId: string | null; onGoToClubs: () => void;
}) {
  const { service } = useLibraryService();
  const [choice, setChoice] = useState('');
  const [copied, setCopied] = useState<'done' | 'failed' | null>(null);
  const members = clubId ? clubMembers(data, clubId) : [];
  const chosenId = clubId ? members.length === 1 ? members[0].person.id : choice : personId;
  const person = data.people.find((item) => item.id === chosenId && item.role === 'member');
  const leads = data.memberships.some((membership) => membership.personId === person?.id && membership.leader);
  const url = person && service ? memberLinkUrl(window.location.origin, 'schedule', { serviceId: service.id, personId: person.id, clubId: clubId ?? undefined }) : '';

  if (clubId && members.length === 0) return <>
    <Note>This club has no members yet. A link signs in as a member, so add one first.</Note>
    <Actions><Action title="Go to Clubs" onPress={onGoToClubs} /></Actions>
  </>;

  const label = (member: typeof members[number]) => `${member.person.name}${member.leader ? ' (leader)' : ''}`;
  const choose = (id: string) => { setChoice(id); setCopied(null); };
  function copy() {
    if (!navigator.clipboard) { setCopied('failed'); return; }
    void navigator.clipboard.writeText(url).then(() => setCopied('done'), () => setCopied('failed'));
  }

  return <>
    {members.length > 1 && <PanelSection title="Sign in as">
      {members.length > 6 ? <SearchPicker label="Club member" options={members.map((member) => ({ id: member.person.id, label: label(member), detail: member.leader ? 'Leader' : 'Member', group: 'all' }))}
        selectedId={choice} groups={memberGroups} summary="Choose a member" onSelect={choose} />
        : <Actions>{members.map((member) => <Action key={member.person.id} title={label(member)} selected={choice === member.person.id} onPress={() => choose(member.person.id)} />)}</Actions>}
    </PanelSection>}
    {!person ? <Note>{clubId ? 'Choose which member the link signs in as.' : 'Choose a member to share their schedule.'}</Note> : <>
      <PanelSection title="Link">
        <Note>{`Opens ${person.name}'s schedule, signed in as them.`}</Note>
        <Text selectable style={{ fontSize: 13, lineHeight: 19, overflowWrap: 'anywhere' } as TextStyle}>{url}</Text>
        <Actions><Action tone="primary" title={copied === 'done' ? 'Link copied' : 'Copy link'} onPress={copy} /></Actions>
        {copied === 'failed' && <Note>The link could not be copied. Select it above and copy it.</Note>}
      </PanelSection>
      <Note>{`Anyone with this link can act as this member, including changing their preferences${leads ? ' and finalizing the ranking of a club they lead' : ''}.`}</Note>
      {!memberVisibleCycle(cycle) && <Note>{`${cycle.name} isn't published yet, so it won't appear on their schedule.`}</Note>}
    </>}
  </>;
}
