/// <reference types="node" />
// Lets the fixture server remember what a recording does: rankings, the schedule draft, publishing, and kits going out and
// coming back. Everything stays in this process's memory. The rules come from the app's own domain code, and any other
// write is still rejected.
import type http from 'node:http';
import { assignmentIssues, circulate } from '../../src/domain/logic';
import type { Cycle, Event, Kit } from '../../src/domain/model';
import { applyDraft, type DraftPayload } from '../../src/domain/schedule-draft';
import type { WorkingDraft } from '../../src/state/api';
import { admin, toData, type Built } from './fixtures';
import { createApi, json, saveDemoBallot, type WriteHandler } from './harness';

function readBody<T>(request: http.IncomingMessage, then: (body: T) => void) {
  let body = '';
  request.on('data', (chunk: Buffer) => { body += chunk; });
  request.on('end', () => then((body ? JSON.parse(body) : {}) as T));
}

export function createLiveApi(built: Built) {
  const { shared } = built;
  let draft: WorkingDraft | null = null;
  const cycleOf = (id: string) => shared.cycles.find((cycle) => cycle.id === id)!;
  const applied = (current: WorkingDraft) =>
    applyDraft(cycleOf(current.cycleId), shared.assignments, current.payload, new Set(shared.clubs.map((club) => club.id)));

  const write: WriteHandler = (request, response, pathname) => {
    const parts = pathname.split('/').filter(Boolean).slice(1).map(decodeURIComponent);
    const call = `${request.method} ${parts.filter((_, index) => index % 2 === 0).join('/')}`;
    const [, id] = parts;
    if (call === 'PUT cycles/clubs/ballots') {
      saveDemoBallot(built, request, response, [parts[1], parts[3], parts[5]]);
      return true;
    }
    if (parts[0] === 'cycles' && parts[2] === 'draft') {
      if (request.method === 'PUT' && parts.length === 3) {
        readBody<DraftPayload & { baseRevision: number }>(request, ({ baseRevision, assignments, newSlots, removedSlotIds, datedSlots, unlockIds }) => {
          draft = { cycleId: id, baseRevision, revision: (draft?.revision ?? 0) + 1, payload: { assignments, newSlots, removedSlotIds, datedSlots, unlockIds }, updatedBy: admin.name, updatedAt: new Date().toISOString() };
          json(response, 200, draft);
        });
        return true;
      }
      if (request.method === 'DELETE' && parts.length === 3) { draft = null; response.writeHead(204).end(); return true; }
      const current = draft;
      if (request.method !== 'POST' || !current) return false;
      const next = applied(current);
      if (parts[3] === 'validate') {
        const data = toData({ ...shared, cycles: shared.cycles.map((cycle) => (cycle.id === id ? next.cycle : cycle)), assignments: next.assignments });
        const warnings = next.assignments.flatMap((assignment) =>
          assignmentIssues(data, assignment, next.assignments.filter((other) => other.id !== assignment.id)).map((issue) => ({ slotId: assignment.slotId, issue })));
        json(response, 200, { token: 'fixture-token', warnings });
        return true;
      }
      if (parts[3] === 'publish') {
        const revision = cycleOf(id).revision + 1;
        shared.cycles = shared.cycles.map((cycle) => (cycle.id === id ? { ...next.cycle, revision } : cycle));
        shared.assignments = [...shared.assignments.filter((assignment) => assignment.cycleId !== id), ...next.assignments];
        draft = null;
        json(response, 200, { revision });
        return true;
      }
      return false;
    }
    // Setting a library up: a new plan starts inactive and closed to voting, and a new kit starts on the shelf.
    if (call === 'POST cycles' && parts.length === 1) {
      readBody<Pick<Cycle, 'id' | 'name' | 'startsOn' | 'endsOn' | 'slots'>>(request, (plan) => {
        const cycle: Cycle = { ...plan, deadline: null, active: false, votingOpen: false, wasActive: false, finalized: {}, revision: 1 };
        shared.cycles = [...shared.cycles, cycle];
        json(response, 200, cycle);
      });
      return true;
    }
    if (call === 'POST kits' && parts.length === 1) {
      readBody<Kit>(request, (kit) => {
        const saved = { ...kit, status: 'available' as const, labelIds: shared.titles.find((title) => title.id === kit.titleId)?.labelIds ?? [], revision: 1 };
        shared.kits = [...shared.kits, saved];
        json(response, 200, saved);
      });
      return true;
    }
    if (call === 'POST kits/events') {
      readBody<Event & { complete: boolean }>(request, (event) => {
        const kit = shared.kits.find((item) => item.id === id)!;
        const inspection = event.action === 'inspected' ? { returnedCopies: event.returnedCopies ?? kit.copies, missingComponents: event.missingComponents ?? [] } : undefined;
        const status = circulate(toData(shared), id, event.action, event.notes, event.complete, inspection).kits.find((item) => item.id === id)!.status;
        // The server records whose loan a picked-up kit is on: the next scheduled one.
        const next = shared.assignments.filter((item) => item.kitId === id).sort((a, b) => a.ready.localeCompare(b.ready))[0];
        const loan = status === 'out' ? { clubId: next?.clubId ?? null, ready: next?.ready ?? null, due: next?.due ?? null, assignmentId: next?.id ?? null } : null;
        const revision = kit.revision + 1;
        shared.kits = shared.kits.map((item) => (item.id === id ? { ...item, status, loan, revision } : item));
        const { complete: _complete, ...saved } = event;
        shared.events = [...shared.events, { ...saved, kitId: id }];
        json(response, 200, { revision, status });
      });
      return true;
    }
    return false;
  };
  const api = createApi(built, { write, draft: () => draft });
  // The Admin page lists who can manage the library: here, only the person signed in.
  return ((request, response, pathname) => (request.method === 'GET' && pathname === '/api/library-access'
    ? json(response, 200, [{ uid: 'fixture-admin', email: 'admin@harbour.example', createdAt: '2026-01-12T09:00:00.000Z', you: true }])
    : api(request, response, pathname))) as typeof api;
}
