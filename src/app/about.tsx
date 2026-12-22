import { useFonts } from 'expo-font';
import React, { useRef } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Benefits, ClosingCta, Features, Footer, Header, Hero, Partner, Story } from '../components/about/sections';
import { useDocumentMeta } from '../components/about/document-meta';
import { colors, fontFiles, useAboutLayout } from '../components/about/theme';

// A public promotional page: it deliberately sits outside the app's providers so it never needs sign-in or data.
export default function About() {
  const layout = useAboutLayout();
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const featuresTop = useRef(0);
  // Text renders immediately in fallback fonts and swaps once the brand fonts arrive.
  useFonts(fontFiles);
  useDocumentMeta('Book Club Paradise | Book club kit management for libraries',
    'Plan book-club reading, schedules and kit circulation in one place. Rank choices, compare demand, generate a schedule and track every kit.');

  return <SafeAreaView style={styles.screen}>
    <ScrollView ref={scroll} stickyHeaderIndices={[0]} showsVerticalScrollIndicator contentContainerStyle={styles.content}>
      <Header {...layout} />
      <Hero layout={layout} onExplore={() => scroll.current?.scrollTo({ y: Math.max(0, featuresTop.current - 76), animated: true })} />
      <Benefits layout={layout} />
      <Story layout={layout} />
      <Features layout={layout} onLayout={(y) => { featuresTop.current = y; }} />
      <Partner layout={layout} />
      <ClosingCta layout={layout} />
      <Footer layout={layout} />
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { backgroundColor: colors.background },
});
