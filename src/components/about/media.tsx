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

// A finished video that already frames the app itself, so it only gets rounded corners and a shadow, not a second window.
// It is long enough to want scrubbing, so it has a player bar that appears on hover rather than a standing pause button.
export function VideoCard({ shot, video }: { shot: Screenshot; video: LoopVideoSource }) {
  return <View style={styles.videoCard}><LoopVideo shot={shot} video={video} controls="bar" /></View>;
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

const styles = StyleSheet.create({
  fill: { width: '100%', height: '100%' },
  browser: { width: '100%', borderRadius: 12, borderWidth: 1, borderColor: colors.border, overflow: 'hidden', backgroundColor: colors.background, boxShadow: '0 16px 30px -18px rgba(0, 0, 0, 0.35)' },
  videoCard: { width: '100%', borderRadius: 14, borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.28)', overflow: 'hidden', boxShadow: '0 22px 44px -20px rgba(0, 0, 0, 0.55)' },
  browserBar: { flexDirection: 'row', gap: 6, height: 28, paddingHorizontal: 12, alignItems: 'center', backgroundColor: '#eef2f0', borderBottomWidth: 1, borderBottomColor: colors.border },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: '#cdd5d1' },
  phone: { width: '100%', backgroundColor: '#0e1a17', borderRadius: 22, padding: 5, boxShadow: '0 18px 28px rgba(0, 0, 0, 0.45)' },
  phoneScreen: { borderRadius: 17, overflow: 'hidden' },
  panel: { width: '100%', alignItems: 'center', borderRadius: 16, borderWidth: 1, borderColor: colors.border, paddingVertical: 32, paddingHorizontal: 24, backgroundColor: colors.surface, backgroundImage: 'linear-gradient(135deg, rgba(14, 128, 128, 0.10), rgba(160, 36, 140, 0.10))' },
  panelPhone: { width: '100%', maxWidth: 230 },
});
