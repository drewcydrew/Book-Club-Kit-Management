import { View } from 'react-native';
import { Note } from './ui';
import { makeStyles } from '../theme/make-styles';
import { Spinner } from './spinner';

export type PendingAction = 'Saving' | 'Deleting';

export function PendingStatus({ action }: { action: PendingAction | null }) {
  const styles = useStyles();
  if (!action) return null;
  return <View style={styles.pending} accessibilityRole="progressbar" accessibilityLabel={`${action}…`}>
    <Spinner /><Note>{action}…</Note>
  </View>;
}

const useStyles = makeStyles((colors) => ({
  pending: { flexDirection: 'row', alignItems: 'center', gap: 8 },
}));
