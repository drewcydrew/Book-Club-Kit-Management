const titleColumns = `id,name,author,isbn,pages,genres,notes,large_print AS "largePrint",audio,cover_url AS "coverUrl",publisher,synopsis,date_published AS "datePublished",binding,language,revision,
  ARRAY(SELECT label_id FROM title_label_assignments WHERE title_id=titles.id ORDER BY label_id) AS "labelIds"`;
const clubColumns = 'id,name,branch,size,cadence,meeting_weekday AS "meetingWeekday",meeting_occurrence AS "meetingOccurrence",pickup_offset_days AS "pickupOffsetDays",skip_months AS "skipMonths",pickup,address,revision';
// A plan's own columns. status is legacy: it follows the active and voting flags (migration 030).
const cycleColumns = `id,name,to_char(deadline,'YYYY-MM-DD') AS deadline,to_char(starts_on,'YYYY-MM-DD') AS "startsOn",to_char(ends_on,'YYYY-MM-DD') AS "endsOn",
  is_active AS active,voting_open AS "votingOpen",first_activated_at IS NOT NULL AS "wasActive",status,revision`;
// loan is who has a kit that is out, as recorded at pickup. It is null for any other kit.
const kitSelect = `SELECT k.id,k.title_id AS "titleId",k.branch,k.copies,k.extras,k.revision,k.status,
  (SELECT identifier FROM kit_identifiers WHERE kit_id=k.id AND kind='kit') AS barcode,
  ARRAY(SELECT identifier FROM kit_identifiers WHERE kit_id=k.id AND kind='copy' ORDER BY identifier) AS components,
  ARRAY(SELECT label_id FROM title_label_assignments WHERE title_id=k.title_id ORDER BY label_id) AS "labelIds",
  (SELECT jsonb_build_object('clubId',l.club_id,'ready',to_char(l.ready,'YYYY-MM-DD'),'due',to_char(l.due,'YYYY-MM-DD'),'assignmentId',l.assignment_id)
    FROM kit_loans l WHERE l.kit_id=k.id AND k.status='out') AS loan
  FROM kits k`;
const linksSelect = 'SELECT club_id AS "clubId",kit_id AS "kitId" FROM club_kits ORDER BY club_id,kit_id';

module.exports = { titleColumns, clubColumns, cycleColumns, kitSelect, linksSelect };
