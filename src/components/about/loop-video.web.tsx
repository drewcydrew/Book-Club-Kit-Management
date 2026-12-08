import { Asset } from 'expo-asset';
import React, { useEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, PointerEvent, RefObject } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import type { LoopVideoSource, Screenshot } from './content';
import { Icon } from './icons';
import { colors, focusRing, fonts } from './theme';

// How the viewer controls the video: a small round pause button that is always shown (the short feature loops), or a
// bar with play/pause, a scrubber and the time that appears while the pointer is over the video (the promo).
export type LoopVideoControls = 'toggle' | 'bar';

// How long the bar stays up after a tap on a touch screen, which has no hover.
const touchRevealMs = 3000;
// Arrow keys on the scrubber move this many seconds.
const seekStepSeconds = 5;

// A silent looping demonstration. It starts when scrolled into view and pauses when scrolled away, and it never
// autoplays for people who prefer reduced motion. A control lets anyone pause it (WCAG 2.2.2): the bar shows on
// hover, on a tap, whenever a control has keyboard focus and whenever the video is paused.
export function LoopVideo({ shot, video, controls = 'toggle' }: { shot: Screenshot; video: LoopVideoSource; controls?: LoopVideoControls }) {
  const frame = useRef<HTMLDivElement>(null);
  const player = useRef<HTMLVideoElement>(null);
  const [reduced, setReduced] = useState(false);
  const [visible, setVisible] = useState(false);
  const [choice, setChoice] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [pointerOver, setPointerOver] = useState(false);
  const [focusWithin, setFocusWithin] = useState(false);
  const [touchShown, setTouchShown] = useState(false);
  const [scrubbing, setScrubbing] = useState(false);
  const touchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lastPointer = useRef('mouse');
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
    if (wantsPlay && visible && !scrubbing) {
      element.muted = true;
      void element.play().catch(() => setChoice(false));
    } else element.pause();
  }, [wantsPlay, visible, failed, scrubbing]);

  useEffect(() => () => clearTimeout(touchTimer.current), []);

  const toggle = () => setChoice(!wantsPlay);
  const seekTo = (seconds: number) => { if (player.current) player.current.currentTime = seconds; };
  const revealForTouch = () => {
    setTouchShown(true);
    clearTimeout(touchTimer.current);
    touchTimer.current = setTimeout(() => setTouchShown(false), touchRevealMs);
  };
  const onPointerDown = (event: PointerEvent) => {
    lastPointer.current = event.pointerType;
    if (event.pointerType !== 'mouse') revealForTouch();
  };
  const barShown = pointerOver || focusWithin || touchShown || scrubbing || !wantsPlay;

  return <div ref={frame}
    onPointerEnter={(event) => { if (event.pointerType === 'mouse') setPointerOver(true); }}
    onPointerLeave={(event) => { if (event.pointerType === 'mouse') setPointerOver(false); }}
    onPointerDown={controls === 'bar' ? onPointerDown : undefined}
    onFocus={() => setFocusWithin(true)}
    onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocusWithin(false); }}
    style={{ position: 'relative', width: '100%', aspectRatio: `${shot.width} / ${shot.height}`, backgroundColor: colors.surface }}>
    {failed
      ? <Image source={shot.source} accessibilityLabel={shot.alt} resizeMode="cover" style={styles.fill} />
      : <video ref={player} muted loop playsInline preload="metadata" poster={poster} aria-label={shot.alt} disablePictureInPicture
        // A click on the picture plays or pauses, as in most players; a tap only brings up the bar.
        onClick={controls === 'bar' ? () => { if (lastPointer.current === 'mouse') toggle(); } : undefined}
        style={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover', cursor: controls === 'bar' ? 'pointer' : undefined }}>
        <source src={video.webm} type='video/webm; codecs="vp9"' />
        {/* When no source can play, only the last <source> reports an error; the video element itself stays silent. */}
        <source src={video.mp4} type="video/mp4" onError={() => setFailed(true)} />
      </video>}
    {!failed && controls === 'toggle' && <Pressable accessibilityRole="button" accessibilityLabel={wantsPlay ? 'Pause video' : 'Play video'} accessibilityState={{ selected: wantsPlay }}
      onPress={toggle} onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)}
      onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      style={StyleSheet.flatten([styles.control, hovered && styles.controlHover, focused && focusRing])}>
      <Icon name={wantsPlay ? 'pause' : 'play'} size={18} color="#ffffff" filled />
    </Pressable>}
    {!failed && controls === 'bar' && <ControlBar player={player} shown={barShown} playing={wantsPlay} onToggle={toggle} onSeek={seekTo} onScrub={setScrubbing} />}
  </div>;
}

// A mouse click also focuses a control, but only keyboard focus should draw the ring.
const keyboardFocus = (event: { target: unknown }) => (event.target as Element | null)?.matches?.(':focus-visible') ?? true;

