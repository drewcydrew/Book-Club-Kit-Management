import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { formatDay, formatMonth } from '../domain/assignment-issue';
import { relativeDay, today as currentDay } from '../domain/dates';
import { memberAgenda, weekdayName, type AssignedMeeting, type ClubAgenda, type PickupState } from '../domain/member-agenda';
import type { Club, Title } from '../domain/model';
import { useStore } from '../state/store';
import { makeStyles } from '../theme/make-styles';
import { useTheme } from '../theme/theme-provider';
import { radius } from '../theme/tokens';
import { Text } from './text';
import { TitleCover } from './title-cover';
import { TitleDetails } from './title-details';
import { StatusChip } from './toolbar';
import { Card, Label, Note } from './ui';

// The year only matters when it is not this one.
const longDay = (day: string, today: string) => `${weekdayName(day)} ${day.slice(0, 4) === today.slice(0, 4) ? formatDay(day).slice(0, -5) : formatDay(day)}`;

// What the member has coming up: meetings to attend, and books to collect and return.
export function MemberAgenda() {
  const styles = useStyles();
  const { data } = useStore();
  const [openTitle, setOpenTitle] = useState<Title | null>(null);
  const today = currentDay();
  const joined = new Set(data.memberships.filter((membership) => membership.personId === data.selectedPersonId).map((membership) => membership.clubId));
  const clubs = new Map(data.clubs.filter((club) => joined.has(club.id)).map((club) => [club.id, club]));
  if (clubs.size === 0) return null; // "Your clubs" below says how to join one.
  const titles = new Map(data.titles.map((title) => [title.id, title]));
  const titleIds = new Map(data.kits.map((kit) => [kit.id, kit.titleId]));
  const titleFor = (kitId: string) => titles.get(titleIds.get(kitId) ?? '');
  const agendas = memberAgenda(data, [...clubs.keys()], today);
  const active = agendas.filter((agenda) => agenda.next || agenda.returns.length);
  const quiet = agendas.filter((agenda) => !agenda.next && !agenda.returns.length).map((agenda) => clubs.get(agenda.clubId)!.name);
  return <>
    {openTitle && <TitleDetails title={openTitle} labels={data.kitLabels} onClose={() => setOpenTitle(null)} />}
    {active.length > 0 && <View style={styles.grid}>
      {active.map((agenda) => <ClubCard key={agenda.clubId} agenda={agenda} club={clubs.get(agenda.clubId)!} today={today} titleFor={titleFor} onOpen={setOpenTitle} />)}
    </View>}
    {active.length === 0 ? <Card><Label>Nothing coming up</Label><Note>Your next meeting, pickup and return dates appear here once the library publishes a schedule.</Note></Card>
      : quiet.length > 0 && <Note>Nothing scheduled yet for {quiet.join(', ')}.</Note>}
  </>;
}

type Shared = { today: string; titleFor: (kitId: string) => Title | undefined; onOpen: (title: Title) => void };

function ClubCard({ agenda, club, ...shared }: { agenda: ClubAgenda; club: Club } & Shared) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { next, pickup, returns, following } = agenda;
  const { today } = shared;
  const delivery = club.pickup === 'delivery';
  const book = next?.assignment;
  const title = book && shared.titleFor(book.kitId);
  const when = next ? next.date ? longDay(next.date, today) : `${formatMonth(next.month)}, date not set` : '';
  const name = book ? title?.name ?? 'Unavailable title' : 'No book assigned yet';
  const pickupLabel = delivery ? 'Delivery' : 'Pick up';
  return <View style={styles.card}>
    <View style={styles.header}>
      <Text accessibilityRole="header" numberOfLines={2} style={styles.club}>{club.name}</Text>
      {pickup === 'collected' ? <StatusChip tone="success">{delivery ? 'Delivered' : 'Picked up'}</StatusChip>
        : pickup === 'ready' && !delivery ? <StatusChip tone="warning">Ready to pick up</StatusChip> : null}
    </View>
    {returns.map(({ meeting, late }) => <BookRow key={meeting.key} {...shared} meeting={meeting} late={late} label="Return" color={colors.markerDue}
      date={`${late ? 'Was due' : 'By'} ${longDay(meeting.assignment.due, today)} · ${relativeDay(meeting.assignment.due, today)}`} />)}
    {next ? <BookButton title={title} onOpen={shared.onOpen}
      label={[`${club.name}, next meeting ${when}${next.date ? `, ${relativeDay(next.date, today)}` : ''}`, name, title?.author,
        book && `${pickupLabel} from ${longDay(book.ready, today)}`, book && `Return by ${longDay(book.due, today)}`].filter(Boolean).join('. ')} style={styles.next}>
      {book && <Cover title={title} large />}
      <View style={styles.text}>
        <Text style={styles.label}>Next meeting</Text>
        <Text style={styles.when}>{when}{next.date ? <Text style={styles.relative}>{` · ${relativeDay(next.date, today)}`}</Text> : null}</Text>
        <Text numberOfLines={2} style={book ? styles.title : styles.muted}>{name}</Text>
        {title?.author ? <Text numberOfLines={1} style={styles.muted}>{title.author}</Text> : null}
        {book && <View style={styles.facts}>
          <Fact color={colors.markerReady} label={pickupLabel} value={`From ${longDay(book.ready, today)}${pickup === 'upcoming' ? ` · ${relativeDay(book.ready, today)}` : ''}`} />
          <Fact color={colors.markerDue} label="Return" value={`By ${longDay(book.due, today)}`} />
        </View>}
      </View>
    </BookButton> : <Note>No more meetings are scheduled.</Note>}
    {following && <BookRow {...shared} meeting={following.meeting} color={colors.markerReady}
      label={delivery ? 'Next delivery' : 'Next pickup'} date={nextPickup(following.meeting, following.pickup, today)} />}
  </View>;
}

