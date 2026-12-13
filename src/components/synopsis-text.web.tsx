import { parseSynopsis } from '../domain/synopsis';
import { fonts } from '../theme/fonts';
import { useTheme } from '../theme/theme-provider';


export function SynopsisText({ synopsis, numberOfLines }: { synopsis: string; numberOfLines?: number }) {
  const { colors } = useTheme();
  const paragraphs = parseSynopsis(synopsis);
  const clamp = numberOfLines ? { display: '-webkit-box', WebkitLineClamp: numberOfLines, WebkitBoxOrient: 'vertical' as const, overflow: 'hidden' } : undefined;
  return (
    <div style={{ color: colors.text, fontFamily: fonts.body, lineHeight: 1.6, ...clamp }}>
      {paragraphs.map((paragraph, index) => (
        <p key={index} style={{ margin: index > 0 ? '12px 0 0' : 0 }}>
          {paragraph.map((run, runIndex) => (run.bold ? <b key={runIndex} style={{ fontFamily: fonts.bold, fontWeight: 'normal' }}>{run.text}</b> : <span key={runIndex}>{run.text}</span>))}
        </p>
      ))}
    </div>
  );
}
