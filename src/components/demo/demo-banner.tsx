import { router } from 'expo-router';
import React from 'react';
import { View } from 'react-native';
import { useLibraryService } from '../../state/library-service';
import { useSharedStatus } from '../../state/shared';
import { useHasRail } from '../../theme/layout';
import { makeStyles } from '../../theme/make-styles';
import { useNavigationGuard } from '../navigation-guard';
import { Text } from '../text';
import { Action, Actions } from '../ui';

// Shown on every page of a demo library, so it is never mistaken for a real one.
export function DemoBanner() {
  const styles = useStyles();
  const { clearCreated } = useLibraryService();
  const { saving } = useSharedStatus();
  const guard = useNavigationGuard();
  const wide = useHasRail();
  function create() {
    const go = () => { clearCreated(); router.navigate('/setup'); };
    if (!guard.intercept(go)) go();
  }
  return <View role="note" style={styles.banner}>
    <Text style={styles.text}>{wide ? 'This is a demo. The clubs and people are made up, and only you can see your changes.' : 'Demo with made-up clubs. Only you see your changes.'}</Text>
    <Actions><Action title="Create your library" tone="primary" disabled={saving} onPress={create} /></Actions>
  </View>;
}

const useStyles = makeStyles((colors) => ({
  banner: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 6, backgroundColor: colors.primarySoft },
  text: { flex: 1, minWidth: 0, fontSize: 13, lineHeight: 18, color: colors.primaryText },
}));
