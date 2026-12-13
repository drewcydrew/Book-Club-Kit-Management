import { useState } from 'react';
import { View } from 'react-native';
import { parseSynopsis } from '../domain/synopsis';
import { SynopsisText } from './synopsis-text';
import { Action } from './ui';

const collapsedLines = 4;
const averageCharacterWidth = 7;

// Shortens a long description. Text is only ever cut when the button that reveals the rest is shown.
export function CollapsibleSynopsis({ synopsis, titleName, open, onToggle }: { synopsis: string; titleName: string; open: boolean; onToggle: () => void }) {
  const [width, setWidth] = useState(0);
  const lines = width ? parseSynopsis(synopsis).reduce((total, paragraph) => {
    const characters = paragraph.reduce((count, run) => count + run.text.length, 0);
    return total + Math.ceil(characters * averageCharacterWidth / width);
  }, 0) : 0;
  const long = lines > collapsedLines;
  const label = open ? 'Show less' : 'Show full description';
  return <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={{ alignItems: 'flex-start' }}>
    <SynopsisText synopsis={synopsis} numberOfLines={(long || !width) && !open ? collapsedLines : undefined} />
    {long && <Action tone="quiet" title={label} accessibilityLabel={`${label} for ${titleName}`} expanded={open} onPress={onToggle} />}
  </View>;
}
