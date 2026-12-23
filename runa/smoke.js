// Runs the real calendar import against the seeded database; only the call to
// Google is replaced. Cases A-E are from twentyhq/twenty#33857.
const { NestFactory } = require('@nestjs/core');
const { DataSource } = require('typeorm');
const { randomUUID } = require('crypto');
const dist = (path) => require(`${__dirname}/dist/${path}`);

const { QueueWorkerModule } = dist('queue-worker/queue-worker.module');
const cal = 'modules/calendar/calendar-event-import-manager/services';
const { CalendarEventsImportService } = dist(`${cal}/calendar-events-import.service`);

const CASES = [
  ['A same domain', ['colleague@acme.com'], false],
  ['B approved domain', ['partner@acme-ventures.com'], false],
  ['C workspace member on another domain', ['MEMBER'], false],
  ['D person with an internal email', ['teammate@partner-fund.com'], false],
  ['E client', ['client@customer.com'], true],
];

(async () => {
  const db = new DataSource({ type: 'postgres', url: process.env.PG_DATABASE_URL });
  await db.initialize();
  const one = async (sql, args) => (await db.query(sql, args))[0];

  const { workspaceId, id: userWorkspaceId } = await one(
    `SELECT id, "workspaceId" FROM core."userWorkspace" LIMIT 1`);
  const { databaseSchema: schema } = await one(
    `SELECT "databaseSchema" FROM core.workspace WHERE id = $1`, [workspaceId]);
  const member = await one(`SELECT "userEmail" FROM "${schema}"."workspaceMember" LIMIT 1`);

  await db.query(
    `INSERT INTO core."approvedAccessDomain" (domain, "isValidated", "workspaceId") VALUES ('acme-ventures.com', true, $1)`,
    [workspaceId]);
  await db.query(
    `INSERT INTO "${schema}".person (id, "emailsPrimaryEmail", "emailsAdditionalEmails", position)
     VALUES ($1, 'teammate@partner-fund.com', '["teammate@acme.com"]', 0)`, [randomUUID()]);
  const accountId = randomUUID();
  const channelId = randomUUID();
  await db.query(
    `INSERT INTO core."connectedAccount" (id, handle, provider, "handleAliases", "userWorkspaceId", "workspaceId")
     VALUES ($1, 'me@acme.com', 'google', '{}', $2, $3)`, [accountId, userWorkspaceId, workspaceId]);
  await db.query(
    `INSERT INTO core."calendarChannel" (id, handle, "syncStage", visibility, "isContactAutoCreationEnabled", "connectedAccountId", "workspaceId")
     VALUES ($1, 'me@acme.com', 'CALENDAR_EVENTS_IMPORT_PENDING', 'SHARE_EVERYTHING', false, $2, $3)`,
    [channelId, accountId, workspaceId]);

  const events = CASES.map(([title, others]) => ({
    id: randomUUID(), title, iCalUid: randomUUID(), description: '', location: '',
    startsAt: '2026-01-10T10:00:00Z', endsAt: '2026-01-10T11:00:00Z',
    isFullDay: false, isCanceled: false, isPrivate: false,
    conferenceLinkLabel: '', conferenceLinkUrl: '', conferenceSolution: '',
    externalCreatedAt: '2026-01-01T00:00:00Z', externalUpdatedAt: '2026-01-01T00:00:00Z',
    organizerHandle: 'me@acme.com', resourceHandles: [], status: 'confirmed',
    participants: ['me@acme.com', ...others.map((o) => (o === 'MEMBER' ? member.userEmail : o))]
      .map((handle, i) => ({ handle, displayName: handle, responseStatus: 'ACCEPTED', isOrganizer: i === 0 })),
  }));

  const app = await NestFactory.createApplicationContext(QueueWorkerModule, { logger: ['error', 'warn'] });
  const service = app.get(CalendarEventsImportService, { strict: false });
  service.calendarImportEventsService.getCalendarEvents = async () => events;
  service.calendarEventImportErrorHandlerService.handleDriverException = async (error) => { throw error; };
  await service.cacheStorage.setAdd(
    `calendar-events-to-import:${workspaceId}:${channelId}`, events.map(({ id }) => id));

  const account = await one(`SELECT * FROM core."connectedAccount" WHERE id = $1`, [accountId]);
  const channel = await one(`SELECT * FROM core."calendarChannel" WHERE id = $1`, [channelId]);
  await service.processCalendarEventsImport(channel, account, workspaceId);

  const rows = await db.query(
    `SELECT "eventExternalId" FROM "${schema}"."calendarChannelEventAssociation" WHERE "calendarChannelId" = $1`, [channelId]);
  const imported = new Set(rows.map((row) => row.eventExternalId));
  let failed = 0;
  CASES.forEach(([title, , expected], i) => {
    const actual = imported.has(events[i].id);
    if (actual !== expected) failed++;
    console.log(`${actual === expected ? 'OK  ' : 'FAIL'} ${title}: ${actual ? 'imported' : 'skipped'}`);
  });
  process.exit(failed ? 1 : 0);
})().catch((error) => { console.error(error); process.exit(2); });
