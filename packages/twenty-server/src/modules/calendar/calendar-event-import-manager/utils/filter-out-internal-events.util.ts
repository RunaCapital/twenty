import { isNonEmptyString } from '@sniptt/guards';

import { type FetchedCalendarEvent } from 'src/modules/calendar/common/types/fetched-calendar-event.type';
import { type InternalIdentities } from 'src/modules/messaging/message-import-manager/types/internal-identities.type';
import { filterOutInternals } from 'src/modules/messaging/message-import-manager/utils/filter-out-internals.util';

export const filterOutInternalEvents = ({
  primaryHandle,
  events,
  internalIdentities,
}: {
  primaryHandle: string;
  events: FetchedCalendarEvent[];
  internalIdentities?: InternalIdentities;
}): FetchedCalendarEvent[] =>
  filterOutInternals({
    primaryHandle,
    internalIdentities,
    items: events.map((event) => ({
      event,
      participants: [
        ...event.participants.filter(
          (participant) => !event.resourceHandles.includes(participant.handle),
        ),
        {
          handle: isNonEmptyString(event.organizerHandle)
            ? event.organizerHandle
            : null,
        },
      ],
    })),
  }).map(({ event }) => event);
