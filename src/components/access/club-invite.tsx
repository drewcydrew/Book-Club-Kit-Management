import React, { useCallback, useEffect, useState } from 'react';
import { loadClubCode } from '../../state/api';
import { useMemberSession } from '../../state/member-session';
import { CreateLibrary } from '../demo/create-library';
import { Message } from '../message';
import { Spinner } from '../spinner';
import { Action, Actions, Note } from '../ui';
import { CodeCard } from './code-card';

const text = (reason: unknown) => reason instanceof Error ? reason.message : 'Unable to load the club’s code.';

// One club's code, for staff to send to its members. Key it by club.
export function ClubInvite(props: { clubId: string; clubName: string }) {
  const { guest } = useMemberSession();
  return guest ? <ShareNeedsAccount /> : <ClubCode {...props} />;
}

// What a guest sees in place of a code. Nothing in their demo can be shared.
export function ShareNeedsAccount() {
  return <>
    <Note>In your own library, each club has a code to send to its members, so they can vote and see their schedule. You need an account to share with people.</Note>
    <Actions><CreateLibrary /></Actions>
  </>;
}

function ClubCode({ clubId, clubName }: { clubId: string; clubName: string }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const load = useCallback(() => loadClubCode(clubId).then((value) => { setCode(value); setError(''); }, (reason: unknown) => setError(text(reason))), [clubId]);
  useEffect(() => { void load(); }, [load]);
  function reset() {
    setBusy(true);
    void loadClubCode(clubId, true).then((value) => { setCode(value); setError(''); setConfirming(false); }, (reason: unknown) => setError(text(reason))).finally(() => setBusy(false));
  }

  if (!code) return error ? <><Message>{error}</Message><Action title="Retry" onPress={() => { void load(); }} /></> : <Spinner size="small" />;
  return <>
    <CodeCard key={code} code={code} label={clubName} message={`Join ${clubName} to vote on what we read next.`} disabled={busy}>
      {!confirming && <Action title="Reset code" tone="quiet" accessibilityLabel={`Reset code for ${clubName}`} disabled={busy} onPress={() => setConfirming(true)} />}
    </CodeCard>
    {confirming && <>
      <Note>{`Reset the code for ${clubName}? The old code and link stop working, and everyone who joined with them has to join again. Their votes are kept.`}</Note>
      <Actions><Action tone="danger" title="Reset code" disabled={busy} onPress={reset} /><Action title="Keep code" disabled={busy} onPress={() => setConfirming(false)} /></Actions>
    </>}
    {error ? <Message>{error}</Message> : null}
    <Note>Send this to the whole club. Each person picks their name or adds it, so anyone with the code can act as any member of the club, including its leader.</Note>
  </>;
}
