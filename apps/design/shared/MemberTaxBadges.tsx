'use client';

import { Badge } from '@repo/ui-core';

import { DESIGN_PROFILE_NAME, normalizeMemberBaseName, useAllMemberTaxStatuses, usePersonalBusinesses, usePersonalProfile } from '@/shared/design-personal-businesses';

export const MemberTaxBadges = ({ ownerName, enabled = true }: { ownerName: string; enabled?: boolean }) => {
  const personalProfile = usePersonalProfile();
  const memberTaxStatuses = useAllMemberTaxStatuses();
  const allBusinesses = usePersonalBusinesses();

  if (!enabled) return null;

  const taxStatus = ownerName === DESIGN_PROFILE_NAME ? personalProfile.taxStatus : (memberTaxStatuses[ownerName] ?? memberTaxStatuses[normalizeMemberBaseName(ownerName)]);
  const activeBusinessCount = allBusinesses.filter((business) => business.owner === ownerName && business.active).length;

  if (taxStatus === undefined && activeBusinessCount === 0) {
    return (
      <Badge variant="neutral" className="border border-dashed border-border-strong bg-transparent text-muted-foreground">
        미설정
      </Badge>
    );
  }

  if (taxStatus === 'none' && activeBusinessCount === 0) {
    return <Badge variant="neutral">해당 없음</Badge>;
  }

  return (
    <>
      {taxStatus === 'worker' ? <Badge variant="positive">근로자</Badge> : null}
      {taxStatus === 'dependent' ? <Badge variant="income">부양가족</Badge> : null}
      {activeBusinessCount > 0 ? <Badge variant="warning">{activeBusinessCount > 1 ? `사업자 ${activeBusinessCount}` : '사업자'}</Badge> : null}
    </>
  );
};
