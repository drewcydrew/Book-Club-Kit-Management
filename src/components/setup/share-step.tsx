import { router, type Href } from 'expo-router';
import React from 'react';
import type { CreatedLibrary } from '../../state/api';
import { useLibraryService } from '../../state/library-service';
import { StaffInvite } from '../access/access-card';
import { CodeCard } from '../access/code-card';
import { Action, Actions, Card, Label, Note } from '../ui';

// Setup's last step, once the library exists.
export function ShareStep({ library }: { library: CreatedLibrary }) {
  const { clearCreated } = useLibraryService();
  const leave = (href: Href) => { router.replace(href); clearCreated(); };
  return <>
    <Card>
      <Label>{library.clubs.length ? 'Share with your clubs' : 'Add your clubs'}</Label>
      {library.clubs.length === 0 ? <>
        <Note>Each club you add gets a code. Members use it to join and vote, without an account.</Note>
        <Action title="Go to Clubs" tone="primary" onPress={() => leave('/clubs')} />
      </> : <>
        <Note>Send each club its own code. Members open it, add their name and can vote. They don’t need an account.</Note>
        {library.clubs.map((club) => <CodeCard key={club.id} code={club.code} label={club.name} message={`Join ${club.name} to vote on what we read next.`} />)}
        <Note>You can find these again in Clubs. Anyone with a club’s code can act as any of its members, so only send it to that club.</Note>
      </>}
    </Card>
    <Card>
      <Label>Work with others?</Label>
      <Note>Invite a colleague to manage this library with you.</Note>
      <StaffInvite />
    </Card>
    <Card>
      <Label>Keep going</Label>
      <Actions>
        <Action title="Go to Home" tone="primary" onPress={() => leave('/')} />
        <Action title="Add more books" onPress={() => leave('/catalog')} />
        {library.clubs.length > 0 && <Action title="Manage clubs" onPress={() => leave('/clubs')} />}
      </Actions>
    </Card>
  </>;
}
