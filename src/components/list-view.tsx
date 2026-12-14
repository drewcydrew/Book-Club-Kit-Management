import { useStoredChoice } from '../state/stored-choice';
import { Segmented } from './toolbar';

export type ListView = 'list' | 'gallery';
const views = ['list', 'gallery'] as const;

// Each page remembers its own choice on this device.
export function useListView(page: 'catalog' | 'clubs') {
  return useStoredChoice<ListView>(`${page}-view`, views, 'list');
}

export function ListViewSwitch({ value, onChange }: { value: ListView; onChange: (value: ListView) => void }) {
  return <Segmented label="View" options={[{ value: 'list', title: 'List' }, { value: 'gallery', title: 'Gallery' }]} value={value} onChange={onChange} />;
}

// How many cards at least `minimum` wide fit side by side. Phones always get two covers.
export function cardColumns(width: number, minimum: number, fewest = 1): number {
  return Math.max(fewest, Math.floor(width / minimum));
}
