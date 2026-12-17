import React from 'react';
import { View } from 'react-native';
import { useHasRail } from '../../theme/layout';
import { makeStyles } from '../../theme/make-styles';
import { Text } from '../text';
import { Actions } from '../ui';
import { CreateLibrary } from './create-library';

// Shown on every page of a demo library, so it is never mistaken for a real one.
export function DemoBanner() {
  const styles = useStyles();
  const wide = useHasRail();
  return <View role="note" style={styles.banner}>
    <Text style={styles.text}>{wide ? 'This is a demo. The clubs and people are made up, and only you can see your changes.' : 'Demo with made-up clubs. Only you see your changes.'}</Text>
    <Actions><CreateLibrary /></Actions>
  </View>;
}

const useStyles = makeStyles((colors) => ({
  banner: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 6, backgroundColor: colors.primarySoft },
  text: { flex: 1, minWidth: 0, fontSize: 13, lineHeight: 18, color: colors.primaryText },
}));
