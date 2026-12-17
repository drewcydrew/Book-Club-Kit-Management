import { useState } from 'react';
import { View } from 'react-native';
import type { Club, Person } from '../domain/model';
import { leaveClub } from '../state/api';
import { useLibraryService } from '../state/library-service';
import { useShared } from '../state/shared';
import { useStore } from '../state/store';
import { CodeEntry } from './access/code-entry';
import { Message } from './message';
import { Text } from './text';
import { Action, Actions, Card, Label, Note } from './ui';

export function MemberClubs({ person }: { person: Person }) {
  const { data } = useStore();
  const shared = useShared();
  const { service } = useLibraryService();
  const [joining, setJoining] = useState(false);
  const [leaving, setLeaving] = useState<Club | null>(null);
  const [error, setError] = useState('');
  const clubs = data.clubs.filter((club) => data.memberships.some((membership) => membership.personId === person.id && membership.clubId === club.id));

  function leave(club: Club) {
    setError('');
    void shared.mutate(() => leaveClub(person.id, club.id, club.membershipRevision)).then(() => setLeaving(null))
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : 'Unable to leave the club.'));
  }

  return <Card>
    <Label>{clubs.length === 1 ? 'Your club' : 'Your clubs'}</Label>
    {clubs.length === 0 && <Note>You aren’t in a club. Join one with its code.</Note>}
    {clubs.map((club) => <View key={club.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Text style={{ flex: 1 }}>{club.name}</Text>
      <Actions><Action title="Leave" tone="quiet" accessibilityLabel={`Leave ${club.name}`} disabled={shared.saving} onPress={() => { setError(''); setLeaving(club); }} /></Actions>
    </View>)}
    {leaving && <>
      <Note>{`Leave ${leaving.name}? You’ll need its code to come back.`}</Note>
      <Actions><Action title="Leave club" tone="danger" disabled={shared.saving} onPress={() => leave(leaving)} /><Action title="Stay" disabled={shared.saving} onPress={() => setLeaving(null)} /></Actions>
    </>}
    {error ? <Message>{error}</Message> : null}
    {service?.demo ? <Note>Members join their clubs with a code from the library, and can use another club’s code here.</Note> : <>
      <Action title="Join another club" expanded={joining} onPress={() => setJoining(!joining)} />
      {joining && <CodeEntry label="Club code" />}
    </>}
  </Card>;
}
