import { router } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Platform, View } from 'react-native';
import { memberVotes, priorityMatrix, titleDemand } from '../../domain/cycle-overview';
import { visiblePreferencesMatrix } from '../../domain/preferences-export';
import type { Cycle, Data } from '../../domain/model';
import { sortClubs } from '../../domain/club-list';
import { planStatusText, sortPlans } from '../../domain/plans';
import type { VotingStatus } from '../../domain/voting';
import { useHasRail } from '../../theme/layout';
import { useTheme } from '../../theme/theme-provider';
import { clubCount, ClubFilter } from '../club-filter';
import { ClubPickerButton, MemberPicker } from '../member-picker';
import { MenuButton, OverflowMenu, type MenuItem } from '../menu';
import { PreferencesExportActions } from '../preferences-export';
import { PriorityGridView } from '../priority-grid';
import { NativePriorityGridView } from '../priority-grid-native';
import { nextSort, rankTint, usePriorityGrid, type GridSort } from '../priority-grid-shared';
import { Text } from '../text';
import { TitleDetails } from '../title-details';
import { SearchInput, Segmented, StatusChip, Toolbar, ToolButton } from '../toolbar';
import { Note } from '../ui';
import { PanelSection, WorkspacePage, type PagePanel } from '../workspace-page';
import { ClubPreferences } from './club-view';
import { MemberBallotView } from './member-view';
import { planProgress, ProgressTable } from './progress';

type View_ = 'all' | 'progress' | 'club' | 'member';
type Panel = 'clubs' | 'demand' | 'export' | 'help';
const views = [{ value: 'all', title: 'All clubs' }, { value: 'progress', title: 'Progress' }, { value: 'club', title: 'One club' }, { value: 'member', title: 'One member' }] as const;
const noSort: GridSort = { club: null, title: null };

