import { filterOutInternals } from 'src/modules/messaging/message-import-manager/utils/filter-out-internals.util';

const item = (id: string, handles: string[]) => ({
  id,
  participants: handles.map((handle) => ({ handle })),
});

const ids = (items: { id: string }[]) => items.map(({ id }) => id);

describe('filterOutInternals', () => {
  const sameDomain = item('same-domain', ['me@acme.com', 'jane@acme.com']);
  const otherWorkspaceDomain = item('other-workspace-domain', [
    'me@acme.com',
    'joe@acme-ventures.com',
  ]);
  const teammateOnPersonalEmail = item('teammate-personal-email', [
    'me@acme.com',
    'teammate@gmail.com',
  ]);
  const external = item('external', ['me@acme.com', 'client@customer.com']);
  const mixed = item('mixed', [
    'me@acme.com',
    'teammate@gmail.com',
    'client@customer.com',
  ]);

  const items = [
    sameDomain,
    otherWorkspaceDomain,
    teammateOnPersonalEmail,
    external,
    mixed,
  ];

  it('drops only same-domain items without internal identities', () => {
    expect(
      ids(filterOutInternals({ primaryHandle: 'me@acme.com', items })),
    ).toEqual([
      'other-workspace-domain',
      'teammate-personal-email',
      'external',
      'mixed',
    ]);
  });

  it('treats other internal domains and handles as internal', () => {
    const result = filterOutInternals({
      primaryHandle: 'me@acme.com',
      items,
      internalIdentities: {
        domains: ['acme-ventures.com'],
        handles: ['Teammate@gmail.com'],
      },
    });

    expect(ids(result)).toEqual(['external', 'mixed']);
  });

  it('keeps items whose participants cannot be parsed', () => {
    const result = filterOutInternals({
      primaryHandle: 'me@acme.com',
      items: [item('broken', ['me@acme.com', 'not-an-email'])],
      internalIdentities: { domains: [], handles: [] },
    });

    expect(ids(result)).toEqual(['broken']);
  });
});
