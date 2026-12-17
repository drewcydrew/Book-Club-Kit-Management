import React, { useState } from 'react';
import { View } from 'react-native';
import { useSelection } from '../../state/selection';
import { useSharedStatus } from '../../state/shared';
import { useHasRail } from '../../theme/layout';
import { makeStyles } from '../../theme/make-styles';
import { Text } from '../text';
import { ToolButton } from '../toolbar';
import { Action, Actions } from '../ui';
import { CreateLibrary } from './create-library';
import { useViewAs, ViewAsPicker } from './view-as';

// Shown on every page of a demo library, so it is never mistaken for a real one. It also switches between staff and members.
export function DemoBanner() {
  const styles = useStyles();
  const wide = useHasRail();
  const { person, self } = useSelection();
  const { saving } = useSharedStatus();
  const switchTo = useViewAs();
  const [choosing, setChoosing] = useState(false);
  const member = person && person.id !== self?.id ? person : null;
  const who = member?.name ?? 'Staff';
  return <View role="note" accessibilityLabel="Demo library" style={styles.banner}>
    {wide && <Text style={styles.text}>{member ? `This is what ${member.name} sees. Anything you change here is there when you go back to staff.`
      : 'This is a demo. The clubs and people are made up, and only you can see your changes.'}</Text>}
    {person && <ToolButton title={`${wide ? 'Viewing as' : 'Viewing'}: ${who}`} label={`Viewing as ${who}. Change who you’re viewing as`} open={choosing} disabled={saving} onPress={() => setChoosing(true)} />}
    <Actions>{member ? <Action title="Back to staff" tone="primary" disabled={saving} onPress={() => switchTo(null)} /> : <CreateLibrary />}</Actions>
    {choosing && <ViewAsPicker onClose={() => setChoosing(false)} />}
  </View>;
}

const useStyles = makeStyles((colors) => ({
  banner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 16, paddingVertical: 6, backgroundColor: colors.primarySoft },
  text: { flex: 1, minWidth: 0, fontSize: 13, lineHeight: 18, color: colors.primaryText },
}));
