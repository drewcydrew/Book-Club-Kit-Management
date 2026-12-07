import { Asset } from 'expo-asset';
import React, { useEffect, useRef, useState } from 'react';
import { Image, Pressable, StyleSheet } from 'react-native';
import type { LoopVideoSource, Screenshot } from './content';
import { Icon } from './icons';
import { colors, focusRing } from './theme';

// A silent looping demonstration. It starts when scrolled into view and pauses when scrolled away, and it never
// autoplays for people who prefer reduced motion. A visible control lets anyone pause it (WCAG 2.2.2).
export function LoopVideo({ shot, video }: { shot: Screenshot; video: LoopVideoSource }) {
  const frame = useRef<HTMLDivElement>(null);
  const player = useRef<HTMLVideoElement>(null);
  const [reduced, setReduced] = useState(false);
  const [visible, setVisible] = useState(false);
  const [choice, setChoice] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const wantsPlay = choice ?? !reduced;
  // expo-asset resolves a bundled file to its served URL; react-native-web has no Image.resolveAssetSource.
  const poster = Asset.fromModule(shot.source as number).uri;

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    const element = frame.current;
    if (!element || typeof IntersectionObserver === 'undefined') { setVisible(true); return; }
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.35 });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const element = player.current;
    if (!element || failed) return;
    if (wantsPlay && visible) {
      element.muted = true;
      void element.play().catch(() => setChoice(false));
    } else element.pause();
  }, [wantsPlay, visible, failed]);

  return <div ref={frame} style={{ position: 'relative', width: '100%', aspectRatio: `${shot.width} / ${shot.height}`, backgroundColor: colors.surface }}>
    {failed
      ? <Image source={shot.source} accessibilityLabel={shot.alt} resizeMode="cover" style={styles.fill} />
      : <video ref={player} muted loop playsInline preload="metadata" poster={poster} aria-label={shot.alt} disablePictureInPicture
        style={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover' }}>
        <source src={video.webm} type='video/webm; codecs="vp9"' />
        {/* When no source can play, only the last <source> reports an error; the video element itself stays silent. */}
        <source src={video.mp4} type="video/mp4" onError={() => setFailed(true)} />
      </video>}
    {!failed && <Pressable accessibilityRole="button" accessibilityLabel={wantsPlay ? 'Pause video' : 'Play video'} accessibilityState={{ selected: wantsPlay }}
      onPress={() => setChoice(!wantsPlay)} onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)}
      onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      style={StyleSheet.flatten([styles.control, hovered && styles.controlHover, focused && focusRing])}>
      <Icon name={wantsPlay ? 'pause' : 'play'} size={18} color="#ffffff" filled />
    </Pressable>}
  </div>;
}

const styles = StyleSheet.create({
  fill: { width: '100%', height: '100%' },
  control: { position: 'absolute', left: 14, bottom: 14, width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(8, 28, 32, 0.74)', borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.55)' },
  controlHover: { backgroundColor: 'rgba(8, 28, 32, 0.92)' },
});
