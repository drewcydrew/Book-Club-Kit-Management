import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Platform, ScrollView, type TextStyle } from 'react-native';
import { ClubPicker } from '../components/club-picker';
import { MemberSchedule, memberViews, type MemberView } from '../components/member-schedule';
import { OverviewExport } from '../components/overview-export';
import { Segmented, Toolbar, ToolButton } from '../components/toolbar';
import { Action, Note, useUiStyles } from '../components/ui';
import { WorkspacePage, type PagePanel } from '../components/workspace-page';
import { cadenceLabel } from '../domain/cadence';
import { memberScheduleMeetings } from '../domain/cycle-overview';
import { memberOverviewMonths } from '../domain/member-calendar';
import { overviewClubDetails } from '../domain/club-overview-pdf';
import { meetingRuleLabel } from '../domain/meeting-rule';
import { loadClubIndex, loadClubSchedule, type ClubIndexItem, type ClubSchedule } from '../state/api';
import { useSelection } from '../state/selection';
import { useLibraryService } from '../state/library-service';
import { Message } from '../components/message';
import { Text } from '../components/text';

function todayIso(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

type LoadState = { key: string; schedule?: ClubSchedule; error?: string };

type ClubIndexState = { serviceId: string; clubs?: ClubIndexItem[]; error?: string };

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Unable to load the club schedule.';
}

export default function ClubSchedulePage() {
  const uiStyles = useUiStyles();
  const { serviceId, clubId } = useLocalSearchParams<{ serviceId?: string | string[]; clubId?: string | string[] }>();
  const library = useLibraryService();
  const [refreshError, setRefreshError] = useState('');
  const hasServiceParam = serviceId !== undefined;
  const hasClubParam = clubId !== undefined;
  const validClub = !hasClubParam || (typeof clubId === 'string' && clubId.length > 0);
  const target = hasServiceParam
    ? typeof serviceId === 'string' && serviceId.length > 0 ? library.services.find((item) => item.id === serviceId) : undefined
    : !hasClubParam ? library.service : undefined;
  if (!target || !validClub) {
    const message = !target && library.error
      ? 'Unable to load library services. Try again.'
      : !validClub ? 'The club in this link is invalid.'
        : hasServiceParam || hasClubParam ? 'The library service in this link is unavailable or missing.'
          : 'Select a library service on Home to view schedules.';
    return <ScrollView contentContainerStyle={uiStyles.page}>
      <Text accessibilityRole="header" style={uiStyles.heading}>Club schedule</Text>
      <Note>{message}</Note>
      {refreshError ? <Message>{refreshError}</Message> : null}
      {!target && library.error && <Action title="Try again" onPress={() => {
        setRefreshError('');
        void library.refresh().catch((error: unknown) => setRefreshError(errorMessage(error)));
      }} />}
      <Action title="Go to Home" onPress={() => router.navigate('/')} />
    </ScrollView>;
  }
  return <ClubScheduleContent serviceId={target.id} clubId={typeof clubId === 'string' ? clubId : null}
    selectedService={library.service?.id === target.id} />;
}

