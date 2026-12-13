import React from 'react';
import { ScrollView, View, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';
import { makeStyles } from '../theme/make-styles';
import { dialogPanel } from '../theme/dialog';

// The look shared by every dialog: a dimmed backdrop and a centred panel. It goes inside a <Modal>, which keeps
// its own rules for closing and confirming.
export function DialogFrame({ children, maxWidth = 600, scroll = false, style, ...props }: Omit<ViewProps, 'style'> & {
  maxWidth?: number; scroll?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const styles = useStyles();
  return <View style={styles.backdrop}>
    {scroll
      ? <ScrollView {...props} keyboardShouldPersistTaps="handled" style={[styles.panel, styles.scrollPanel, { maxWidth }, style]} contentContainerStyle={styles.content}>{children}</ScrollView>
      : <View {...props} style={[styles.panel, styles.content, { maxWidth }, style]}>{children}</View>}
  </View>;
}

const useStyles = makeStyles((colors) => ({
  backdrop: { flex: 1, backgroundColor: colors.backdrop, alignItems: 'center', justifyContent: 'center', padding: 16 },
  panel: { width: '100%', maxHeight: '92%', flexShrink: 1, ...dialogPanel(colors) },
  scrollPanel: { flexGrow: 0 },
  content: { padding: 20, gap: 12 },
}));
