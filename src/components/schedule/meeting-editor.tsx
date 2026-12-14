import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatMonth } from '../../domain/assignment-issue';
import type { ScheduleEditor, useScheduleConfirmation } from '../schedule-confirmation';
import { useScheduleStyles } from '../schedule-styles';
import { Action, Label } from '../ui';

// The dialog for changing one meeting. Questions it raises are asked inside it.
export function MeetingEditor({ editor, confirmation, highlightFor }: {
  editor: ScheduleEditor; confirmation: ReturnType<typeof useScheduleConfirmation>;
  // Offers to highlight the meeting's title in the grid, with the number of clubs reading it.
  highlightFor: (titleId: string) => { count: number; run: () => void } | null;
}) {
  const styles = useScheduleStyles();
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { dialogPending, dialogTitle, closeLabel, pendingConfirmation, dialogContent } = confirmation;
  if (!editor.selectedSlotId) return null;
  const { workspace } = editor;
  const slot = workspace?.cycle.slots.find((item) => item.id === editor.selectedSlotId);
  const club = workspace?.base.clubs.find((item) => item.id === slot?.clubId)?.name;
  const assignment = workspace?.assignments.find((item) => item.slotId === editor.selectedSlotId);
  const titleId = workspace?.base.kits.find((kit) => kit.id === assignment?.kitId)?.titleId;
  const highlight = titleId ? highlightFor(titleId) : null;
  const clubs = highlight && `${highlight.count} ${highlight.count === 1 ? 'club' : 'clubs'}`;
  const month = slot ? formatMonth(slot.month) : '';
  const close = dialogPending ? editor.cancelAction : editor.requestCloseSlot;
  return <Modal transparent visible onRequestClose={close} accessibilityLabel={dialogPending ? dialogTitle : `Edit ${club ?? 'club'} meeting, ${month}`}>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined} style={styles.modalBackdrop}>
      <Pressable accessibilityRole="button" accessibilityLabel={dialogPending ? closeLabel : 'Close meeting editor'} onPress={close} style={StyleSheet.absoluteFill} />
      <View accessibilityViewIsModal style={[styles.modalDialog, { maxHeight: Math.max(100, height - insets.top - insets.bottom - 32) }]}>
        {dialogPending ? dialogContent : <>
          <View style={styles.modalHeader}>
            <View style={{ flexShrink: 1 }}><Label>{club ?? 'Unavailable club'} · {month}</Label></View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {highlight && <Action title={`Highlight (${clubs})`} accessibilityLabel={`Highlight title across the schedule, assigned to ${clubs}`} onPress={() => { highlight.run(); editor.requestCloseSlot(); }} />}
              <Action title="Close" accessibilityLabel="Close editor" onPress={editor.requestCloseSlot} />
            </View>
          </View>
          {editor.pendingAction ? pendingConfirmation : editor.activePicker
            ? editor.renderSelectedSlot()
            : <ScrollView keyboardShouldPersistTaps="handled" style={styles.modalScroll}>{editor.renderSelectedSlot()}</ScrollView>}
        </>}
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}
