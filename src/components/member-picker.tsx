import { useMemo, useState } from 'react';
import { Modal, View } from 'react-native';
import type { Club, Data } from '../domain/model';
import type { PickerOption } from '../domain/search';
import { dialogPanel } from '../theme/dialog';
import { makeStyles } from '../theme/make-styles';
import { SearchPickerPanel } from './search-picker';
import { ToolButton } from './toolbar';

// Lets staff choose whose view to look at.
export function MemberPicker({ data, personId, onChange }: { data: Data; personId: string | null; onChange: (personId: string) => void }) {
  const options = useMemo(() => {
    const clubNames = new Map(data.clubs.map((club) => [club.id, club.name]));
    const clubsOf = new Map<string, string[]>();
    for (const membership of data.memberships) {
      const name = clubNames.get(membership.clubId);
      if (name) clubsOf.set(membership.personId, [...clubsOf.get(membership.personId) ?? [], name]);
    }
    return data.people.filter((person) => clubsOf.has(person.id))
      .map((person) => ({ id: person.id, label: person.name, detail: (clubsOf.get(person.id) ?? []).sort((a, b) => a.localeCompare(b)).join(', '), group: 'all' }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [data]);
  return <PickerButton noun="member" title="Members" placeholder="Search by name or club" options={options} selectedId={personId} onChange={onChange} />;
}

export function ClubPickerButton({ clubs, clubId, onChange }: { clubs: readonly Club[]; clubId: string | null; onChange: (clubId: string) => void }) {
  const options = useMemo(() => clubs.map((club) => ({ id: club.id, label: club.name, detail: club.branch, group: 'all' })).sort((a, b) => a.label.localeCompare(b.label)), [clubs]);
  return <PickerButton noun="club" title="Clubs" placeholder="Search by name or branch" options={options} selectedId={clubId} onChange={onChange} />;
}

function PickerButton({ noun, title, placeholder, options, selectedId, onChange }: {
  noun: string; title: string; placeholder: string; options: PickerOption[]; selectedId: string | null; onChange: (id: string) => void;
}) {
  const styles = useStyles();
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.id === selectedId);
  const choose = `Choose a ${noun}`;
  return <>
    <ToolButton title={selected?.label ?? choose} label={selected ? `${noun === 'club' ? 'Club' : 'Member'}: ${selected.label}. Change ${noun}` : choose} open={open} onPress={() => setOpen(true)} disabled={!options.length} />
    {open && <Modal transparent visible onRequestClose={() => setOpen(false)} accessibilityLabel={title}>
      <View style={styles.backdrop}><View style={styles.dialog}>
        <SearchPickerPanel label={title} options={options} selectedId={selectedId ?? ''} groups={[]} placeholder={placeholder} onSelect={onChange} onClose={() => setOpen(false)} />
      </View></View>
    </Modal>}
  </>;
}

const useStyles = makeStyles((colors) => ({
  backdrop: { flex: 1, backgroundColor: colors.backdrop, alignItems: 'center', justifyContent: 'center', padding: 16 },
  dialog: { width: '100%', maxWidth: 520, maxHeight: '85%', ...dialogPanel(colors), padding: 20, gap: 12 },
}));
