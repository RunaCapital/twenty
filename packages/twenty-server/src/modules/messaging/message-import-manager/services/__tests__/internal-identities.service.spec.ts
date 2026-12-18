import { Test } from '@nestjs/testing';

import { ApprovedAccessDomainEntity } from 'src/engine/core-modules/approved-access-domain/approved-access-domain.entity';
import { ConnectedAccountEntity } from 'src/engine/metadata-modules/connected-account/entities/connected-account.entity';
import { WorkspaceOrmManager } from 'src/engine/twenty-orm/workspace-orm.manager';
import { getWorkspaceScopedRepositoryToken } from 'src/engine/twenty-orm/workspace-scoped-repository/get-workspace-scoped-repository-token.util';
import { InternalIdentitiesService } from 'src/modules/messaging/message-import-manager/services/internal-identities.service';
import { PersonWorkspaceEntity } from 'src/modules/person/standard-objects/person.workspace-entity';

const WORKSPACE_ID = '20202020-0000-4000-8000-000000000000';

const buildPerson = (
  primaryEmail: string,
  additionalEmails: string[] = [],
  deletedAt: string | null = null,
) => ({ emails: { primaryEmail, additionalEmails }, deletedAt });

describe('InternalIdentitiesService', () => {
  let service: InternalIdentitiesService;
  let people: ReturnType<typeof buildPerson>[];
  let personQueryEmails: string[];

  beforeEach(async () => {
    people = [];
    personQueryEmails = [];

    type QueryBuilderMock = {
      where: jest.Mock;
      andWhere: jest.Mock;
      orWhere: jest.Mock;
      withDeleted: jest.Mock;
      getMany: jest.Mock;
    };

    const queryBuilder: QueryBuilderMock = {
      where: jest.fn((_clause: string, params: { emails: string[] }) => {
        personQueryEmails = params.emails;

        return queryBuilder;
      }),
      andWhere: jest.fn(() => queryBuilder),
      orWhere: jest.fn(() => queryBuilder),
      withDeleted: jest.fn(() => queryBuilder),
      getMany: jest.fn(async () => people),
    };

    const module = await Test.createTestingModule({
      providers: [
        InternalIdentitiesService,
        {
          provide: getWorkspaceScopedRepositoryToken(
            ApprovedAccessDomainEntity,
          ),
          useValue: {
            find: jest.fn().mockResolvedValue([
              { domain: 'acme-ventures.com', isValidated: true },
              { domain: 'gmail.com', isValidated: true },
            ]),
          },
        },
        {
          provide: getWorkspaceScopedRepositoryToken(ConnectedAccountEntity),
          useValue: {
            find: jest
              .fn()
              .mockResolvedValue([
                { handle: 'me@acme.com', handleAliases: ['Me@Acme-Alias.com'] },
              ]),
          },
        },
        {
          provide: WorkspaceOrmManager,
          useValue: {
            getRepositoryWithoutPermissionChecks: jest.fn((entity) =>
              entity === PersonWorkspaceEntity
                ? { createQueryBuilder: () => queryBuilder }
                : {
                    find: jest
                      .fn()
                      .mockResolvedValue([
                        { userEmail: 'founder@gmail.com' },
                        { userEmail: null },
                      ]),
                  },
            ),
          },
        },
      ],
    }).compile();

    service = module.get(InternalIdentitiesService);
  });

  it('collects validated work domains, members and connected account handles', async () => {
    const identities = await service.getInternalIdentities({
      workspaceId: WORKSPACE_ID,
      primaryHandle: 'me@acme.com',
      participantHandles: [],
    });

    expect(identities.domains.sort()).toEqual([
      'acme-ventures.com',
      'acme.com',
    ]);
    expect(identities.handles.sort()).toEqual([
      'founder@gmail.com',
      'me@acme-alias.com',
      'me@acme.com',
    ]);
  });

  it('adds every email of a person who also has an internal email', async () => {
    people = [
      buildPerson('advisor@partner-fund.com', ['advisor@acme.com']),
      buildPerson('client@customer.com'),
      buildPerson('former@gmail.com', ['former@acme.com'], '2026-01-01'),
    ];

    const identities = await service.getInternalIdentities({
      workspaceId: WORKSPACE_ID,
      primaryHandle: 'me@acme.com',
      participantHandles: [
        'me@acme.com',
        'Advisor@Partner-Fund.com',
        'client@customer.com',
        'former@gmail.com',
        'not-an-email',
      ],
    });

    expect(personQueryEmails).toEqual([
      'advisor@partner-fund.com',
      'client@customer.com',
      'former@gmail.com',
    ]);
    expect(identities.handles).toEqual(
      expect.arrayContaining(['advisor@partner-fund.com', 'advisor@acme.com']),
    );
    expect(identities.handles).not.toContain('client@customer.com');
    expect(identities.handles).not.toContain('former@gmail.com');
  });
});
