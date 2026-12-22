import { useFonts } from 'expo-font';
import { Link } from 'expo-router';
import React from 'react';
import { ScrollView, StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useDocumentMeta } from '../components/about/document-meta';
import { Header } from '../components/about/sections';
import { colors, fontFiles, fonts, useAboutLayout } from '../components/about/theme';
import { effectiveDate, intro, operator, sections, type Paragraph } from '../components/privacy/content';

function Rich({ value, style }: { value: Paragraph; style: StyleProp<TextStyle> }) {
  const parts = typeof value === 'string' ? [value] : value;
  return <Text style={style}>{parts.map((part, index) => typeof part === 'string' ? part
    : <Link key={index} href={part.href} style={styles.link}>{part.text}</Link>)}</Text>;
}

// The privacy policy for the store listings. Like About, it sits outside the app's providers, so it never needs
// sign-in or data. It is reached by its address and is not part of the app's navigation.
export default function Privacy() {
  const layout = useAboutLayout();
  useFonts(fontFiles);
  useDocumentMeta('Privacy Policy | Book Club Paradise',
    `How ${operator} collects, uses and protects personal information in Book Club Paradise.`);

  return <SafeAreaView style={styles.screen}>
    <ScrollView stickyHeaderIndices={[0]} showsVerticalScrollIndicator contentContainerStyle={styles.content}>
      <Header {...layout} />
      <View style={[styles.body, { paddingHorizontal: layout.gutter, maxWidth: bodyWidth + layout.gutter * 2 }, layout.narrow && styles.bodyNarrow]}>
        <Text accessibilityRole="header" aria-level={1} style={[styles.title, layout.narrow && styles.titleSmall]}>Privacy Policy</Text>
        <Text style={styles.effective}>Effective {effectiveDate}</Text>
        {intro.map((paragraph, index) => <Rich key={index} value={paragraph} style={styles.paragraph} />)}
        {sections.map((section) => <View key={section.heading} style={styles.section}>
          <Text accessibilityRole="header" aria-level={2} style={styles.heading}>{section.heading}</Text>
          {section.paragraphs?.map((paragraph, index) => <Rich key={index} value={paragraph} style={styles.paragraph} />)}
          {section.bullets && <View accessibilityRole="list" style={styles.list}>
            {section.bullets.map((bullet, index) => <View key={index} style={styles.bullet}>
              <Text style={styles.bulletMark}>{'\u2022'}</Text>
              <Rich value={bullet} style={[styles.paragraph, styles.bulletText]} />
            </View>)}
          </View>}
          {section.after?.map((paragraph, index) => <Rich key={index} value={paragraph} style={styles.paragraph} />)}
        </View>)}
      </View>
      <View style={styles.footer}>
        <Text style={[styles.footerText, { paddingHorizontal: layout.gutter }]}>{`Book Club Paradise is operated by ${operator}.`}</Text>
      </View>
    </ScrollView>
  </SafeAreaView>;
}

const bodyWidth = 760;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { backgroundColor: colors.background, flexGrow: 1 },
  body: { width: '100%', alignSelf: 'center', paddingTop: 48, paddingBottom: 56, flexGrow: 1 },
  bodyNarrow: { paddingTop: 32, paddingBottom: 40 },
  title: { fontFamily: fonts.serif, fontSize: 40, lineHeight: 46, color: colors.heading },
  titleSmall: { fontSize: 30, lineHeight: 36 },
  effective: { fontFamily: fonts.medium, fontSize: 14, color: colors.muted, marginTop: 8, marginBottom: 20 },
  section: { marginTop: 28 },
  heading: { fontFamily: fonts.bold, fontSize: 20, lineHeight: 27, color: colors.heading, marginBottom: 10 },
  paragraph: { fontFamily: fonts.body, fontSize: 16, lineHeight: 27, color: colors.text, marginBottom: 12 },
  link: { color: colors.accent, textDecorationLine: 'underline' },
  list: { marginBottom: 4 },
  bullet: { flexDirection: 'row', gap: 10 },
  bulletMark: { fontFamily: fonts.bold, fontSize: 16, lineHeight: 27, color: colors.accent },
  bulletText: { flex: 1 },
  footer: { paddingVertical: 22, borderTopWidth: 1, borderTopColor: colors.border },
  footerText: { fontFamily: fonts.body, fontSize: 12, lineHeight: 18, color: colors.muted, width: '100%', maxWidth: 1280, alignSelf: 'center' },
});
