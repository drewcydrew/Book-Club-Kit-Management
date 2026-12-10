// Plain-language description of why a checkpoint was saved, for the History panel.
export function checkpointReason(checkpoint: { reason: string; label: string | null }): string {
  switch (checkpoint.reason) {
    case 'manual': return `Saved checkpoint: ${checkpoint.label ?? 'unnamed'}`;
    case 'before_save': return 'Before a save';
    case 'before_publish': return 'Before publishing';
    case 'before_reopen': return 'Before the cycle was reopened';
    case 'before_discard': return 'Before the schedule was cleared';
    case 'before_slot_edit': return 'Before meetings were edited on Cycles';
    case 'before_cycle_archive': return 'Before the cycle was archived';
    case 'before_cycle_delete': return 'Before the cycle was deleted';
    case 'before_club_archive': return `Before ${checkpoint.label ?? 'a club'} was archived`;
    case 'before_club_delete': return 'Before a club was deleted';
    case 'before_title_delete': return 'Before a title was deleted';
    default: return checkpoint.label ? `${checkpoint.reason.replace(/_/g, ' ')}: ${checkpoint.label}` : checkpoint.reason.replace(/_/g, ' ');
  }
}
