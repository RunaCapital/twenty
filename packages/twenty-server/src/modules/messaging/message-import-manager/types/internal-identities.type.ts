// Email domains and handles that belong to the workspace's own team, on top
// of the connected account's own domain. Values are lowercase.
export type InternalIdentities = {
  domains: string[];
  handles: string[];
};

export const EMPTY_INTERNAL_IDENTITIES: InternalIdentities = {
  domains: [],
  handles: [],
};
