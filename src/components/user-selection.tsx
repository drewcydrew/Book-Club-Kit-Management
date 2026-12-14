import React, { useMemo } from 'react';
import type { PickerOption } from '../domain/search';
import { useSelection } from '../state/selection';
import { Message } from './message';
import { SearchPicker } from './search-picker';
import { Spinner } from './spinner';
import { Action, Actions, Note } from './ui';

const userGroups = [{ value: 'all', label: 'All users' }];

export function UserSelection({ disabled = false, onSelect }: { disabled?: boolean; onSelect: (personId: string) => void }) {
  const { people, person, loading, error, refreshUsers } = useSelection();
  const options = useMemo<PickerOption[]>(() => people.filter((value) => value.role === 'member')
    .map((value) => ({ id: value.id, label: value.name, detail: value.role, group: value.role })), [people]);
  const refresh = () => { void refreshUsers().catch(() => undefined); };
  const unavailable = disabled || loading || !!error;
  return <>
    <Note>Demo users have no password. Use fictional information only.</Note>
    {loading && <Spinner />}
    {error && <Message>{error}</Message>}
    {options.length > 5 ? <SearchPicker label="Demo user" options={options} selectedId={person?.id ?? ''} groups={userGroups} summary="Select a member" disabled={unavailable} onSelect={onSelect} />
      : options.length > 0 ? <Actions>{options.map((option) => <Action key={option.id} title={option.label} selected={person?.id === option.id} disabled={unavailable} onPress={() => onSelect(option.id)} />)}</Actions>
        : !loading && !error ? <Note>No demo members are available.</Note> : null}
    <Actions><Action title={error ? 'Retry loading users' : 'Refresh user list'} disabled={disabled || loading} onPress={refresh} /></Actions>
  </>;
}
