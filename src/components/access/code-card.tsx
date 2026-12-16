import React, { useState } from 'react';
import { Platform, Share, View, type TextStyle } from 'react-native';
import { joinUrl } from '../../state/member-link';
import { makeStyles } from '../../theme/make-styles';
import { radius } from '../../theme/tokens';
import { Text } from '../text';
import { Action, Actions, Note } from '../ui';

// A code ready to pass on, with a link that fills it in. Only the browser version knows the app's web address.
export function CodeCard({ code, label, message, disabled = false, children }: { code: string; label: string; message: string; disabled?: boolean; children?: React.ReactNode }) {
  const styles = useStyles();
  const [copied, setCopied] = useState<'link' | 'code' | 'failed' | null>(null);
  const url = Platform.OS === 'web' ? joinUrl(window.location.origin, code) : null;
  function copy(kind: 'link' | 'code', text: string) {
    if (!navigator.clipboard) { setCopied('failed'); return; }
    void navigator.clipboard.writeText(text).then(() => setCopied(kind), () => setCopied('failed'));
  }
  return <View style={styles.card}>
    <Text style={styles.label}>{label}</Text>
    <Text selectable accessibilityLabel={`${label}: ${[...code].join(' ')}`} style={styles.code}>{code}</Text>
    {url && <Text selectable style={styles.link as TextStyle}>{url}</Text>}
    <Actions>
      {url ? <>
        <Action tone="primary" title={copied === 'link' ? 'Link copied' : 'Copy link'} accessibilityLabel={`Copy link for ${label}`} disabled={disabled} onPress={() => copy('link', url)} />
        <Action title={copied === 'code' ? 'Code copied' : 'Copy code'} accessibilityLabel={`Copy code for ${label}`} disabled={disabled} onPress={() => copy('code', code)} />
      </> : <Action tone="primary" title="Share code" accessibilityLabel={`Share code for ${label}`} disabled={disabled} onPress={() => { void Share.share({ message: `${message} Code: ${code}` }).catch(() => undefined); }} />}
      {children}
    </Actions>
    {copied === 'failed' && <Note>It could not be copied. Select it above and copy it.</Note>}
  </View>;
}

const useStyles = makeStyles((colors) => ({
  card: { gap: 8, padding: 12, borderRadius: radius.control, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.sunken },
  label: { fontSize: 13, lineHeight: 18, color: colors.muted },
  code: { fontSize: 24, lineHeight: 30, fontWeight: '700', letterSpacing: 2 },
  link: { fontSize: 13, lineHeight: 19, overflowWrap: 'anywhere' },
}));