function nextPickup(meeting: AssignedMeeting, state: PickupState, today: string): string {
  if (state === 'collected') return `Collected, for ${longDay(meeting.assignment.meeting, today)}`;
  return `From ${longDay(meeting.assignment.ready, today)} · ${state === 'ready' ? 'ready now' : relativeDay(meeting.assignment.ready, today)}`;
}

// Opens the book's details when they are available.
function BookButton({ title, label, onOpen, style, children }: { title: Title | undefined; label: string; onOpen: (title: Title) => void; style: object; children: React.ReactNode }) {
  const styles = useStyles();
  const [hovered, setHovered] = useState(false);
  if (!title) return <View accessible accessibilityLabel={label} style={style}>{children}</View>;
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint="Opens the book's details" onPress={() => onOpen(title)}
    onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)} style={[style, hovered && styles.hovered]}>{children}</Pressable>;
}

function BookRow({ meeting, label, date, color, late = false, titleFor, onOpen }: { meeting: AssignedMeeting; label: string; date: string; color: string; late?: boolean } & Shared) {
  const styles = useStyles();
  const title = titleFor(meeting.assignment.kitId);
  const name = title?.name ?? 'Unavailable title';
  return <BookButton title={title} label={`${label}: ${name}. ${date}`} onOpen={onOpen} style={styles.row}>
    <Cover title={title} />
    <View style={styles.text}>
      <View style={styles.fact}><View style={[styles.dot, { backgroundColor: color }]} /><Text style={styles.label}>{label}</Text></View>
      <Text numberOfLines={1} style={styles.rowTitle}>{name}</Text>
      <Text style={late ? styles.late : styles.muted}>{date}</Text>
    </View>
  </BookButton>;
}

function Fact({ color, label, value }: { color: string; label: string; value: string }) {
  const styles = useStyles();
  return <View style={styles.fact}>
    <View style={[styles.dot, { backgroundColor: color }]} />
    <Text style={styles.factLabel}>{label}</Text>
    <Text style={styles.factValue}>{value}</Text>
  </View>;
}

function Cover({ title, large = false }: { title: Title | undefined; large?: boolean }) {
  const styles = useStyles();
  return <View style={[styles.cover, large && styles.largeCover]}>
    {title && (title.coverUrl || title.isbn.trim()) ? <TitleCover coverUrl={title.coverUrl} isbn={title.isbn} style={styles.image} /> : <Text style={styles.noCover}>No cover</Text>}
  </View>;
}

const useStyles = makeStyles((colors) => ({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  card: { flexGrow: 1, flexShrink: 1, flexBasis: 400, minWidth: 0, gap: 12, padding: 16, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, boxShadow: colors.shadowCard },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, minHeight: 24 },
  club: { flexShrink: 1, fontSize: 16, lineHeight: 21, fontWeight: '700' },
  next: { flexDirection: 'row', gap: 16, margin: -6, padding: 6, borderRadius: radius.control },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: radius.control, backgroundColor: colors.sunken },
  hovered: { backgroundColor: colors.hover },
  text: { flex: 1, minWidth: 0 },
  label: { fontSize: 12, lineHeight: 17, fontWeight: '700', color: colors.muted },
  when: { fontSize: 18, lineHeight: 25, fontWeight: '700' },
  relative: { fontSize: 14, fontWeight: '500', color: colors.primaryText },
  title: { marginTop: 6, fontSize: 15, lineHeight: 20, fontWeight: '600' },
  rowTitle: { fontSize: 14, lineHeight: 19, fontWeight: '600' },
  muted: { fontSize: 13, lineHeight: 18, color: colors.muted },
  late: { fontSize: 13, lineHeight: 18, fontWeight: '600', color: colors.dangerText },
  facts: { marginTop: 10, gap: 4 },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  factLabel: { width: 54, fontSize: 13, lineHeight: 18, color: colors.muted },
  factValue: { flex: 1, fontSize: 13, lineHeight: 18, fontWeight: '500' },
  cover: { width: 40, height: 60, borderRadius: radius.small, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.coverBackground },
  largeCover: { width: 96, height: 144, borderRadius: radius.media },
  image: { width: '100%', height: '100%', marginRight: 0, borderRadius: 0 },
  noCover: { fontSize: 10, lineHeight: 13, textAlign: 'center', color: colors.muted },
}));
