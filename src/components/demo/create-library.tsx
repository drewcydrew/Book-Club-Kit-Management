import { router } from 'expo-router';
import React from 'react';
import { useLibraryService } from '../../state/library-service';
import { useSharedStatus } from '../../state/shared';
import { useNavigationGuard } from '../navigation-guard';
import { Action } from '../ui';

// The way out of a demo: setup, which asks guests to create an account first.
export function CreateLibrary() {
  const { clearCreated } = useLibraryService();
  const { saving } = useSharedStatus();
  const guard = useNavigationGuard();
  function create() {
    const go = () => { clearCreated(); router.navigate('/setup'); };
    if (!guard.intercept(go)) go();
  }
  return <Action title="Create your library" tone="primary" disabled={saving} onPress={create} />;
}
