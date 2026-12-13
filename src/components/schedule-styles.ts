import { makeStyles } from '../theme/make-styles';
import { dialogPanel } from '../theme/dialog';

export const useScheduleStyles = makeStyles((colors) => ({
  modalBackdrop: { flex: 1, backgroundColor: colors.backdrop, alignItems: 'center', justifyContent: 'center', padding: 16 },
  modalDialog: { ...dialogPanel(colors), width: '100%', maxWidth: 650, flexShrink: 1, padding: 16, gap: 12 },
  modalHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  modalScroll: { flexShrink: 1 },
  columns: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, alignItems: 'flex-start' },
  column: { width: '32%' },
  singleColumn: { gap: 12 },
}));
