import React from 'react';
import { Image, StyleSheet, View } from 'react-native';
import type { LoopVideoSource, Screenshot } from './content';
import { colors } from './theme';

// The About page is a web page; native shows the poster still rather than playing video.
export function LoopVideo({ shot }: { shot: Screenshot; video: LoopVideoSource; controls?: 'toggle' | 'bar' }) {
  return <View style={{ width: '100%', aspectRatio: shot.width / shot.height, backgroundColor: colors.surface }}>
    <Image source={shot.source} accessibilityLabel={shot.alt} resizeMode="cover" style={styles.fill} />
  </View>;
}

const styles = StyleSheet.create({ fill: { width: '100%', height: '100%' } });
