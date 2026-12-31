import React, { useCallback, useRef } from 'react';
import { ScrollView, View } from 'react-native';
import { AuthForm } from '../components/access/auth-form';
import { SetupWizard } from '../components/setup/setup-wizard';
import { ShareStep } from '../components/setup/share-step';
import { Text } from '../components/text';
import { Card, Label, Note, useUiStyles } from '../components/ui';
import { useAuth } from '../state/auth';
import { useLibraryService } from '../state/library-service';

export default function Setup() {
  const styles = useUiStyles();
  const { user } = useAuth();
  const { created } = useLibraryService();
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  // A long step leaves the page scrolled down, so each one starts from the top.
  const toTop = useCallback(() => scroll.current?.scrollTo({ y: 0, animated: false }), []);
  return <ScrollView ref={scroll} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
    <View style={[styles.page, { maxWidth: 820 }]}>
      <Text accessibilityRole="header" style={styles.heading}>{created ? `${created.name} is ready` : 'Create a library'}</Text>
      {created ? <ShareStep library={created} /> : user ? <SetupWizard key={user.uid} uid={user.uid} onStep={toTop} /> : <Card>
        <Label>First, an account</Label>
        <Note>Your library is private to you and the people you invite, so you need an account to manage it.</Note>
        <AuthForm initialMode="signUp" />
      </Card>}
    </View>
  </ScrollView>;
}
