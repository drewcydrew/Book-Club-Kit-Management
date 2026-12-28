import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { isBlankSetup, newSetup, readSetup, setupRequest, setupSteps, setupStorageKey, stepProblem, type SetupDraft } from '../../domain/library-setup';
import { ApiError, createLibrary, findCreatedLibrary } from '../../state/api';
import { useLibraryService } from '../../state/library-service';
import { Message } from '../message';
import { useDraftNavigationGuard } from '../navigation-guard';
import { Spinner } from '../spinner';
import { Action, Actions, Card, Label, Note } from '../ui';
import { BooksStep } from './books-step';
import { SetupChoice, TemplateSetup } from './setup-start';
import { ClubsStep, LibraryStep, PlanStep, ReviewStep } from './setup-steps';

const lastStep = setupSteps.length - 1;
const report = (error: unknown) => console.error('Unable to save the setup on this device:', error);

// Loads any unfinished setup from this device first, so a refresh or a closed tab loses nothing.
export function SetupWizard({ uid, onStep }: { uid: string; onStep: () => void }) {
  const key = setupStorageKey(uid);
  const [saved, setSaved] = useState<SetupDraft | null>(null);
  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(key).catch(() => null).then((value) => { if (active) setSaved(readSetup(value) ?? newSetup()); });
    return () => { active = false; };
  }, [key]);
  return saved ? <Steps storageKey={key} initial={saved} onStep={onStep} /> : <Spinner />;
}

function Steps({ storageKey, initial, onStep }: { storageKey: string; initial: SetupDraft; onStep: () => void }) {
  const { finishSetup } = useLibraryService();
  const [draft, setDraft] = useState(initial);
  const latest = useRef(initial);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [startOver, setStartOver] = useState(false);
  // A setup already under way carries on where it stopped.
  const [view, setView] = useState<'choice' | 'template' | 'steps'>(isBlankSetup(initial) ? 'choice' : 'steps');
  const [ignored, setIgnored] = useState<string[]>([]);
  const leaving = useDraftNavigationGuard(false, busy);
  const { step } = draft;
  const last = step === lastStep;

  const change = useCallback((next: Partial<SetupDraft>) => {
    latest.current = { ...latest.current, ...next };
    setDraft(latest.current);
    setProblem('');
    return AsyncStorage.setItem(storageKey, JSON.stringify(latest.current)).catch(report);
  }, [storageKey]);

  // True if an earlier attempt worked after all, even though its answer never arrived.
  const findEarlier = useCallback(async () => {
    if (!latest.current.submitted) return false;
    const created = await findCreatedLibrary(latest.current.requestId);
    if (!created) return false;
    await AsyncStorage.removeItem(storageKey).catch(report);
    await finishSetup(created);
    return true;
  }, [finishSetup, storageKey]);
  // Looks once, when an unfinished setup is reopened. If it can't tell, creating the library checks again.
  const checked = useRef(false);
  useEffect(() => {
    if (checked.current) return;
    checked.current = true;
    void findEarlier().catch(() => undefined);
  }, [findEarlier]);

  function go(target: number) {
    void change({ step: target });
    setStartOver(false);
    onStep();
  }
  function next() {
    const error = stepProblem(draft, step);
    if (error) setProblem(error);
    else go(step + 1);
  }
  function show(next: typeof view) {
    setView(next);
    setStartOver(false);
    setProblem('');
    onStep();
  }
  async function openTemplate(next: SetupDraft, unrecognised: string[]) {
    // A new setup can't find the library an earlier one may have made.
    if (await findEarlier()) return;
    await change(next);
    setIgnored(unrecognised);
    show('steps');
  }
  async function create() {
    for (let index = 0; index < lastStep; index++) {
      const error = stepProblem(draft, index);
      if (error) { void change({ step: index }); setProblem(error); return; }
    }
    setBusy(true);
    setProblem('');
    try {
      if (await findEarlier()) return;
      // Recorded before sending, so a lost answer can be looked up later.
      await change({ submitted: true });
      const created = await createLibrary(setupRequest(latest.current));
      await AsyncStorage.removeItem(storageKey).catch(report);
      await finishSetup(created);
    } catch (reason) {
      const refused = reason instanceof ApiError && reason.status >= 400 && reason.status < 500;
      if (refused) await change({ submitted: false });
      setProblem(refused ? reason.message : 'We couldn’t confirm that your library was created. Try again: you won’t get two.');
    } finally { setBusy(false); }
  }

  const props = { draft, change: (value: Partial<SetupDraft>) => { void change(value); }, disabled: busy };
  const empty = (step === 1 && !draft.books.length) || (step === 2 && !draft.clubs.length);
  if (view === 'choice') return <SetupChoice onSteps={() => show('steps')} onTemplate={() => show('template')} onLeave={() => router.replace('/')} />;
  if (view === 'template') {
    const blank = isBlankSetup(draft);
    return <TemplateSetup replacing={!blank} onUse={openTemplate} onBack={() => show(blank ? 'choice' : 'steps')} />;
  }
  return <>
    <View accessibilityLiveRegion="polite">
      <Note>{`Step ${step + 1} of ${setupSteps.length}. Saved on this device as you go.`}</Note>
      <Label>{setupSteps[step]}</Label>
    </View>
    {last && ignored.length > 0 && <Message tone="warning">{`These parts of your file weren’t recognised, so they were left out: ${ignored.join('; ')}.`}</Message>}
    <Card>
      {step === 0 && <LibraryStep {...props} />}
      {step === 1 && <BooksStep {...props} />}
      {step === 2 && <ClubsStep {...props} />}
      {step === 3 && <PlanStep {...props} />}
      {last && <ReviewStep {...props} onEdit={go} />}
    </Card>
    {problem ? <Message accessibilityRole="alert">{problem}</Message> : null}
    {leaving}
    <Actions>
      {step > 0 && <Action title="Back" disabled={busy} onPress={() => go(step - 1)} />}
      <Action title={last ? busy ? 'Creating...' : 'Create library' : empty ? 'Skip for now' : 'Next'} tone="primary" disabled={busy} onPress={() => { if (last) void create(); else next(); }} />
      {step === 0 && <Action title="Use a spreadsheet instead" disabled={busy} onPress={() => show('template')} />}
      {step === 0 && <Action title="Not now" tone="quiet" disabled={busy} onPress={() => router.replace('/')} />}
      {step > 0 && !startOver && <Action title="Start over" tone="quiet" disabled={busy} onPress={() => setStartOver(true)} />}
    </Actions>
    {startOver && <>
      <Note>Clear everything you’ve entered and start again?</Note>
      <Actions>
        <Action title="Clear and start again" tone="danger" disabled={busy} onPress={() => { void change(newSetup()); setIgnored([]); show('choice'); }} />
        <Action title="Keep it" disabled={busy} onPress={() => setStartOver(false)} />
      </Actions>
    </>}
  </>;
}
