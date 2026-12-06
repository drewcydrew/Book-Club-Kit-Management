import { Link } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Card, Label, Note, styles as uiStyles } from '../components/ui';

const features = [
  {
    title: 'Catalogue and kits',
    description: 'Organise titles and physical kits, with copy counts, barcodes and searchable genre and book-club vibe labels.',
  },
  {
    title: 'Clubs and reading preferences',
    description: 'Manage clubs and meeting rules, gather ranked book choices, and compare demand across clubs.',
  },
  {
    title: 'Schedule planning',
    description: 'Generate and review proposed schedules using reading preferences and kit availability. Adjust assignments before saving and publishing.',
  },
  {
    title: 'Kit circulation',
    description: 'Record kit pickups and returns and review kit status, keeping lending activity alongside your schedule.',
  },
  {
    title: 'Share useful schedules',
    description: 'Export schedules and printable club handouts to help staff and clubs see what is coming next.',
  },
  {
    title: 'Library services',
    description: 'Organise separate catalogues, clubs and schedules for different library services.',
  },
];

function TryApp() {
  const [focused, setFocused] = useState(false);
  return <Link href="/" asChild>
    <Pressable onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      style={StyleSheet.flatten([uiStyles.button, uiStyles.primaryButton, styles.cta, focused && styles.focusedCta])}>
      <Text style={[uiStyles.buttonText, uiStyles.primaryButtonText]}>Try app</Text>
    </Pressable>
  </Link>;
}

export default function About() {
  return <SafeAreaView style={styles.screen}>
    <ScrollView contentContainerStyle={[uiStyles.page, styles.page]}>
      <View style={styles.hero}>
        <Text style={styles.brand}>Book Club Paradise</Text>
        <Text accessibilityRole="header" style={[uiStyles.heading, styles.headline]}>Book-club kit planning, all in one place.</Text>
        <Text style={styles.intro}>Help your library organise book-club collections, gather reading preferences, plan schedules and keep track of kit circulation.</Text>
        <TryApp />
        <Note>For library staff managing book-club kits.</Note>
      </View>

      <Text accessibilityRole="header" style={styles.sectionHeading}>From reading choices to kit returns</Text>
      <View style={styles.features}>
        {features.map((feature) => <View key={feature.title} style={styles.feature}>
          <Card soft>
            <Text accessibilityRole="header" style={uiStyles.label}>{feature.title}</Text>
            <Note>{feature.description}</Note>
          </Card>
        </View>)}
      </View>

      <Card soft>
        <Text accessibilityRole="header" style={styles.sectionHeading}>Take a look around</Text>
        <Note>Select Try app to open the app, then choose a library service on Home.</Note>
        <Note>Explore reading preferences and schedules as an available fictional demo member. To use staff management features, sign in with an existing administrator account.</Note>
        <Label>A public prototype</Label>
        <Note>Demo members are publicly selectable. Use fictional data only; do not enter real names or sensitive information. Staff management features require administrator sign-in.</Note>
        <TryApp />
      </Card>
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f1f3eb' },
  page: { paddingTop: 32, gap: 24 },
  hero: { gap: 18, paddingVertical: 16 },
  brand: { color: '#245e51', fontSize: 19, fontWeight: '700' },
  headline: { fontSize: 36, lineHeight: 43, maxWidth: 780 },
  intro: { color: '#465c56', fontSize: 18, lineHeight: 27, maxWidth: 740 },
  sectionHeading: { color: '#183a36', fontSize: 23, fontWeight: '700' },
  features: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  feature: { flexBasis: 280, flexGrow: 1, maxWidth: '100%' },
  cta: { alignSelf: 'flex-start', minWidth: 140 },
  focusedCta: { borderWidth: 3, borderColor: '#183a36' },
});