// Staff review a plan's preferences: every club side by side, how far each has got, one club, or one member.
export function StaffPreferences({ data, cycle, voting, onCycle }: { data: Data; cycle: Cycle; voting: VotingStatus; onCycle: (cycleId: string) => void }) {
  const hasRail = useHasRail();
  const { colors } = useTheme();
  const [view, setView] = useState<View_>('all');
  const [clubId, setClubId] = useState<string | null>(null);
  const [personId, setPersonId] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [filterIds, setFilterIds] = useState<string[] | null>(null);
  const [hiddenTitleIds, setHiddenTitleIds] = useState<string[]>([]);
  const [sort, setSort] = useState<GridSort>(noSort);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [noVotesOnly, setNoVotesOnly] = useState(false);

  const clubs = useMemo(() => sortClubs(data.clubs, 'az'), [data.clubs]);
  const shownClubIds = useMemo(() => clubs.filter((club) => !filterIds || filterIds.includes(club.id)).map((club) => club.id), [clubs, filterIds]);
  const matrix = useMemo(() => priorityMatrix(data, cycle, shownClubIds, data.assignments), [data, cycle, shownClubIds]);
  const clubsById = useMemo(() => new Map(data.clubs.map((club) => [club.id, club])), [data.clubs]);
  const titlesById = useMemo(() => new Map(data.titles.map((title) => [title.id, title])), [data.titles]);
  const clubNameFor = useCallback((id: string) => clubsById.get(id)?.name ?? 'Unknown club', [clubsById]);
  const titleFor = useCallback((id: string) => titlesById.get(id), [titlesById]);
  const { activeClub, activeTitle } = usePriorityGrid(matrix, hiddenTitleIds, sort);

  const progress = useMemo(() => view === 'progress' ? planProgress(data, cycle) : [], [view, data, cycle]);
  const noVotes = progress.filter((row) => row.ranking === 'No votes').length;
  const progressRows = progress.filter((row) => (!noVotesOnly || row.ranking === 'No votes') && row.club.name.toLowerCase().includes(query.trim().toLowerCase()));

  const club = clubs.find((item) => item.id === clubId);
  const person = data.people.find((item) => item.id === personId);
  // A member has separate choices for each of their clubs.
  const personClubs = person ? clubs.filter((item) => data.memberships.some((membership) => membership.personId === person.id && membership.clubId === item.id)) : [];
  const personClub = personClubs.find((item) => item.id === clubId)
    ?? personClubs.find((item) => memberVotes(data.memberships, data.ballots, cycle.id, item.id).some((vote) => vote.personId === personId && vote.voted)) ?? personClubs[0];

  const openClub = useCallback((id: string) => { setClubId(id); setView('club'); setPanel(null); }, []);
  const clubActions = useCallback((id: string): MenuItem[] => [
    { title: 'View this club', icon: 'chevronRight', onPress: () => openClub(id) },
    { title: 'Sort titles by its ranking', detail: 'Again to reverse', onPress: () => setSort((current) => ({ ...current, club: nextSort(current.club, id) })) },
    { title: 'Hide club', onPress: () => setFilterIds(shownClubIds.filter((item) => item !== id)) },
  ], [openClub, shownClubIds]);
  const titleActions = useCallback((id: string): MenuItem[] => [
    { title: 'View title details', icon: 'chevronRight', disabled: !titlesById.has(id), onPress: () => setDetailId(id) },
    { title: 'Sort clubs by their ranking', detail: 'Again to reverse', onPress: () => setSort((current) => ({ ...current, title: nextSort(current.title, id) })) },
    { title: 'Hide title', onPress: () => setHiddenTitleIds((ids) => [...ids, id]) },
  ], [titlesById]);

  const toggle = (next: Panel) => setPanel(panel === next ? null : next);
  const changeView = (next: View_) => { setView(next); setPanel(null); };
  const onClose = () => setPanel(null);
  const pagePanel: PagePanel | null = panel === 'clubs' ? { key: panel, title: 'Clubs', onClose, content: <ClubFilter clubs={clubs} selectedIds={shownClubIds} onChange={setFilterIds} /> }
    : panel === 'demand' ? { key: panel, title: 'Title demand', onClose, content: <Demand data={data} cycleId={cycle.id} clubIds={shownClubIds} /> }
      : panel === 'export' ? { key: panel, title: 'Export', onClose, content: <PreferencesExportActions data={data} cycle={cycle} matrix={visiblePreferencesMatrix(matrix, hiddenTitleIds, activeClub, activeTitle)} /> }
        : panel === 'help' ? { key: panel, title: 'How this works', onClose, content: <PreferencesHelp voting={voting} /> }
          : null;

  const Grid = Platform.OS === 'web' ? PriorityGridView : NativePriorityGridView;
  const problem = !clubs.length ? 'No clubs exist yet.' : !shownClubIds.length ? 'Every club is hidden. Choose some in Clubs.'
    : !matrix.rows.length ? 'No preferences or scheduled titles for these clubs yet.' : matrix.rows.every((row) => hiddenTitleIds.includes(row.titleId)) ? 'Every title is hidden.' : '';

  return <WorkspacePage title="Preferences" scroll={view === 'club' || view === 'member'} panel={pagePanel}
    context={<>
      <MenuButton title={cycle.name} label="Plan" items={[
        ...sortPlans(data.cycles).map((item) => ({ title: item.name, detail: planStatusText(item), selected: item.id === cycle.id, onPress: () => { setSort(noSort); setHiddenTitleIds([]); onCycle(item.id); } })),
        { title: 'Manage plans', icon: 'admin' as const, detail: 'Open or close voting, change the deadline', onPress: () => router.navigate('/admin') },
      ]} />
      <StatusChip tone={voting.open ? 'info' : 'neutral'}>{voting.label}</StatusChip>
    </>}
    actions={<OverflowMenu label="Preferences actions" items={[
      { title: 'Export', icon: 'download', detail: 'CSV, PDF or HTML', onPress: () => { setView('all'); setPanel('export'); } },
      { title: 'How this works', icon: 'help', onPress: () => setPanel('help') },
    ]} />}
    toolbar={<Toolbar>
      <Segmented label="Preferences view" options={views} value={view} onChange={changeView} />
      {view === 'all' && <>
        <ToolButton title="Clubs" icon="filter" count={clubCount(shownClubIds.length, clubs.length)} active={shownClubIds.length !== clubs.length} open={panel === 'clubs'} onPress={() => toggle('clubs')} />
        <ToolButton title="Title demand" open={panel === 'demand'} onPress={() => toggle('demand')} />
        {(activeClub || activeTitle) && <ToolButton title="Reset sorting" icon="close" onPress={() => setSort(noSort)} />}
        {hiddenTitleIds.length > 0 && <ToolButton title="Show hidden titles" count={hiddenTitleIds.length} active onPress={() => setHiddenTitleIds([])} />}
        {hasRail && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginLeft: 'auto' }}>
          {([['1–3', 1], ['4–6', 4], ['7+', 7]] as const).map(([label, rank]) => {
            const tint = rankTint(colors, rank);
            return <View key={label} style={[tint.box, { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 }]}><Text style={[tint.text, { fontSize: 12, lineHeight: 16, fontWeight: '700' }]}>{label}</Text></View>;
          })}
          <Text style={{ fontSize: 12, lineHeight: 16, color: colors.muted }}>Club rank</Text>
        </View>}
      </>}
      {view === 'progress' && <>
        <SearchInput label="Find a club" placeholder="Find a club" value={query} onChangeText={setQuery} />
        {(noVotes > 0 || noVotesOnly) && <ToolButton title="No votes" count={noVotes} active={noVotesOnly} onPress={() => setNoVotesOnly(!noVotesOnly)} />}
      </>}
      {view === 'club' && <ClubPickerButton clubs={clubs} clubId={club?.id ?? null} onChange={setClubId} />}
      {view === 'member' && <>
        <MemberPicker data={data} personId={personId} onChange={(id) => { setPersonId(id); setClubId(null); }} />
        {personClub && (personClubs.length > 1
          ? <MenuButton title={personClub.name} label="Club" items={personClubs.map((item) => ({ title: item.name, selected: item.id === personClub.id, onPress: () => setClubId(item.id) }))} />
          : <ToolButton title={personClub.name} label={`View ${personClub.name}`} onPress={() => openClub(personClub.id)} />)}
      </>}
    </Toolbar>}>
    {view === 'all' ? problem ? <Note>{problem}</Note>
      : <Grid matrix={matrix} clubNameFor={clubNameFor} titleFor={titleFor} hiddenTitleIds={hiddenTitleIds} sort={sort} clubActions={clubActions} titleActions={titleActions} />
      : view === 'progress' ? <ProgressTable rows={progressRows} onSelect={openClub} empty={progress.length ? 'No clubs match.' : 'No clubs yet.'} />
      : view === 'club' ? club ? <ClubPreferences data={data} cycle={cycle} club={club} onTitle={setDetailId} onMember={(id) => { setPersonId(id); setView('member'); }} /> : <Note>Choose a club to see its ranking and who has voted.</Note>
        : person && personClub ? <MemberBallotView data={data} cycle={cycle} club={personClub} person={person} onTitle={setDetailId} /> : <Note>Choose a member to see their ranking, and the titles they won&apos;t read or have already read.</Note>}
    {detailId && titlesById.has(detailId) && <TitleDetails title={titlesById.get(detailId)!} labels={data.kitLabels} onClose={() => setDetailId(null)} />}
  </WorkspacePage>;
}

