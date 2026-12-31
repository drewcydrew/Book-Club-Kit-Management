import * as Linking from 'expo-linking';
import React, { useState } from 'react';
import { contactEmail } from './privacy/content';
import { Message } from './message';
import { Text } from './text';
import { Action, Actions, Note } from './ui';

// Lets anyone report a name or other content someone has added. App stores require this where people can see what others enter.
// The address is always shown, because a device may have no email app set up.
export function ReportConcern({ library, club }: { library?: string; club?: string }) {
  const [error, setError] = useState('');
  function report() {
    setError('');
    const body = [...(library ? [`Library: ${library}`] : []), ...(club ? [`Club: ${club}`] : []), 'What I’m reporting (the name or text, and where you saw it):', ''].join('\n');
    void Linking.openURL(`mailto:${contactEmail}?subject=${encodeURIComponent('Report a concern: Book Club Paradise')}&body=${encodeURIComponent(body)}`)
      .catch(() => setError('No email app opened. Write to the address above instead.'));
  }
  return <>
    <Note>Seen an offensive name, or something else that shouldn’t be here? Tell us and we’ll respond within 2 business days. Your library can also remove and block a member.</Note>
    <Text selectable style={{ fontWeight: '600' }}>{contactEmail}</Text>
    <Actions><Action title="Report a concern" onPress={report} /></Actions>
    {error ? <Message accessibilityRole="alert">{error}</Message> : null}
  </>;
}
