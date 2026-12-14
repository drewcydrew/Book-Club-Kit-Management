"""Update scheduling guidance while preserving the guide's illustrations."""

from io import BytesIO
from pathlib import Path

from pypdf import PdfReader, PdfWriter
from reportlab.lib import colors
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import Image, Paragraph, SimpleDocTemplate, Spacer


GUIDE = Path(__file__).resolve().parents[1] / "public" / "schedule-instructions.pdf"


def main():
    reader = PdfReader(GUIDE)
    if len(reader.pages) != 8:
        raise ValueError("Expected the eight-page illustrated schedule guide.")

    if "How the proposal is built" not in reader.pages[3].extract_text() and "How scheduling strategies work" not in reader.pages[3].extract_text():
        raise ValueError("Page 4 is not the expected scheduling-algorithm page.")
    heading = ParagraphStyle("heading", fontName="Helvetica-Bold", fontSize=20, leading=24, textColor=colors.HexColor("#183a36"))
    subheading = ParagraphStyle("subheading", fontName="Helvetica-Bold", fontSize=11, leading=14, textColor=colors.HexColor("#183a36"))
    body = ParagraphStyle("body", fontName="Helvetica", fontSize=9.5, leading=13)
    caption = ParagraphStyle("caption", fontName="Helvetica-Oblique", fontSize=8, leading=10, textColor=colors.HexColor("#465c56"))

    def illustration(page_index, image_index, width):
        image = reader.pages[page_index].images[image_index]
        result = Image(BytesIO(image.data))
        result.drawHeight = result.imageHeight * width / result.imageWidth
        result.drawWidth = width
        result.hAlign = "LEFT"
        return result

    def page(items, original):
        output = BytesIO()
        document = SimpleDocTemplate(
            output, pagesize=(float(original.mediabox.width), float(original.mediabox.height)),
            leftMargin=48, rightMargin=48, topMargin=38, bottomMargin=38,
        )
        story = []
        for item in items:
            if isinstance(item, tuple):
                style, text = item
                story.append(Paragraph(text, style))
                story.append(Spacer(1, 6 if style is body else 7))
            else:
                story.append(item)
                story.append(Spacer(1, 5))
        document.build(story)
        output.seek(0)
        replacement = PdfReader(output)
        if len(replacement.pages) != 1:
            raise ValueError("Each replacement must fit on one page.")
        return replacement.pages[0]

    inspect = [
        (heading, "Find a club and meeting"),
        (body, "1. On Schedule, select Grid. Each row is a club and each cell is a month. Under the club name, read its fairness percentage and assigned / total slots."),
        (body, "2. Open Clubs in the toolbar to choose which clubs are shown, or use the three-dot menu beside a club to hide it or show only it. Hiding changes no assignments. Generate uses the clubs shown."),
        (body, "3. Month headings and club names stay in view as you scroll. Choose Compact to fit more clubs on screen. A cover represents an assigned title; a dashed Not assigned cell is a slot without a kit. A dash means no meeting slot in that month."),
        (body, "4. Tap a cover to see its details in the side panel, then edit it there; tap a Not assigned cell to assign a book. A red border and exclamation mark indicate a conflict. Open Conflicts to see them all, and select one to find it in the grid."),
        illustration(1, 0, 480),
        (caption, "2027 demo Grid; club name obscured. Screenshots show an earlier interface."),
        (subheading, "Use the other views to check details"),
        (body, "Choose Meetings for club-by-club assignments and unassigned slots; expand a meeting for kit and loan dates. Choose Kits to group assigned meetings by physical kit. Choose Member to see exactly what one member sees. Clubs filters Grid, Meetings, Kits and their exports."),
        illustration(1, 1, 480),
        (caption, "Meetings view with a detail expanded; identifying labels obscured."),
    ]
    generate = [
        (heading, "Generate and review"),
        (body, "1. Choose the plan beside the page title, then choose clubs in Clubs. Open Generate, choose a strategy and tap Generate. At least one club must be shown."),
        (body, "2. Confirm replacement of the shown clubs' unlocked meetings. Current cadence, skipped months and meeting rules determine new dates. Locked assignments stay unless you choose Start over. Hidden clubs keep their meetings and assignments."),
        illustration(2, 0, 480),
        (caption, "Earlier interface: generation now opens from Generate, and drafts save automatically."),
        (body, "3. Review the Grid, Conflicts, fairness and unassigned meetings. Confirmation identifies locked assignments and affected checked-out or reserved kits. Highlighting a title does not change the clubs shown."),
        illustration(2, 1, 480),
        (caption, "Earlier interface after generation. Regenerate from Generate; discard the draft from the three-dot menu."),
        (body, "The result is saved as a draft that all staff can see. On the active plan, members see nothing until you tap Publish changes. Any other plan is hidden from them until you tap Activate plan. Either way, every meeting needs a kit first. The previous version is kept in History, in the three-dot menu."),
        (body, "A search-limit warning means further improvements may exist, not that the result is optimal or a gap impossible to fill. Discard draft, in the three-dot menu, returns to the plan's saved schedule."),
    ]
    items = [
        (heading, "How scheduling strategies work"),
        (body, "Choose clubs in Clubs, open Generate, choose a strategy, then tap Generate. Hiding a club does not change its assignments."),
        (subheading, "Shared first step: fill meetings"),
        (body, "Both strategies fill meetings for shown clubs using eligible ranked titles. They use final club rankings when available, otherwise combined member rankings. Already-read titles are excluded. Kits that are out now are avoided until they are due back. Other plans make no difference."),
        (body, "Full generation confirms, then replaces the shown clubs' slots, dates and unlocked assignments. Locked assignments stay unless you choose Start over. Hidden clubs are unchanged. The result is saved as a draft. Assign every club's meetings before publishing or activating."),
        (body, "Slots are considered by month; within a month, clubs with greater historical satisfaction debt go first. The search checks kit status, loans, history and actual loan windows. Current club rules set replacement dates, which remain even without a kit."),
        (subheading, "Prioritise clubs"),
        (body, "After filling meetings, this default strategy tries to improve the lowest club fairness score first, then the next lowest, without reducing coverage. It considers the club's preferred titles in rank order and favours its branch when choosing between kits of the same title. See page 5 for the fairness calculation."),
        (subheading, "Prioritise utilisation"),
        (body, "With equal coverage, this strategy seeks to use fewer distinct physical kits in the plan. It next favours popular titles, then uses club fairness to break ties. Popularity sums the eligible rankings of clubs with meetings in this plan: a first choice contributes 1, and rank r of N contributes (N - r + 1) / N. A physical kit used for several non-overlapping loans counts once; different kits of the same title count separately."),
        (body, "Other plans do not count towards usage or block loans. Less popular ranked titles can still be used. This strategy does not delete kits or guarantee that any kit can be removed from inventory."),
        (subheading, "What to expect"),
        (body, "Both strategies use bounded rearrangements, so results are practical proposals, not guaranteed global optima. Search-limit messages mean more improvements or filled meetings may be possible. Review unassigned slots and each club's fairness; utilisation may give a club a lower-ranked choice. Fairness uses the full scoring ranking, including previously read titles, even though generation excludes those titles."),
        (body, "To generate for one club, use the three-dot menu beside its name. It moves that club's meetings to its current rule and redrafts its unlocked assignments. Every 6 weeks spaces meetings 42 days apart from the first meeting of the plan; a date that lands in a skipped month moves to the next active month. Saving the club alone does not move meetings. The strategy affects ranked order; unread unranked titles can be a fallback."),
        (body, "Publishing or activating is a separate step from generating. Manual overrides can require warnings and may create infeasible schedules."),
    ]
    editor = [
        (heading, "Inspect or change a meeting"),
        (body, "1. In Grid, find the club and month. Tap a cover, then edit the meeting from the side panel, or tap Not assigned. The editor opens as a dialog; scroll inside it on a small screen."),
        (body, "2. Read Current assignment: title, kit barcode, branch, status, lock state and ready-to-due window. Red messages explain detected issues. Clear removes an unlocked assignment from the draft."),
        (body, "3. Tap Unlock before changing a locked assignment. Generating keeps locked assignments unless you choose Start over."),
        (body, "4. Tap Choose a title and kit to open the picker. Follow the next page to compare kits and apply the selection. Changes save to the draft automatically, and members see them only after you publish or activate the plan."),
        illustration(5, 0, 430),
        (caption, "2027 meeting editor: clear, lock, and choose a title and kit. Club-identifying labels obscured."),
        (body, "Date rules: an undated slot defaults to its club's meeting rule. To change a fixed date, use Move meeting; pickup and return dates are recalculated. Changing the club rule alone does not move it, but full regeneration replaces it."),
    ]
    start = [
        (heading, "Prepare a schedule"),
        (body, "A guide to the Schedule page: generate, inspect, correct and publish."),
        (subheading, "Plans"),
        (body, "A plan holds the meetings, votes and kits for a set of months. Staff and administrators create and manage plans in the Plans section at the top of Admin. Plans can overlap, so you can try several versions of the same year."),
        (body, "<b>Active:</b> members see this plan in Schedule. Only one plan is active at a time."),
        (body, "<b>Open for voting:</b> members vote on this plan in Preferences, until its deadline. Only one plan is open at a time. It can be the active plan or a different one."),
        (body, "Every other plan is visible only to staff."),
        (subheading, "Start in the right place"),
        (body, "1. Sign in from Account settings, at the top right. Changing plans and schedules needs an administrator sign-in."),
        (body, "2. In Admin, tap New plan, or use Duplicate in a plan's three-dot menu. Same dates copies everything, so you can try out changes. New dates copies votes and rankings and works out new meetings, with kits left unassigned."),
        (body, "3. To collect votes, choose Open voting and set a deadline. You can build a schedule without opening voting."),
        (body, "4. Tap Open schedule. To change plan later, use the plan name beside the Schedule title."),
        (subheading, "Before you generate"),
        (body, "On Clubs, check each club's meeting rule. On Preferences, open Progress to see which clubs have voted and whether their rankings are final. Check kit status in Circulation and lending settings in Admin."),
        (subheading, "About the screenshots"),
        (body, "Screenshots in this guide come from a 2027 demo and show an earlier interface. Use fictional information only: demo members have no password."),
    ]
    share = [
        (heading, "Share only when ready"),
        (body, "1. Review every club, meeting, fairness score and conflict. Changes save to the draft automatically, and the status beside the plan name shows when."),
        (body, "2. Give every meeting a kit. The page shows how many still need one."),
        (subheading, "Change the active plan"),
        (body, "Tap Publish changes. If there are warnings, read each one; publish despite them only if you accept every one. Members see the changes straight away."),
        (subheading, "Switch to another plan"),
        (body, "Tap Activate plan. The confirmation shows what changes for members, which kits are out now, and any warnings. Draft changes are included. It takes effect straight away, so activate next year's plan only when members no longer need this year's remaining meetings."),
        (body, "The previous plan is kept. To go back, activate it again. Kits that are out keep their due dates in Circulation."),
        (body, "To keep a draft without activating, choose Save draft to plan in the three-dot menu."),
        (subheading, "Go back to an earlier version"),
        (body, "A checkpoint is saved before each publish, save or activation. Open History in the three-dot menu to compare checkpoints and restore one into the draft."),
        (subheading, "If something is blocked"),
        (body, "<b>Publish changes or Activate plan is greyed out:</b> some meetings need a kit, or the plan changed while you were working. Follow the message at the top of the page."),
        (body, "<b>Someone else changed the plan:</b> choose Keep my draft to apply your draft on top of the changes, or discard it."),
        (body, "<b>The active plan can't be archived or deleted:</b> activate another plan first."),
        (body, "This is not a production-safe circulation workflow."),
    ]
    replacements = {0: page(start, reader.pages[0]), 7: page(share, reader.pages[7]), 1: page(inspect, reader.pages[1]), 2: page(generate, reader.pages[2]),
                    3: page(items, reader.pages[3]), 5: page(editor, reader.pages[5])}

    writer = PdfWriter()
    for index, original_page in enumerate(reader.pages):
        writer.add_page(replacements.get(index, original_page))
    output = BytesIO()
    writer.write(output)
    GUIDE.write_bytes(output.getvalue())


if __name__ == "__main__":
    main()
