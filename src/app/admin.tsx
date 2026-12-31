import { router, usePreventRemove } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, View } from 'react-native';
import { useNavigationGuard } from '../components/navigation-guard';
import { SearchPicker } from '../components/search-picker';
import { AccessCard } from '../components/access/access-card';
import { MenuHost } from '../components/menu';
import { PlansSection } from '../components/plans/plans-section';
import { Action, Actions, Card, Field, Label, Note, Page } from '../components/ui';
import { id } from '../domain/logic';
import type { Library, Person, Role } from '../domain/model';
import type { PickerOption } from '../domain/search';
import { blockUser, deleteUser, previewLibraryServiceDeletion, saveSettings, saveUser, type ServiceDeletionPreview } from '../state/api';
import { useShared, useSharedStatus } from '../state/shared';
import { useStore } from '../state/store';
import { ScreenGate } from '../components/screen-gate';
import { useAuth } from '../state/auth';
import { useLibraryService } from '../state/library-service';
import { makeStyles } from '../theme/make-styles';
import { Message } from '../components/message';
import { Text } from '../components/text';
import { dialogPanel } from '../theme/dialog';

const roles: Role[] = ['member', 'staff', 'admin'];
const roleGroups = [{ value: 'all', label: 'All roles' }, ...roles.map((role) => ({ value: role, label: role }))];

function userSnapshot(name: string, role: Role) {
  return JSON.stringify({ name, role });
}

export default function Admin() {
  return <ScreenGate staffOnly><MenuHost><AdminContent /></MenuHost></ScreenGate>;
}

