import { isWorkEmail } from 'twenty-shared/utils';

import { filterOutBlocklistedEvents } from 'src/modules/calendar/calendar-event-import-manager/utils/filter-out-blocklisted-events.util';
import { filterOutInternalEvents } from 'src/modules/calendar/calendar-event-import-manager/utils/filter-out-internal-events.util';
import { type FetchedCalendarEvent } from 'src/modules/calendar/common/types/fetched-calendar-event.type';
import { type InternalIdentities } from 'src/modules/messaging/message-import-manager/types/internal-identities.type';

export const filterEventsAndReturnEventsToRemove = ({
  primaryHandle,
  handleAliases,
  events,
  blocklist,
  excludePrivateEvents,
  isInternalMessagesImportEnabled,
  internalIdentities,
}: {
  primaryHandle: string;
  handleAliases: string[];
  events: FetchedCalendarEvent[];
  blocklist: string[];
  excludePrivateEvents: boolean;
  isInternalMessagesImportEnabled: boolean;
  internalIdentities?: InternalIdentities;
}): {
  filteredEvents: FetchedCalendarEvent[];
  eventsToRemove: FetchedCalendarEvent[];
} => {
  const eventsWithoutBlocklisted = filterOutBlocklistedEvents(
    [primaryHandle, ...handleAliases],
    events,
    blocklist,
  );

  const shouldFilterOutInternals =
    isWorkEmail(primaryHandle) && !isInternalMessagesImportEnabled;

  const eventsWithExternalParticipants = new Set(
    shouldFilterOutInternals
      ? filterOutInternalEvents({
          primaryHandle,
          events: eventsWithoutBlocklisted,
          internalIdentities,
        })
      : eventsWithoutBlocklisted,
  );

  const { eventsToKeep, eventsToRemove } = eventsWithoutBlocklisted.reduce(
    (
      acc: {
        eventsToKeep: FetchedCalendarEvent[];
        eventsToRemove: FetchedCalendarEvent[];
      },
      event,
    ) => {
      if (
        event.isCanceled ||
        (excludePrivateEvents && event.isPrivate) ||
        !eventsWithExternalParticipants.has(event)
      ) {
        acc.eventsToRemove.push(event);
      } else {
        acc.eventsToKeep.push(event);
      }

      return acc;
    },
    {
      eventsToKeep: [],
      eventsToRemove: [],
    },
  );

  return {
    filteredEvents: eventsToKeep,
    eventsToRemove,
  };
};