// How many clubs want each title, against the kits there are to lend.
function Demand({ data, cycleId, clubIds }: { data: Data; cycleId: string; clubIds: string[] }) {
  const { colors } = useTheme();
  const demand = titleDemand(data, cycleId, clubIds);
  const rows = data.titles.flatMap((title) => demand.has(title.id)
    ? [{ title, clubs: demand.get(title.id) ?? 0, kits: data.kits.filter((kit) => kit.titleId === title.id).length }] : [])
    .sort((a, b) => b.clubs - a.clubs || a.title.name.localeCompare(b.title.name));
  return <>
    <Note>Shown clubs with at least one member who chose the title.</Note>
    {rows.length === 0 && <Note>{clubIds.length ? 'No titles chosen by these clubs yet.' : 'Select clubs to see title demand.'}</Note>}
    <View>{rows.map(({ title, clubs, kits }) => <View key={title.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border }}>
      <Text numberOfLines={2} style={{ flex: 1, fontSize: 14, lineHeight: 19 }}>{title.name}</Text>
      <Text style={{ fontSize: 13, lineHeight: 18, color: kits ? colors.muted : colors.warningText }}>{`${clubs} ${clubs === 1 ? 'club' : 'clubs'} · ${kits} ${kits === 1 ? 'kit' : 'kits'}`}</Text>
    </View>)}</View>
  </>;
}

function PreferencesHelp({ voting }: { voting: VotingStatus }) {
  return <>
    <PanelSection title="Voting"><Note>{`${voting.label}. ${voting.detail}`}</Note></PanelSection>
    <PanelSection title="Reading the grid">
      <Note>Each number is the club&apos;s rank for that title. A month below it means the title is scheduled then. Select a club or title name to open it, sort by it or hide it.</Note>
      <Note>Sorting always leaves unranked entries last.</Note>
    </PanelSection>
    <PanelSection title="How clubs are ranked">
      <Note>A club&apos;s finalized order is used where there is one. Otherwise its members&apos; rankings are combined. Titles the club has already read are left out.</Note>
    </PanelSection>
  </>;
}