function AdminContent() {
  const modalStyles = useModalStyles();
  const { data } = useStore();
  const shared = useShared();
  const { user } = useAuth();
  const { service } = useLibraryService();
  const [userName, setUserName] = useState('');
  const [userRole, setUserRole] = useState<Role>('member');
  const [editing, setEditing] = useState<Person | null>(null);
  const [deleting, setDeleting] = useState<Person | null>(null);
  const [blocking, setBlocking] = useState<Person | null>(null);
  // Shown beside the buttons, because the page's own message is a long way below them.
  const [blockResult, setBlockResult] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const [message, setMessage] = useState('');
  const [managedId, setManagedId] = useState('');
  const person = data.people.find((p) => p.id === data.selectedPersonId);
  const managed = data.people.find((p) => p.id === managedId);
  const canManage = person?.role === 'admin';
  const personOptions = useMemo<PickerOption[]>(() => data.people.map((value) => ({ id: value.id, label: `${value.name} · ${value.firebaseManaged ? 'account' : value.role}`, detail: value.role, group: value.role })), [data.people]);
  const navigationGuard = useNavigationGuard();
  const [formOpen, setFormOpen] = useState(false);
  const [formError, setFormError] = useState('');
  const [initial, setInitial] = useState('');
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [pendingNavigation, setPendingNavigation] = useState<(() => void) | null>(null);
  const dirty = formOpen && userSnapshot(userName, userRole) !== initial;
  const busy = shared.saving;

  const disablePrevention = usePreventRemove(dirty || (formOpen && busy), ({ repeat }) => {
    if (busy) {
      setFormError('Wait for the shared change to finish before leaving.');
      return;
    }
    setPendingNavigation(() => repeat);
    setConfirmDiscard(true);
  });

  useEffect(() => {
    if (!formOpen || (!dirty && !busy)) return;
    return navigationGuard.register((continueNavigation) => {
      if (busy) {
        setFormError('Wait for the shared change to finish before leaving.');
        return;
      }
      setPendingNavigation(() => () => { disablePrevention(); continueNavigation(); });
      setConfirmDiscard(true);
    });
  }, [busy, dirty, disablePrevention, formOpen, navigationGuard]);

  function openUserForm(value?: Person) {
    const name = value?.name ?? '';
    const role = value?.role ?? 'member';
    setEditing(value ?? null);
    setUserName(name);
    setUserRole(role);
    setInitial(userSnapshot(name, role));
    setFormError('');
    setConfirmDiscard(false);
    setPendingNavigation(null);
    setMessage('');
    setFormOpen(true);
  }

  function closeUserForm() {
    if (busy) return;
    if (dirty) { setConfirmDiscard(true); return; }
    setFormOpen(false);
  }

  function discardUserForm() {
    const navigate = pendingNavigation;
    setFormOpen(false);
    setConfirmDiscard(false);
    setPendingNavigation(null);
    if (navigate) navigate();
  }

  function savePerson() {
    if (!userName.trim()) { setFormError('Enter a name.'); return; }
    const value = editing
      ? { id: editing.id, name: userName.trim(), role: userRole, revision: editing.revision }
      : { id: id(), name: userName.trim(), role: userRole };
    setFormError('');
    void shared.mutate(() => saveUser(value))
      .then(() => {
        setFormOpen(false);
        setEditing(null);
        setMessage(editing ? 'Saved.' : 'Member added.');
      })
      .catch((error: unknown) => setFormError(error instanceof Error ? error.message : 'Unable to save user.'));
  }

  function removePerson(value: Person) {
    void shared.mutate(() => deleteUser(value.id, value.revision))
      .then(() => {
        setDeleting(null);
        setManagedId('');
        setMessage('User deleted.');
      })
      .catch((error: unknown) => setMessage(error instanceof Error ? error.message : 'Unable to delete user.'));
  }

  function blockPerson(value: Person) {
    setBlockResult(null);
    void shared.mutate(() => blockUser(value.id, value.revision))
      .then((clubIds) => {
        setBlocking(null);
        setManagedId('');
        const names = data.clubs.filter((club) => clubIds.includes(club.id)).map((club) => club.name).join(', ');
        setBlockResult({ tone: 'success', text: `${value.name} was removed and blocked.${names ? ` Send the new code to the other members of ${names}. It’s in Clubs.` : ''}` });
      })
      .catch((error: unknown) => setBlockResult({ tone: 'error', text: error instanceof Error ? error.message : 'Unable to block this member.' }));
  }

  if (!canManage) return <Page title="Admin">
    {person && <PlansSection data={data} admin={false} />}
    <Card>
      <Label>Users and lending settings</Label>
      <Note>{person ? 'Only administrators can change these.' : 'Sign in on Home.'}</Note>
    </Card>
    {message ? <Text>{message}</Text> : null}
  </Page>;

  return <Page title="Admin">
    <PlansSection data={data} admin />
    {user && <AccessCard />}
    <Card>
      <Label>Members and staff · {data.people.length}</Label>
      <Note>Everyone who votes or works in this library. Members appear here when they join with a club’s code.</Note>
      <Actions><Action tone="primary" title="Add member" disabled={busy} onPress={() => openUserForm()} /></Actions>
      <SearchPicker label="Person" options={personOptions} selectedId={managedId} groups={roleGroups} summary="Select someone to edit or delete" disabled={busy}
        onSelect={(value) => { setManagedId(value); setDeleting(null); setBlocking(null); setBlockResult(null); }} />
      {managed && <Actions>
        {managed.firebaseManaged ? <Note>This person signs in with an account. Manage it under People with access.</Note> : <Action title="Edit" disabled={busy} onPress={() => openUserForm(managed)} />}
        {!managed.firebaseManaged && <Action tone="danger" title="Delete" disabled={busy} onPress={() => { setBlocking(null); setDeleting(managed); }} />}
        {!managed.firebaseManaged && managed.role === 'member' && <Action tone="danger" title="Remove and block" disabled={busy} onPress={() => { setDeleting(null); setBlocking(managed); }} />}
      </Actions>}
      {deleting && <><Note>Delete {deleting.name}? Existing preferences, memberships and history may restrict deletion.</Note>
        <Actions><Action tone="danger" title="Confirm delete" onPress={() => removePerson(deleting)} /><Action title="Cancel" onPress={() => setDeleting(null)} /></Actions></>}
      {blocking && <><Note>{`Remove ${blocking.name} and block them from coming back? Their name, club memberships and votes are deleted, and they are signed out. This can’t be undone.`}</Note>
        <Note>Their clubs get new codes, so everyone else in those clubs has to join again with the new one. Everyone else’s votes are kept.</Note>
        <Actions><Action tone="danger" title={busy ? 'Blocking...' : 'Confirm remove and block'} disabled={busy} onPress={() => blockPerson(blocking)} /><Action title="Cancel" disabled={busy} onPress={() => setBlocking(null)} /></Actions></>}
      {blockResult && <Message tone={blockResult.tone} accessibilityLiveRegion="polite">{blockResult.text}</Message>}
    </Card>
    {formOpen && <Modal transparent visible onRequestClose={confirmDiscard ? () => { setConfirmDiscard(false); setPendingNavigation(null); } : closeUserForm}
      accessibilityLabel={editing ? 'Edit person' : 'Add member'}>
      <KeyboardAvoidingView style={modalStyles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={modalStyles.dialog}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={modalStyles.content}>
            {confirmDiscard ? <>
              <Label>Discard unsaved changes?</Label><Note>Your changes have not been saved.</Note>
              <Actions><Action tone="danger" title="Discard changes" onPress={discardUserForm} />
                <Action title="Keep editing" onPress={() => { setConfirmDiscard(false); setPendingNavigation(null); }} /></Actions>
            </> : <>
              <Label>{editing ? `Edit ${editing.name}` : 'Add member'}</Label>
              <Field editable={!busy} label="Name" value={userName} onChangeText={setUserName} />
              {editing && editing.role !== 'member' && <><Label>Role</Label>
                <Note>Only members can join with a club’s code. Staff need an account.</Note>
                <Actions>{roles.map((role) => <Action key={role} disabled={busy} selected={userRole === role} title={role} onPress={() => setUserRole(role)} />)}</Actions></>}
              {formError ? <Text accessibilityRole="alert" style={modalStyles.error}>{formError}</Text> : null}
              <Actions><Action tone="primary" title={editing ? 'Save' : 'Add member'} disabled={busy} onPress={savePerson} />
                <Action title="Cancel" disabled={busy} onPress={closeUserForm} /></Actions>
            </>}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>}

    <SharedLibrarySettings key={data.library.revision} library={data.library} />
    {user && service && <LibraryServiceDeletion key={service.id} serviceId={service.id} />}
    {message ? <Text>{message}</Text> : null}
  </Page>;
}

function LibraryServiceDeletion({ serviceId }: { serviceId: string }) {
  const library = useLibraryService();
  const { saving } = useSharedStatus();
  const [preview, setPreview] = useState<ServiceDeletionPreview | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  function loadPreview() {
    setBusy(true); setMessage('');
    void previewLibraryServiceDeletion(serviceId).then((value) => { setPreview(value); setName(''); })
      .catch((error: unknown) => setMessage(error instanceof Error ? error.message : 'Unable to preview deletion.'))
      .finally(() => setBusy(false));
  }
  function remove() {
    if (!preview) return;
    setBusy(true); setMessage('');
    void library.remove(preview).then(() => router.replace('/')).catch((error: unknown) => {
      setPreview(null);
      setMessage(`${error instanceof Error ? error.message : 'Unable to delete the library.'} Refresh and review again before retrying.`);
    }).finally(() => setBusy(false));
  }

  return <Card><Label>Delete this library</Label>
    <Note>Permanently deletes its titles, kits, clubs, members, votes, schedules and circulation history. Only a backup can recover them. Everyone loses access to it, but their accounts are kept.</Note>
    {!preview ? <Action title="Review deletion" tone="danger" disabled={busy || saving} onPress={loadPreview} /> : <>
      <Note>Deleting {preview.service.name} also removes the record of kits that are out on loan now.</Note>
      {Object.entries(preview.counts).filter(([, count]) => count > 0).map(([table, count]) =>
        <Text key={table}>{table.replace(/_/g, ' ')}: {count}</Text>)}
      <Field label="Type the library’s exact name to delete it" value={name} onChangeText={setName} editable={!busy} />
      <Actions><Action title="Permanently delete library" tone="danger" disabled={busy || saving || name !== preview.service.name} onPress={remove} />
        <Action title="Cancel deletion" disabled={busy} onPress={() => { setPreview(null); setName(''); }} /></Actions>
    </>}
    {message ? <Message accessibilityLiveRegion="polite">{message}</Message> : null}
    {message ? <Action title="Refresh" disabled={busy} onPress={() => {
      void library.refresh().then(() => setMessage('Refreshed.')).catch((error: unknown) => setMessage(error instanceof Error ? error.message : 'Unable to refresh.'));
    }} /> : null}
  </Card>;
}

function SharedLibrarySettings({ library }: { library: Library }) {
  const shared = useShared();
  const [name, setName] = useState(library.name);
  const [branches, setBranches] = useState(library.branches.join(', '));
  const [loan, setLoan] = useState(String(library.loanDays));
  const [buffer, setBuffer] = useState(String(library.bufferDays));
  const [message, setMessage] = useState('');
  function save() {
    const loanDays = Number(loan), bufferDays = Number(buffer);
    const branchList = branches.split(',').map((branch) => branch.trim()).filter(Boolean);
    if (!name.trim() || branchList.length === 0 || !Number.isInteger(loanDays) || loanDays < 1 ||
        !Number.isInteger(bufferDays) || bufferDays < 0) {
      setMessage('Enter a library name, at least one branch, a positive loan length and a nonnegative buffer.');
      return;
    }
    void shared.mutate(() => saveSettings({ ...library, name: name.trim(), branches: branchList, loanDays, bufferDays }))
      .then(() => setMessage('Settings saved.'))
      .catch((error: unknown) => setMessage(error instanceof Error ? error.message : 'Unable to save settings.'));
  }
  return <Card><Label>Library and lending settings</Label>
    <Note>Existing assignments keep their loan dates. If a longer buffer conflicts with the active plan, change those meetings in Schedule first.</Note>
    <Field label="Library name" value={name} onChangeText={setName} />
    <Field label="Branches (comma separated)" value={branches} onChangeText={setBranches} />
    <Field label="Loan length in days" value={loan} onChangeText={setLoan} />
    <Field label="Turnaround buffer in days" value={buffer} onChangeText={setBuffer} />
    <Action tone="primary" title="Save settings" disabled={shared.saving} onPress={save} />
    {message ? <Text>{message}</Text> : null}
  </Card>;
}

const useModalStyles = makeStyles((colors) => ({
  backdrop: { flex: 1, backgroundColor: colors.backdrop, alignItems: 'center', justifyContent: 'center', padding: 16 },
  dialog: { width: '100%', maxWidth: 650, maxHeight: '90%', ...dialogPanel(colors) },
  content: { padding: 20, gap: 12 },
  error: { color: colors.dangerText, fontWeight: '600' },
}));
