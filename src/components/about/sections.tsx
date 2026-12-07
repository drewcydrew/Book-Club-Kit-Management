import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import type { StyleProp, TextStyle } from 'react-native';
import { ArrowLink, Pill } from './controls';
import { benefits, features, hume, screenshots, steps } from './content';
import { Icon } from './icons';
import { BrowserFrame, HeroVisual, PhonePanel } from './media';
import { colors, fonts, heroBackground, useAboutLayout } from './theme';

type Layout = ReturnType<typeof useAboutLayout>;

function Heading({ level, style, children }: { level: 1 | 2 | 3; style?: StyleProp<TextStyle>; children: React.ReactNode }) {
  return <Text accessibilityRole="header" aria-level={level} style={style}>{children}</Text>;
}

function Container({ gutter, children }: { gutter: number; children: React.ReactNode }) {
  return <View style={[styles.container, { paddingHorizontal: gutter, maxWidth: contentWidth + gutter * 2 }]}>{children}</View>;
}

export function Header({ gutter, narrow }: Layout) {
  return <View style={styles.header}>
    <Container gutter={gutter}>
      <View style={styles.headerRow}>
        <View style={styles.brand}>
          <Image source={require('../../../assets/icon.png')} resizeMode="contain" style={narrow ? styles.markSmall : styles.mark} />
          <View style={styles.brandText}>
            <Text style={[styles.brandName, narrow && styles.brandNameSmall]}>Book Club Paradise</Text>
            <Text style={styles.brandSub}>Book club kit management</Text>
          </View>
        </View>
        <Pill variant="header" href="/" label="Try app" />
      </View>
    </Container>
  </View>;
}

export function Hero({ layout, onExplore }: { layout: Layout; onExplore: () => void }) {
  const { gutter, wide, narrow } = layout;
  return <View style={[styles.hero, { paddingHorizontal: gutter, backgroundImage: heroBackground(!wide) }]}>
    <View style={[styles.heroInner, wide && styles.heroRow]}>
      <View style={[styles.heroBody, wide ? styles.heroBodyWide : styles.heroBodyStacked]}>
        <View style={styles.eyebrowRow}><View style={styles.eyebrowDot} /><Text style={styles.eyebrow}>Book club kit management</Text></View>
        <Heading level={1} style={[styles.heroTitle, !wide && styles.heroTitleMedium, narrow && styles.heroTitleSmall]}>Run book-club kits without the spreadsheets.</Heading>
        <Text style={[styles.heroLead, narrow && styles.heroLeadSmall]}>
          Book Club Paradise brings reading preferences, kit stock, meeting schedules and circulation into one place, so your team spends less time juggling lists and more time getting great books to readers.
        </Text>
        <View style={[styles.actions, narrow && styles.actionsStacked]}>
          <Pill variant="white" href="/" label="Try app" arrow stretch={narrow} />
          <Pill variant="outline" onPress={onExplore} label="See how it works" stretch={narrow} />
        </View>
        <Text style={styles.heroNote}>Made for library staff. Explore it now with fictional demo data.</Text>
      </View>
      <View style={[styles.heroVisual, wide ? styles.heroVisualWide : styles.heroVisualStacked]}>
        <HeroVisual laptop={screenshots.scheduleGrid} phone={screenshots.memberRanking} />
      </View>
    </View>
  </View>;
}

export function Benefits({ layout }: { layout: Layout }) {
  const basis = layout.wide ? '22%' : layout.narrow ? '100%' : '45%';
  return <Container gutter={layout.gutter}>
    <View style={styles.benefits}>
      {benefits.map((item) => <View key={item.title} style={[styles.benefit, { flexBasis: basis }]}>
        <View style={styles.iconTile}><Icon name={item.icon} /></View>
        <Text style={styles.benefitTitle}>{item.title}</Text>
        <Text style={styles.benefitText}>{item.text}</Text>
      </View>)}
    </View>
  </Container>;
}

