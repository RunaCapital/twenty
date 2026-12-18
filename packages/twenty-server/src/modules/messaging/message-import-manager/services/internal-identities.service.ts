import { Injectable } from '@nestjs/common';

import { isDefined, isWorkDomain } from 'twenty-shared/utils';

import { ApprovedAccessDomainEntity } from 'src/engine/core-modules/approved-access-domain/approved-access-domain.entity';
import { ConnectedAccountEntity } from 'src/engine/metadata-modules/connected-account/entities/connected-account.entity';
import { WorkspaceOrmManager } from 'src/engine/twenty-orm/workspace-orm.manager';
import { InjectWorkspaceScopedRepository } from 'src/engine/twenty-orm/workspace-scoped-repository/inject-workspace-scoped-repository.decorator';
import { type WorkspaceScopedRepository } from 'src/engine/twenty-orm/workspace-scoped-repository/workspace-scoped-repository';
import { addPersonEmailFiltersToQueryBuilder } from 'src/modules/match-participant/utils/add-person-email-filters-to-query-builder';
import { getPersonEmails } from 'src/modules/match-participant/utils/get-person-emails.util';
import { type InternalIdentities } from 'src/modules/messaging/message-import-manager/types/internal-identities.type';
import { PersonWorkspaceEntity } from 'src/modules/person/standard-objects/person.workspace-entity';
import { WorkspaceMemberWorkspaceEntity } from 'src/modules/workspace-member/standard-objects/workspace-member.workspace-entity';
import { getDomainFromEmailOrThrow } from 'src/utils/get-domain-from-email-or-throw';

const getDomainOrNull = (handle: string): string | null => {
  try {
    return getDomainFromEmailOrThrow(handle).toLowerCase();
  } catch {
    return null;
  }
};

// Resolves who counts as "us" when deciding whether an email or a calendar
// event is internal:
// - the workspace's validated approved access domains;
// - every workspace member's email, and every connected account's handle and
//   aliases, whatever their domain;
// - every email of a person record that also has an email on one of the
//   domains or handles above, so a teammate who joins from another address
//   is still recognised.
// Must be called inside a workspace context.
@Injectable()
export class InternalIdentitiesService {
  constructor(
    @InjectWorkspaceScopedRepository(ApprovedAccessDomainEntity)
    private readonly approvedAccessDomainRepository: WorkspaceScopedRepository<ApprovedAccessDomainEntity>,
    @InjectWorkspaceScopedRepository(ConnectedAccountEntity)
    private readonly connectedAccountRepository: WorkspaceScopedRepository<ConnectedAccountEntity>,
    private readonly workspaceOrmManager: WorkspaceOrmManager,
  ) {}

  async getInternalIdentities({
    workspaceId,
    primaryHandle,
    participantHandles,
  }: {
    workspaceId: string;
    primaryHandle: string;
    participantHandles: (string | null | undefined)[];
  }): Promise<InternalIdentities> {
    const approvedAccessDomains =
      await this.approvedAccessDomainRepository.find(workspaceId, {
        where: { isValidated: true },
      });

    const domains = new Set(
      approvedAccessDomains
        .map(({ domain }) => domain.toLowerCase())
        .filter((domain) => isWorkDomain(domain)),
    );

    const primaryDomain = getDomainOrNull(primaryHandle);

    if (isDefined(primaryDomain)) {
      domains.add(primaryDomain);
    }

    const handles = new Set(await this.getTeamHandles(workspaceId));

    const isInternalHandle = (handle: string) => {
      const domain = getDomainOrNull(handle);

      return (
        handles.has(handle.toLowerCase()) ||
        (isDefined(domain) && domains.has(domain))
      );
    };

    const unresolvedHandles = [
      ...new Set(
        participantHandles
          .filter(isDefined)
          .map((handle) => handle.toLowerCase()),
      ),
    ].filter((handle) => handle.includes('@') && !isInternalHandle(handle));

    if (unresolvedHandles.length > 0) {
      const personRepository =
        this.workspaceOrmManager.getRepositoryWithoutPermissionChecks(
          PersonWorkspaceEntity,
        );

      const people = await addPersonEmailFiltersToQueryBuilder({
        queryBuilder: personRepository.createQueryBuilder('person'),
        emails: unresolvedHandles,
      }).getMany<PersonWorkspaceEntity>();

      for (const person of people) {
        if (isDefined(person.deletedAt)) {
          continue;
        }

        const personEmails = getPersonEmails(person.emails).map((email) =>
          email.toLowerCase(),
        );

        if (personEmails.some(isInternalHandle)) {
          personEmails.forEach((email) => handles.add(email));
        }
      }
    }

    return { domains: [...domains], handles: [...handles] };
  }

  private async getTeamHandles(workspaceId: string): Promise<string[]> {
    const workspaceMemberRepository =
      this.workspaceOrmManager.getRepositoryWithoutPermissionChecks(
        WorkspaceMemberWorkspaceEntity,
      );

    const [workspaceMembers, connectedAccounts] = await Promise.all([
      workspaceMemberRepository.find(),
      this.connectedAccountRepository.find(workspaceId),
    ]);

    return [
      ...workspaceMembers.map(({ userEmail }) => userEmail),
      ...connectedAccounts.flatMap(({ handle, handleAliases }) => [
        handle,
        ...(handleAliases ?? []),
      ]),
    ]
      .filter(isDefined)
      .map((handle) => handle.toLowerCase());
  }
}
