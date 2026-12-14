import { Pressable, View } from 'react-native';
import type { DraftMode } from '../../domain/logic';
import { makeStyles } from '../../theme/make-styles';
import { radius } from '../../theme/tokens';
import { Message } from '../message';
import { Text } from '../text';
import { Action, Note } from '../ui';
import { PanelSection } from '../workspace-page';

const strategies: { mode: DraftMode; title: string; text: string }[] = [
  { mode: 'clubs', title: 'Prioritise clubs', text: 'Fill meetings, then improve the lowest club fairness scores.' },
  { mode: 'utilisation', title: 'Prioritise utilisation', text: 'Fill meetings, then use fewer kits, favour popular titles and consider fairness.' },
];

type Props = {
  mode: DraftMode; onMode: (mode: DraftMode) => void; locked: boolean;
  shownCount: number; totalCount: number; onChangeClubs: () => void;
  missingClubs: boolean; unassigned: number; hasDraft: boolean; provisional: boolean;
  problems: readonly string[];
  generateDisabled: boolean; onGenerate: () => void;
  reconcileDisabled: boolean; onReconcile: () => void;
  onHelp: () => void;
};

export function GeneratePanel({ mode, onMode, locked, shownCount, totalCount, onChangeClubs, missingClubs, unassigned, hasDraft, provisional, problems, generateDisabled, onGenerate, reconcileDisabled, onReconcile, onHelp }: Props) {
  const styles = useStyles();
  return <>
    {problems.length > 0 && <PanelSection title={`Could not be assigned (${problems.length})`}>
      {problems.map((problem, index) => <Message key={`${problem}-${index}`}>{problem}</Message>)}
    </PanelSection>}
    <PanelSection title="Clubs">
      <View style={styles.scope}>
        <Text style={styles.scopeText}>{`Includes ${shownCount} of ${totalCount} clubs`}</Text>
        <Action title="Change" accessibilityLabel="Change which clubs are included" onPress={onChangeClubs} />
      </View>
      <Note>{shownCount === 0 ? 'Show at least one club before generating a schedule.' : 'Hidden clubs keep their meetings and assignments.'}</Note>
      {missingClubs && <Message>Some meetings or assignments reference unavailable clubs. Refresh the schedule before generating.</Message>}
    </PanelSection>
    <PanelSection title="Strategy">
      {strategies.map((strategy) => {
        const selected = strategy.mode === mode;
        return <Pressable key={strategy.mode} accessibilityRole="radio" accessibilityState={{ checked: selected, disabled: locked }} disabled={locked}
          accessibilityLabel={`${strategy.title}. ${strategy.text}`} onPress={() => onMode(strategy.mode)} style={[styles.choice, selected && styles.choiceSelected, locked && styles.dim]}>
          <View style={[styles.dot, selected && styles.dotSelected]} />
          <View style={styles.choiceText}><Text style={styles.choiceTitle}>{strategy.title}</Text><Note>{strategy.text}</Note></View>
        </Pressable>;
      })}
    </PanelSection>
    <PanelSection>
      <Action tone="primary" title={hasDraft ? 'Regenerate in draft' : 'Generate'} disabled={generateDisabled} onPress={onGenerate} />
      <Note>{`${unassigned > 0 ? `${unassigned} ${unassigned === 1 ? 'meeting is' : 'meetings are'} unassigned now. ` : ''}Replaces the included clubs' unlocked meetings. You confirm first, and members see nothing until you publish.`}</Note>
      {provisional && <Note>Existing assignments may be provisional. Picked-up kits or reading history can prevent drafting or publication.</Note>}
    </PanelSection>
    <PanelSection title="Only fix the dates">
      <Action title="Reconcile to rules" disabled={reconcileDisabled} onPress={onReconcile} />
      <Note>Re-dates meetings to each club&apos;s current meeting rule. Books and kits stay the same.</Note>
    </PanelSection>
    <Action tone="quiet" title="How generation works" onPress={onHelp} />
  </>;
}

const useStyles = makeStyles((colors) => ({
  scope: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  scopeText: { fontWeight: '600', flexShrink: 1 },
  choice: { flexDirection: 'row', gap: 10, padding: 12, borderWidth: 1, borderColor: colors.border, borderRadius: radius.control },
  choiceSelected: { borderColor: colors.primaryText, backgroundColor: colors.primarySoft },
  dim: { opacity: 0.5 },
  choiceText: { flex: 1, gap: 2 },
  choiceTitle: { fontWeight: '600' },
  dot: { width: 16, height: 16, marginTop: 2, borderRadius: 8, borderWidth: 1, borderColor: colors.controlBorder, backgroundColor: colors.surface },
  dotSelected: { borderWidth: 5, borderColor: colors.primaryText },
}));