export function Story({ layout }: { layout: Layout }) {
  const { wide, narrow, gutter } = layout;
  return <Container gutter={gutter}>
    <View style={[styles.story, wide && styles.storyRow]}>
      <View style={[styles.storyCopy, wide && styles.half]}>
        <Text style={styles.badge}>Why Book Club Paradise</Text>
        <Heading level={2} style={[styles.storyTitle, narrow && styles.storyTitleSmall]}>Less juggling. More reading.</Heading>
        <Text style={styles.storyText}>Running book-club kits usually means preferences in one place, stock in another and a calendar somewhere else. Keeping them in step is slow, and one change can ripple through a whole year of meetings.</Text>
        <Text style={styles.storyText}>Book Club Paradise keeps every club’s choices, every kit and every meeting together, so a schedule starts from what clubs actually want and what you can actually lend.</Text>
      </View>
      <View style={[styles.steps, wide && styles.half]}>
        {steps.map((step, index) => <View key={step.title} style={styles.step}>
          <View style={styles.stepNumber}><Text style={styles.stepNumberText}>{index + 1}</Text></View>
          <View style={styles.stepBody}>
            <Heading level={3} style={styles.stepTitle}>{step.title}</Heading>
            <Text style={styles.stepText}>{step.text}</Text>
          </View>
        </View>)}
      </View>
    </View>
  </Container>;
}

function FeatureRow({ feature, index, layout }: { feature: (typeof features)[number]; index: number; layout: Layout }) {
  const { wide, narrow } = layout;
  const text = <>
    <Text style={styles.featureTag}>{feature.tag}</Text>
    <Heading level={3} style={[styles.featureTitle, narrow && styles.featureTitleSmall]}>{feature.title}</Heading>
    <Text style={styles.featureText}>{feature.text}</Text>
  </>;
  const link = <ArrowLink href="/" label="Try it in the app" />;
  const visual = feature.phone ? <PhonePanel shot={feature.screenshot} /> : <BrowserFrame shot={feature.screenshot} video={feature.video} />;
  if (!wide) {
    return <View style={[styles.featureRow, styles.featureStacked, index > 0 && styles.featureDivider]}>{text}<View style={styles.featureVisualStacked}>{visual}</View>{link}</View>;
  }
  return <View style={[styles.featureRow, index % 2 === 1 ? styles.featureReverse : styles.featureForward, index > 0 && styles.featureDivider]}>
    <View style={styles.featureTextColumn}>{text}{link}</View>
    <View style={styles.featureVisual}>{visual}</View>
  </View>;
}

export function Features({ layout, onLayout }: { layout: Layout; onLayout: (y: number) => void }) {
  const { gutter, narrow } = layout;
  return <View onLayout={(event) => onLayout(event.nativeEvent.layout.y)} style={styles.features}>
    <Container gutter={gutter}>
      <View style={styles.sectionHeader}>
        <Heading level={2} style={[styles.sectionTitle, narrow && styles.sectionTitleSmall]}>From reading choices to returned kits</Heading>
        <Text style={styles.sectionLead}>One place to gather preferences, plan the year and keep every kit moving.</Text>
      </View>
      <View>{features.map((feature, index) => <FeatureRow key={feature.tag} feature={feature} index={index} layout={layout} />)}</View>
    </Container>
  </View>;
}

export function Partner({ layout }: { layout: Layout }) {
  return <Container gutter={layout.gutter}>
    <View style={styles.partner}>
      <Text style={styles.partnerHeading}>{hume.line}</Text>
      <Image source={hume.logo} accessibilityLabel="Hume Libraries" resizeMode="contain" style={{ width: logoHeight * hume.logoRatio, height: logoHeight }} />
    </View>
  </Container>;
}

export function ClosingCta({ layout }: { layout: Layout }) {
  return <Container gutter={layout.gutter}>
    <View style={[styles.cta, layout.narrow && styles.ctaSmall]}>
      <Heading level={2} style={[styles.ctaTitle, layout.narrow && styles.ctaTitleSmall]}>Take a look around</Heading>
      <Text style={styles.ctaText}>Open the app, choose a library service and explore as a fictional demo member. Staff management features need an administrator sign-in.</Text>
      <Pill variant="accent" href="/" label="Try app" arrow center />
      <Text style={styles.ctaNote}>A public prototype. Demo members are publicly selectable, so use fictional data only and never enter real names or sensitive information.</Text>
    </View>
  </Container>;
}

