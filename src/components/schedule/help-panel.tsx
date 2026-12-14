import { ScheduleInstructions } from '../schedule-instructions';
import { Note } from '../ui';
import { PanelSection } from '../workspace-page';

// The full rules, kept out of the way of the schedule itself.
export function ScheduleHelp({ bufferDays }: { bufferDays: number }) {
  return <>
    <PanelSection title="Making a schedule">
      <Note>1. Choose the clubs to include in Clubs.</Note>
      <Note>2. Open Generate, choose a strategy and generate. This creates a draft.</Note>
      <Note>3. Open Conflicts and fix what matters. Select any meeting to change its book or dates.</Note>
      <Note>4. On the active plan, publish your changes. On any other plan, activate it. Members see the result straight away.</Note>
      <ScheduleInstructions />
    </PanelSection>
    <PanelSection title="Plans">
      <Note>Members see one plan at a time: the active one. Every other plan is for staff only, so you can try things out freely. Create, duplicate and delete plans in Admin.</Note>
      <Note>Activating a plan replaces the active one immediately. You see what will change first, and can go back by activating the earlier plan again.</Note>
    </PanelSection>
    <PanelSection title="Drafts and publishing">
      <Note>Changes are saved automatically as a draft that all staff can see and continue. Members never see drafts. Every meeting needs a kit before you publish changes to the active plan or activate another one.</Note>
      <Note>A checkpoint is saved before each change to a plan, so earlier versions can be restored from History.</Note>
    </PanelSection>
    <PanelSection title="Reading the grid">
      <Note>The number on a book is the club&apos;s priority for it; — means unranked. ! marks a conflict. A purple dot marks a meeting that the draft changes.</Note>
      <Note>Fairness averages priority weights across all club slots: first choice is 100%, last is 1/N, and unranked, repeated and unassigned slots score zero. No priorities or slots: N/A.</Note>
      <Note>Highlighting a title temporarily hides other rows. Clubs still controls generation and CSV exports; the Grid PDF matches the highlight.</Note>
    </PanelSection>
    <PanelSection title="Generating">
      <Note>Full generation creates or rebuilds meetings for all shown clubs using their current cadence, skipped-month offset and meeting-day rule, replacing existing dates. Locked assignments keep their meetings and dates unless you choose Start over.</Note>
      <Note>Every 6 weeks spaces meetings 42 days apart from the first meeting of the plan, treating skipped months as if they do not exist; a step that lands in a skipped month moves to the rule date in the next active month.</Note>
      <Note>Generating for one club, from the ⋯ beside its name, creates missing meetings, moves existing meetings to the club&apos;s current rule, removes assignments for removed or moved meetings after confirmation, and redrafts this club&apos;s unlocked assignments. Locked assignments and other clubs&apos; assignments are retained.</Note>
      <Note>Dates are kept even when no kit is assigned. Only this plan and kits that are out now are checked for clashes. Changing the strategy does not regenerate the schedule.</Note>
    </PanelSection>
    <PanelSection title="Changing dates">
      <Note>{`Loans include a ${bufferDays}-day turnaround buffer.`}</Note>
      <Note>To correct one fixed meeting, open it and use Move meeting. Its pickup and return dates are recalculated, other meetings are unchanged, and any conflicts are shown before you move it. You can also set a manual pickup date; leave it blank to return to the automatic pickup. Unlock the assignment first if it is locked.</Note>
      <Note>Reconcile to rules re-dates every fixed meeting to its club&apos;s current meeting rule and recalculates pickup and return dates. Kits and titles are never reassigned, and locked assignments are left unchanged. Clashes are listed as warnings; you can still publish over them after reviewing them.</Note>
    </PanelSection>
  </>;
}
