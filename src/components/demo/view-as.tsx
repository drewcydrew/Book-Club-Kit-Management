import React, { useEffect, useState } from 'react';
import { Modal } from 'react-native';
import { demoMembers } from '../../domain/demo-members';
import type { PickerOption } from '../../domain/search';
import { loadView } from '../../state/api';
import { combineData } from '../../state/local-data';
import { useSelection } from '../../state/selection';
import { DialogFrame } from '../dialog';
import { Message } from '../message';
import { useNavigationGuard } from '../navigation-guard';
import { SearchPickerPanel } from '../search-picker';
import { Spinner } from '../spinner';
import { Action, Actions, Label } from '../ui';

// Switches whose side of the demo is shown, once the page has no unsaved work.
export function useViewAs() {
  const { viewAs } = useSelection();
  const guard = useNavigationGuard();
  return (personId: string | null) => {
    const go = () => viewAs(personId);
    if (!guard.intercept(go)) go();
  };
}

const staffOption: PickerOption = { id: 'staff', label: 'Library staff', detail: 'Runs the clubs, kits and schedule', group: 'all' };

// Chooses whose side of the demo to see. Who has voted can have just changed, so the list is loaded each time it opens.
export function ViewAsPicker({ onClose }: { onClose: () => void }) {
  const { people, person, self } = useSelection();
  const switchTo = useViewAs();
  const [members, setMembers] = useState<PickerOption[] | null>(null);
  const [error, setError] = useState('');
  const selfId = self?.id;
  useEffect(() => {
    if (!selfId) return;
    const controller = new AbortController();
    void loadView(selfId, 'preferences', controller.signal).then((view) => setMembers(demoMembers(combineData({ version: 1, selectedPersonId: selfId }, { ...view, people }))),
      (reason: unknown) => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Unable to load the members.'); });
    return () => controller.abort();
  }, [people, selfId]);
  return <Modal transparent visible onRequestClose={onClose} accessibilityLabel="View the demo as">
    <DialogFrame maxWidth={520}>
      {members ? <SearchPickerPanel label="View the demo as" placeholder="Search by name or club" options={[staffOption, ...members]} groups={[]}
        selectedId={person?.id === selfId ? staffOption.id : person?.id ?? ''} closeOnSelect={false}
        onSelect={(id) => { onClose(); switchTo(id === staffOption.id ? null : id); }} onClose={onClose} />
        : <><Label>View the demo as</Label>{error ? <Message accessibilityRole="alert">{error}</Message> : <Spinner />}<Actions><Action title="Close" onPress={onClose} /></Actions></>}
    </DialogFrame>
  </Modal>;
}
