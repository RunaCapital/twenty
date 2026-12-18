import { isDefined } from 'twenty-shared/utils';

import {
  EMPTY_INTERNAL_IDENTITIES,
  type InternalIdentities,
} from 'src/modules/messaging/message-import-manager/types/internal-identities.type';
import { getDomainFromEmailOrThrow } from 'src/utils/get-domain-from-email-or-throw';

type ItemWithParticipants = {
  participants?: { handle?: string | null }[] | null;
};

// An item is internal when every participant is a teammate: their handle is on
// the connected account's domain or on another internal domain of the
// workspace, or is itself a known internal handle.
export const filterOutInternals = <TItem extends ItemWithParticipants>({
  primaryHandle,
  items,
  internalIdentities = EMPTY_INTERNAL_IDENTITIES,
}: {
  primaryHandle: string;
  items: TItem[];
  internalIdentities?: InternalIdentities;
}): TItem[] => {
  if (items.length === 0) {
    return items;
  }

  const internalDomains = new Set(
    [
      getDomainFromEmailOrThrow(primaryHandle),
      ...internalIdentities.domains,
    ].map((domain) => domain.toLowerCase()),
  );
  const internalHandles = new Set(
    internalIdentities.handles.map((handle) => handle.toLowerCase()),
  );

  const isInternalHandle = (handle: string) =>
    internalHandles.has(handle.toLowerCase()) ||
    internalDomains.has(getDomainFromEmailOrThrow(handle).toLowerCase());

  return items.filter((item) => {
    if (!isDefined(item.participants)) {
      return true;
    }

    try {
      const isAllHandlesInternal = item.participants
        .filter((participant) => isDefined(participant.handle))
        .every(
          (participant) =>
            isDefined(participant.handle) &&
            isInternalHandle(participant.handle),
        );

      if (isAllHandlesInternal) {
        return false;
      }
    } catch {
      return true;
    }

    return true;
  });
};