export function Footer({ layout }: { layout: Layout }) {
  return <View style={styles.footer}>
    <Container gutter={layout.gutter}>
      <View style={[styles.footerRow, layout.narrow && styles.footerStacked]}>
        <Text style={styles.footerText}>Book Club Paradise</Text>
        <Text style={[styles.footerText, styles.footerNote, layout.narrow && styles.footerNoteLeft]}>
          Screenshots show a demonstration library. Its clubs and members are fictional. Book titles and covers belong to their authors and publishers.
        </Text>
      </View>
    </Container>
  </View>;
}

const contentWidth = 1280;
// Asset images default to their natural size, so the logo's box is set explicitly.
const logoHeight = 60;

const styles = StyleSheet.create({
  container: { width: '100%', alignSelf: 'center' },
  header: { minHeight: 76, justifyContent: 'center', paddingVertical: 12, backgroundColor: colors.background, borderBottomWidth: 1, borderBottomColor: colors.border },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 12, flexShrink: 1 },
  mark: { width: 44, height: 44 },
  markSmall: { width: 36, height: 36 },
  brandText: { flexShrink: 1 },
  brandName: { fontFamily: fonts.bold, fontSize: 18, lineHeight: 22, color: colors.heading },
  brandNameSmall: { fontSize: 15, lineHeight: 19 },
  brandSub: { fontFamily: fonts.medium, fontSize: 12, color: colors.muted, marginTop: 2 },

  hero: { paddingVertical: 8 },
  heroInner: { width: '100%', maxWidth: contentWidth, alignSelf: 'center' },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 24, minHeight: 480 },
  heroBody: { gap: 18 },
  heroBodyWide: { flex: 1, paddingVertical: 56 },
  heroBodyStacked: { paddingTop: 44, paddingBottom: 12 },
  heroVisual: { justifyContent: 'center' },
  heroVisualWide: { flex: 1.1, paddingVertical: 32 },
  heroVisualStacked: { paddingTop: 16, paddingBottom: 28 },
  eyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  eyebrowDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.yellow, boxShadow: '0 0 8px #fdc516' },
  eyebrow: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase', color: '#ffffff' },
  heroTitle: { fontFamily: fonts.serif, fontSize: 46, lineHeight: 53, color: '#ffffff' },
  heroTitleMedium: { fontSize: 36, lineHeight: 42 },
  heroTitleSmall: { fontSize: 29, lineHeight: 34 },
  heroLead: { fontFamily: fonts.body, fontSize: 17, lineHeight: 29, color: '#eaf3f1', maxWidth: 580 },
  heroLeadSmall: { fontSize: 15, lineHeight: 25 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 14, marginTop: 8 },
  actionsStacked: { flexDirection: 'column', alignItems: 'stretch', gap: 10 },
  heroNote: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: '#ffffff' },

  benefits: { flexDirection: 'row', flexWrap: 'wrap', gap: 18, paddingTop: 44, paddingBottom: 12 },
  benefit: { flexGrow: 1, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 20, paddingVertical: 22, gap: 6 },
  iconTile: { width: 36, height: 36, borderRadius: 8, backgroundColor: colors.active, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  benefitTitle: { fontFamily: fonts.bold, fontSize: 16, color: colors.heading },
  benefitText: { fontFamily: fonts.body, fontSize: 13, lineHeight: 20, color: colors.muted },

  story: { gap: 40, paddingTop: 64, paddingBottom: 40 },
  storyRow: { flexDirection: 'row', alignItems: 'center', gap: 64 },
  half: { flex: 1 },
  storyCopy: { gap: 16 },
  badge: { alignSelf: 'flex-start', overflow: 'hidden', fontFamily: fonts.bold, fontSize: 11, letterSpacing: 0.5, textTransform: 'uppercase', color: colors.accent, backgroundColor: colors.active, borderWidth: 1, borderColor: colors.border, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  storyTitle: { fontFamily: fonts.serif, fontSize: 40, lineHeight: 46, color: colors.heading },
  storyTitleSmall: { fontSize: 30, lineHeight: 36 },
  storyText: { fontFamily: fonts.body, fontSize: 16, lineHeight: 29, color: colors.muted, maxWidth: 560 },
  steps: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 18, padding: 28, gap: 22 },
  step: { flexDirection: 'row', gap: 16, alignItems: 'flex-start' },
  stepNumber: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  stepNumberText: { fontFamily: fonts.bold, fontSize: 14, color: '#ffffff' },
  stepBody: { flex: 1, gap: 4 },
  stepTitle: { fontFamily: fonts.bold, fontSize: 16, color: colors.heading },
  stepText: { fontFamily: fonts.body, fontSize: 14, lineHeight: 22, color: colors.muted },

  features: { paddingTop: 24 },
  sectionHeader: { alignItems: 'center', gap: 12, maxWidth: 760, alignSelf: 'center', paddingTop: 40, paddingBottom: 24 },
  sectionTitle: { fontFamily: fonts.serif, fontSize: 34, lineHeight: 41, color: colors.heading, textAlign: 'center' },
  sectionTitleSmall: { fontSize: 25, lineHeight: 31 },
  sectionLead: { fontFamily: fonts.body, fontSize: 16, lineHeight: 26, color: colors.muted, textAlign: 'center' },
  featureRow: { paddingVertical: 40 },
  featureDivider: { borderTopWidth: 1, borderTopColor: colors.border },
  featureForward: { flexDirection: 'row', alignItems: 'center', gap: 64 },
  featureReverse: { flexDirection: 'row-reverse', alignItems: 'center', gap: 64 },
  featureStacked: { gap: 16 },
  featureTextColumn: { flex: 1, alignItems: 'flex-start' },
  featureVisual: { flex: 1.1 },
  featureVisualStacked: { width: '100%', marginVertical: 8 },
  featureTag: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 0.5, textTransform: 'uppercase', color: colors.accent, marginBottom: 8 },
  featureTitle: { fontFamily: fonts.bold, fontSize: 26, lineHeight: 33, color: colors.heading, marginBottom: 14 },
  featureTitleSmall: { fontSize: 22, lineHeight: 28 },
  featureText: { fontFamily: fonts.body, fontSize: 15, lineHeight: 27, color: colors.muted, maxWidth: 540, marginBottom: 12 },

  partner: { alignItems: 'center', gap: 14, paddingVertical: 44, borderTopWidth: 1, borderTopColor: colors.border },
  partnerHeading: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 0.8, textTransform: 'uppercase', color: colors.muted, textAlign: 'center' },

  cta: { alignItems: 'center', gap: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 14, paddingHorizontal: 28, paddingVertical: 52, marginBottom: 56 },
  ctaSmall: { paddingHorizontal: 20, paddingVertical: 36 },
  ctaTitle: { fontFamily: fonts.serif, fontSize: 32, lineHeight: 38, color: colors.heading, textAlign: 'center' },
  ctaTitleSmall: { fontSize: 26, lineHeight: 32 },
  ctaText: { fontFamily: fonts.body, fontSize: 16, lineHeight: 26, color: colors.muted, textAlign: 'center', maxWidth: 560, marginBottom: 6 },
  ctaNote: { fontFamily: fonts.body, fontSize: 13, lineHeight: 20, color: colors.muted, textAlign: 'center', maxWidth: 520, marginTop: 8 },

  footer: { paddingVertical: 22, borderTopWidth: 1, borderTopColor: colors.border },
  footerRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 },
  footerStacked: { flexDirection: 'column' },
  footerText: { fontFamily: fonts.body, fontSize: 12, lineHeight: 18, color: colors.muted },
  footerNote: { maxWidth: 560, textAlign: 'right' },
  footerNoteLeft: { textAlign: 'left' },
});
