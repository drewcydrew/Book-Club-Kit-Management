import React from 'react';
import { Image, StyleSheet, View } from 'react-native';
import type { LoopVideoSource, Screenshot } from './content';
import { LoopVideo } from './loop-video';
import { colors } from './theme';

// The image box reserves its final shape, so nothing shifts while a screenshot loads.
function ScreenImage({ shot }: { shot: Screenshot }) {
  return <View style={{ width: '100%', aspectRatio: shot.width / shot.height, backgroundColor: colors.surface }}>
    <Image source={shot.source} accessibilityLabel={shot.alt} resizeMode="cover" style={styles.fill} />
  </View>;
}

// A desktop screenshot, or a looping video in the same quiet window frame.
export function BrowserFrame({ shot, video }: { shot: Screenshot; video?: LoopVideoSource }) {
  return <View style={styles.browser}>
    <View style={styles.browserBar}>{[0, 1, 2].map((dot) => <View key={dot} style={styles.dot} />)}</View>
    {video ? <LoopVideo shot={shot} video={video} /> : <ScreenImage shot={shot} />}
  </View>;
}

export function Laptop({ shot }: { shot: Screenshot }) {
  return <View style={styles.laptop}>
    <View style={styles.laptopLid}><View style={styles.laptopScreen}><ScreenImage shot={shot} /></View></View>
    <View style={styles.laptopBase}><View style={styles.laptopNotch} /></View>
  </View>;
}

export function Phone({ shot }: { shot: Screenshot }) {
  return <View style={styles.phone}><View style={styles.phoneScreen}><ScreenImage shot={shot} /></View></View>;
}

// A phone on a softly tinted panel, so a tall portrait screenshot sits comfortably beside text.
export function PhonePanel({ shot }: { shot: Screenshot }) {
  return <View style={styles.panel}>
    <View style={styles.panelPhone}><Phone shot={shot} /></View>
  </View>;
}

// The hero montage: the schedule on a laptop with a member's phone overlapping its corner.
export function HeroVisual({ laptop, phone }: { laptop: Screenshot; phone: Screenshot }) {
  return <View style={styles.montage}>
    <Laptop shot={laptop} />
    <View style={styles.montagePhone}><Phone shot={phone} /></View>
  </View>;
}

const styles = StyleSheet.create({
  fill: { width: '100%', height: '100%' },
  browser: { width: '100%', borderRadius: 12, borderWidth: 1, borderColor: colors.border, overflow: 'hidden', backgroundColor: colors.background, boxShadow: '0 16px 30px -18px rgba(0, 0, 0, 0.35)' },
  browserBar: { flexDirection: 'row', gap: 6, height: 28, paddingHorizontal: 12, alignItems: 'center', backgroundColor: '#eef2f0', borderBottomWidth: 1, borderBottomColor: colors.border },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: '#cdd5d1' },
  laptop: { width: '100%' },
  laptopLid: { backgroundColor: '#0e1a17', borderRadius: 14, paddingHorizontal: 8, paddingTop: 12, paddingBottom: 8, boxShadow: '0 18px 28px rgba(0, 0, 0, 0.45)' },
  laptopScreen: { borderRadius: 5, overflow: 'hidden' },
  laptopBase: { alignSelf: 'center', width: '108%', height: 12, backgroundColor: '#cbd3cf', borderBottomLeftRadius: 14, borderBottomRightRadius: 14, alignItems: 'center' },
  laptopNotch: { width: '16%', height: 5, backgroundColor: '#aab4af', borderBottomLeftRadius: 6, borderBottomRightRadius: 6 },
  phone: { width: '100%', backgroundColor: '#0e1a17', borderRadius: 22, padding: 5, boxShadow: '0 18px 28px rgba(0, 0, 0, 0.45)' },
  phoneScreen: { borderRadius: 17, overflow: 'hidden' },
  panel: { width: '100%', alignItems: 'center', borderRadius: 16, borderWidth: 1, borderColor: colors.border, paddingVertical: 32, paddingHorizontal: 24, backgroundColor: colors.surface, backgroundImage: 'linear-gradient(135deg, rgba(14, 128, 128, 0.10), rgba(160, 36, 140, 0.10))' },
  panelPhone: { width: '100%', maxWidth: 230 },
  montage: { width: '100%', paddingBottom: 28, paddingRight: 10 },
  montagePhone: { position: 'absolute', right: 0, bottom: 0, width: '23%' },
});