function clock(seconds: number) {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

type ControlBarProps = { player: RefObject<HTMLVideoElement | null>; shown: boolean; playing: boolean; onToggle: () => void; onSeek: (seconds: number) => void; onScrub: (scrubbing: boolean) => void };

// Play/pause, a scrubber and the time over a soft scrim along the bottom of the video. It fades rather than unmounts,
// so a control keeps its focus, and it takes no clicks while hidden.
function ControlBar({ player, shown, playing, onToggle, onSeek, onScrub }: ControlBarProps) {
  const track = useRef<HTMLDivElement>(null);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buttonHovered, setButtonHovered] = useState(false);
  const [buttonFocused, setButtonFocused] = useState(false);
  const [sliderFocused, setSliderFocused] = useState(false);
  const [dragging, setDragging] = useState(false);

  // The video's own timeupdate fires only a few times a second, so the playhead follows it frame by frame while shown.
  useEffect(() => {
    const element = player.current;
    if (!element) return;
    const sync = () => { setTime(element.currentTime); if (Number.isFinite(element.duration)) setDuration(element.duration); };
    sync();
    element.addEventListener('loadedmetadata', sync);
    element.addEventListener('timeupdate', sync);
    let frameId = 0;
    const tick = () => { sync(); frameId = requestAnimationFrame(tick); };
    if (shown) frameId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frameId);
      element.removeEventListener('loadedmetadata', sync);
      element.removeEventListener('timeupdate', sync);
    };
  }, [player, shown]);

  const seek = (seconds: number) => {
    if (!duration) return;
    const target = Math.min(Math.max(seconds, 0), duration - 0.05);
    onSeek(target);
    setTime(target);
  };
  const seekToPointer = (clientX: number) => {
    const box = track.current?.getBoundingClientRect();
    if (box && box.width) seek(((clientX - box.left) / box.width) * duration);
  };
  const startDrag = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
    onScrub(true);
    seekToPointer(event.clientX);
  };
  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    event.currentTarget.releasePointerCapture(event.pointerId);
    setDragging(false);
    onScrub(false);
  };
  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowLeft: -seekStepSeconds, ArrowDown: -seekStepSeconds, ArrowRight: seekStepSeconds, ArrowUp: seekStepSeconds }[event.key];
    if (step) seek(time + step);
    else if (event.key === 'Home') seek(0);
    else if (event.key === 'End') seek(duration);
    else return;
    event.preventDefault();
  };

  const progress = duration ? Math.min(time / duration, 1) : 0;
  const bar: CSSProperties = {
    position: 'absolute', left: 0, right: 0, bottom: 0, display: 'flex', alignItems: 'center', gap: 12, padding: '28px 14px 12px',
    background: 'linear-gradient(to top, rgba(4, 18, 22, 0.78), rgba(4, 18, 22, 0.42) 55%, rgba(4, 18, 22, 0))',
    opacity: shown ? 1 : 0, transform: shown ? 'none' : 'translateY(6px)', transition: 'opacity 220ms ease, transform 220ms ease',
    pointerEvents: shown ? 'auto' : 'none',
  };
  const thumbSize = dragging || sliderFocused ? 14 : 12;

  return <div style={bar}>
    <Pressable accessibilityRole="button" accessibilityLabel={playing ? 'Pause video' : 'Play video'}
      onPress={onToggle} onHoverIn={() => setButtonHovered(true)} onHoverOut={() => setButtonHovered(false)}
      onFocus={(event) => setButtonFocused(keyboardFocus(event))} onBlur={() => setButtonFocused(false)}
      style={StyleSheet.flatten([styles.barButton, buttonHovered && styles.barButtonHover, buttonFocused && styles.barFocus])}>
      <Icon name={playing ? 'pause' : 'play'} size={18} color="#ffffff" filled />
    </Pressable>
    <div ref={track} role="slider" tabIndex={0} aria-label="Seek" aria-valuemin={0} aria-valuemax={Math.round(duration)}
      aria-valuenow={Math.round(time)} aria-valuetext={`${clock(time)} of ${clock(duration)}`}
      onPointerDown={startDrag} onPointerMove={(event) => { if (dragging) seekToPointer(event.clientX); }}
      onPointerUp={endDrag} onPointerCancel={endDrag} onKeyDown={onKey}
      onFocus={(event) => setSliderFocused(keyboardFocus(event))} onBlur={() => setSliderFocused(false)}
      // The visible rail is thin, but the whole 28px row takes the pointer, so it is easy to grab.
      style={{ position: 'relative', flex: 1, height: 28, cursor: 'pointer', touchAction: 'none', outline: 'none', borderRadius: 6, boxShadow: sliderFocused ? `0 0 0 2px ${colors.focus}` : undefined }}>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 12, height: 4, borderRadius: 2, backgroundColor: 'rgba(255, 255, 255, 0.3)' }} />
      <div style={{ position: 'absolute', left: 0, top: 12, height: 4, width: `${progress * 100}%`, borderRadius: 2, backgroundColor: '#ffffff' }} />
      <div style={{ position: 'absolute', top: 14 - thumbSize / 2, left: `calc(${progress * 100}% - ${thumbSize / 2}px)`, width: thumbSize, height: thumbSize, borderRadius: thumbSize / 2, backgroundColor: '#ffffff', boxShadow: '0 1px 4px rgba(0, 0, 0, 0.4)', transition: 'width 120ms ease, height 120ms ease, top 120ms ease' }} />
    </div>
    <View aria-hidden><Text style={styles.time}>{clock(time)} / {clock(duration)}</Text></View>
  </div>;
}

const styles = StyleSheet.create({
  fill: { width: '100%', height: '100%' },
  control: { position: 'absolute', left: 14, bottom: 14, width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(8, 28, 32, 0.74)', borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.55)' },
  controlHover: { backgroundColor: 'rgba(8, 28, 32, 0.92)' },
  barButton: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  barButtonHover: { backgroundColor: 'rgba(255, 255, 255, 0.16)' },
  barFocus: { ...focusRing, outlineOffset: 0 },
  time: { fontFamily: fonts.medium, fontSize: 13, color: '#ffffff', fontVariant: ['tabular-nums'], minWidth: 78, textAlign: 'right' },
});