function ClubScheduleContent({ serviceId, clubId, selectedService }: { serviceId: string; clubId: string | null; selectedService: boolean }) {
  const { person } = useSelection();
  const [loaded, setLoaded] = useState<LoadState | null>(null);
  const [clubIndex, setClubIndex] = useState<ClubIndexState | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [view, setView] = useState<MemberView>('overview');
  const [copied, setCopied] = useState(false);
  const [panel, setPanel] = useState<'clubs' | 'export' | 'share' | null>(null);
  const selectedClubId = clubId;
  const requestKey = JSON.stringify([serviceId, selectedClubId, reloadKey]);
  const current = loaded?.key === requestKey ? loaded : null;
  const schedule = current?.schedule ?? null;
  const indexForService = clubIndex?.serviceId === serviceId ? clubIndex : null;
  const clubs = indexForService?.clubs ?? null;
  const clubsError = indexForService?.error ?? null;
  const error = current?.error ?? null;
  const staff = selectedService && person !== undefined && person.role !== 'member';

  useEffect(() => {
    const controller = new AbortController();
    loadClubIndex(controller.signal, serviceId)
      .then((value) => { if (!controller.signal.aborted) setClubIndex({ serviceId, clubs: value }); },
        (failure: unknown) => { if (!controller.signal.aborted) setClubIndex({ serviceId, error: errorMessage(failure) }); });
    return () => controller.abort();
  }, [serviceId]);

  useEffect(() => {
    if (!selectedClubId) return;
    const controller = new AbortController();
    loadClubSchedule(selectedClubId, controller.signal, serviceId)
      .then((value) => { if (!controller.signal.aborted) setLoaded({ key: requestKey, schedule: value }); },
        (failure: unknown) => { if (!controller.signal.aborted) setLoaded({ key: requestKey, error: errorMessage(failure) }); });
    return () => controller.abort();
  }, [requestKey, selectedClubId, serviceId]);

  const titleById = useMemo(() => new Map(schedule?.titles.map((title) => [title.id, title]) ?? []), [schedule]);
  const kitById = useMemo(() => new Map(schedule?.kits.map((kit) => [kit.id, kit]) ?? []), [schedule]);
  const meetings = useMemo(() => schedule
    ? memberScheduleMeetings({ cycles: schedule.cycles, assignments: schedule.assignments }, [schedule.club.id])
    : [], [schedule]);

  const refresh = () => setReloadKey((key) => key + 1);
  const shareUrl = selectedClubId && typeof window !== 'undefined'
    ? `${window.location.origin}/club-schedule?serviceId=${encodeURIComponent(serviceId)}&clubId=${encodeURIComponent(selectedClubId)}`
    : selectedClubId ? `/club-schedule?serviceId=${encodeURIComponent(serviceId)}&clubId=${encodeURIComponent(selectedClubId)}` : '';

  function copyLink() {
    if (Platform.OS !== 'web' || !shareUrl) return;
    void navigator.clipboard?.writeText(shareUrl).then(() => setCopied(true), () => setCopied(false));
  }

  const picker = <>
    {clubsError ? <Message>{clubsError}</Message> : null}
    {clubs === null && !clubsError ? <Note>Loading clubs…</Note> : null}
    {clubs?.length === 0 ? <Note>No clubs are available yet.</Note> : null}
    {clubs ? <ClubPicker clubs={clubs} isSelected={(club) => club.id === selectedClubId}
      onPress={(club) => { setPanel(null); setCopied(false); router.setParams({ serviceId, clubId: club.id }); }} /> : null}
  </>;

  if (!selectedClubId) return <WorkspacePage title="Club schedule" onRefresh={refresh}>
    <Note>Choose a club to see its complete planning schedule.</Note>
    {picker}
  </WorkspacePage>;

  const club = schedule?.club;
  const name = club?.name ?? clubs?.find((item) => item.id === selectedClubId)?.name ?? 'Choose a club';
  const titleFor = (assignment: { kitId: string }) => titleById.get(kitById.get(assignment.kitId)?.titleId ?? '');
  const toggle = (next: 'clubs' | 'export' | 'share') => setPanel(panel === next ? null : next);
  const onClose = () => setPanel(null);
  const pagePanel: PagePanel | null = panel === 'clubs' ? { key: 'clubs', title: 'Choose a club', onClose, content: picker }
    : panel === 'export' && club ? { key: 'export', title: 'Print overview', onClose,
      content: <OverviewExport club={club.name} details={overviewClubDetails(club)} months={memberOverviewMonths(meetings, todayIso(), true)} titleFor={titleFor} priorities={schedule.priorities} /> }
      : panel === 'share' && staff ? { key: 'share', title: 'Share with club members', onClose, content: <>
        <Text selectable style={{ overflowWrap: 'anywhere' } as TextStyle}>{shareUrl}</Text>
        {Platform.OS === 'web' ? <Action tone="primary" title={copied ? 'Link copied' : 'Copy link'} onPress={copyLink} /> : null}
      </> } : null;

  return <WorkspacePage title="Club schedule" onRefresh={refresh} panel={pagePanel}
    toolbar={<Toolbar>
      <ToolButton title={name} icon="clubs" label={`Club: ${name}. Change club`} open={panel === 'clubs'} onPress={() => toggle('clubs')} />
      <Segmented label="Schedule view" options={memberViews} value={view} onChange={setView} />
      {schedule && <ToolButton title="Print" icon="download" open={panel === 'export'} onPress={() => toggle('export')} />}
      {staff && <ToolButton title="Share" icon="share" open={panel === 'share'} onPress={() => toggle('share')} />}
    </Toolbar>}>
    {error ? <><Message>{error}</Message><Action title="Try again" onPress={refresh} /></>
      : !schedule || !club ? <Note>Loading club schedule…</Note>
        : <>
          <Note>{club.branch} · {meetingRuleLabel(club)} · {cadenceLabel(club.cadence)}</Note>
          <MemberSchedule key={club.id} view={view} meetings={meetings} today={todayIso()} emptyMessage="No meetings are scheduled for this club yet."
            labels={schedule.kitLabels} titleFor={titleFor} titleIdFor={(assignment) => kitById.get(assignment.kitId)?.titleId} clubNameFor={() => club.name} />
        </>}
  </WorkspacePage>;
}
