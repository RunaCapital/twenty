import { filterEventsAndReturnEventsToRemove } from 'src/modules/calendar/calendar-event-import-manager/utils/filter-events-and-return-events-to-remove.util';
import { buildFetchedCalendarEvent } from 'src/modules/calendar/calendar-event-import-manager/utils/__tests__/build-fetched-calendar-event.test-util';
import { type FetchedCalendarEvent } from 'src/modules/calendar/common/types/fetched-calendar-event.type';
import { type InternalIdentities } from 'src/modules/messaging/message-import-manager/types/internal-identities.type';

const buildParticipant = (handle: string) => ({
  handle,
  displayName: '',
  responseStatus: 'ACCEPTED',
  isOrganizer: false,
});

const filterEvents = ({
  primaryHandle = 'me@acme.com',
  events,
  blocklist = [],
  excludePrivateEvents = false,
  isInternalMessagesImportEnabled = false,
  internalIdentities,
}: {
  primaryHandle?: string;
  events: FetchedCalendarEvent[];
  blocklist?: string[];
  excludePrivateEvents?: boolean;
  isInternalMessagesImportEnabled?: boolean;
  internalIdentities?: InternalIdentities;
}) =>
  filterEventsAndReturnEventsToRemove({
    primaryHandle,
    handleAliases: [],
    events,
    blocklist,
    excludePrivateEvents,
    isInternalMessagesImportEnabled,
    internalIdentities,
  });

describe('filterEventsAndReturnEventsToRemove', () => {
  const regularEvent = buildFetchedCalendarEvent({ id: 'regular' });
  const cancelledEvent = buildFetchedCalendarEvent({
    id: 'cancelled',
    isCanceled: true,
  });
  const privateEvent = buildFetchedCalendarEvent({
    id: 'private',
    isPrivate: true,
  });
  const internalEvent = buildFetchedCalendarEvent({
    id: 'internal',
    participants: [
      buildParticipant('me@acme.com'),
      buildParticipant('colleague@acme.com'),
    ],
  });
  const soloEvent = buildFetchedCalendarEvent({
    id: 'solo',
    participants: [],
  });

  it('should keep private events and route cancelled events to removal when private events are not excluded', () => {
    const { filteredEvents, eventsToRemove } = filterEvents({
      events: [regularEvent, cancelledEvent, privateEvent],
    });

    expect(filteredEvents).toEqual([regularEvent, privateEvent]);
    expect(eventsToRemove).toEqual([cancelledEvent]);
  });

  it('should route cancelled and private events to removal when private events are excluded', () => {
    const { filteredEvents, eventsToRemove } = filterEvents({
      events: [regularEvent, cancelledEvent, privateEvent],
      excludePrivateEvents: true,
    });

    expect(filteredEvents).toEqual([regularEvent]);
    expect(eventsToRemove).toEqual([cancelledEvent, privateEvent]);
  });

  it('should drop events with a blocklisted participant', () => {
    const { filteredEvents, eventsToRemove } = filterEvents({
      events: [buildFetchedCalendarEvent()],
      blocklist: ['john@example.com'],
    });

    expect(filteredEvents).toEqual([]);
    expect(eventsToRemove).toEqual([]);
  });

  it('should route internal and solo events to removal for a work handle so saved copies do not go stale', () => {
    const { filteredEvents, eventsToRemove } = filterEvents({
      events: [regularEvent, internalEvent, soloEvent],
    });

    expect(filteredEvents).toEqual([regularEvent]);
    expect(eventsToRemove).toEqual([internalEvent, soloEvent]);
  });

  it('should keep internal and solo events when internal import is enabled', () => {
    const { filteredEvents, eventsToRemove } = filterEvents({
      events: [regularEvent, internalEvent, soloEvent],
      isInternalMessagesImportEnabled: true,
    });

    expect(filteredEvents).toEqual([regularEvent, internalEvent, soloEvent]);
    expect(eventsToRemove).toEqual([]);
  });

  it('should keep same-domain events for a personal email handle', () => {
    const personalDomainEvent = buildFetchedCalendarEvent({
      id: 'personal-domain',
      participants: [buildParticipant('friend@gmail.com')],
    });

    const { filteredEvents } = filterEvents({
      primaryHandle: 'me@gmail.com',
      events: [personalDomainEvent],
    });

    expect(filteredEvents).toEqual([personalDomainEvent]);
  });

  it('should keep an event whose organizer is external even when every attendee is internal', () => {
    const externallyOrganizedEvent = buildFetchedCalendarEvent({
      id: 'externally-organized',
      organizerHandle: 'customer@example.com',
      participants: [buildParticipant('me@acme.com')],
    });
    const internallyOrganizedEvent = buildFetchedCalendarEvent({
      id: 'internally-organized',
      organizerHandle: 'colleague@acme.com',
      participants: [buildParticipant('me@acme.com')],
    });

    const { filteredEvents } = filterEvents({
      events: [externallyOrganizedEvent, internallyOrganizedEvent],
    });

    expect(filteredEvents).toEqual([externallyOrganizedEvent]);
  });

  it('should treat an internal event whose only other attendee is a booked room as internal', () => {
    const roomHandle = 'acme.com_188abc@resource.calendar.google.com';
    const internalEventWithRoom = buildFetchedCalendarEvent({
      id: 'internal-with-room',
      resourceHandles: [roomHandle],
      participants: [
        buildParticipant('me@acme.com'),
        buildParticipant('colleague@acme.com'),
        buildParticipant(roomHandle),
      ],
    });

    const { filteredEvents, eventsToRemove } = filterEvents({
      events: [internalEventWithRoom, regularEvent],
    });

    expect(filteredEvents).toEqual([regularEvent]);
    expect(eventsToRemove).toEqual([internalEventWithRoom]);
  });

  it('should route a cancelled internal event to removal once', () => {
    const cancelledInternalEvent = { ...internalEvent, isCanceled: true };

    const { filteredEvents, eventsToRemove } = filterEvents({
      events: [cancelledInternalEvent],
    });

    expect(filteredEvents).toEqual([]);
    expect(eventsToRemove).toEqual([cancelledInternalEvent]);
  });

  it('should treat an event with teammates on other domains or personal emails as internal', () => {
    const teamEvent = buildFetchedCalendarEvent({
      id: 'team',
      organizerHandle: 'founder@gmail.com',
      participants: [
        buildParticipant('me@acme.com'),
        buildParticipant('partner@acme-ventures.com'),
        buildParticipant('founder@gmail.com'),
      ],
    });
    const clientEvent = buildFetchedCalendarEvent({
      id: 'client',
      organizerHandle: 'founder@gmail.com',
      participants: [
        buildParticipant('me@acme.com'),
        buildParticipant('client@customer.com'),
      ],
    });

    const withoutIdentities = filterEvents({
      events: [teamEvent, clientEvent],
    });

    expect(withoutIdentities.filteredEvents).toEqual([teamEvent, clientEvent]);

    const { filteredEvents, eventsToRemove } = filterEvents({
      events: [teamEvent, clientEvent],
      internalIdentities: {
        domains: ['acme-ventures.com'],
        handles: ['founder@gmail.com'],
      },
    });

    expect(filteredEvents).toEqual([clientEvent]);
    expect(eventsToRemove).toEqual([teamEvent]);
  });
});
