import { BadRequestException } from '@nestjs/common';
import { CitizenProfileStatus } from '@prisma/client';
import { getAccountBlockReason } from '../auth/account-status';
import { canonicalizeResidence, maskIdNumber } from './citizen-registration.service';

describe('citizen registration helpers', () => {
  it('masks identity numbers, keeping only the last four characters', () => {
    expect(maskIdNumber('123412341234')).toBe('XXXXXXXX1234');
    expect(maskIdNumber('ABCDE1234F')).toBe('XXXXXX234F');
    expect(maskIdNumber('abc-12')).toBe('XBC12');
  });

  it('canonicalises the residence to official State/UT and district names', () => {
    expect(canonicalizeResidence('maharashtra', ' pune ')).toEqual({ state: 'Maharashtra', district: 'Pune', lgdStateCode: 27, lgdDistrictCode: 490 });
    expect(() => canonicalizeResidence('maharastra', 'Pune')).toThrow(BadRequestException);
    expect(() => canonicalizeResidence('Maharashtra', 'Bengaluru Urban')).toThrow('is not a district of Maharashtra');
  });
});

describe('getAccountBlockReason for citizen accounts', () => {
  const active = { status: 'ACTIVE' as const };
  it('reports pending verification and rejection for an inactive citizen', () => {
    expect(getAccountBlockReason({ isActive: false }, active, null, CitizenProfileStatus.PENDING)).toBe(
      'CITIZEN_VERIFICATION_PENDING',
    );
    expect(getAccountBlockReason({ isActive: false }, active, null, CitizenProfileStatus.NEEDS_INFO)).toBe(
      'CITIZEN_VERIFICATION_PENDING',
    );
    expect(getAccountBlockReason({ isActive: false }, active, null, CitizenProfileStatus.REJECTED)).toBe(
      'CITIZEN_REJECTED',
    );
    expect(getAccountBlockReason({ isActive: false }, active, null, CitizenProfileStatus.SUSPENDED)).toBe(
      'USER_INACTIVE',
    );
  });

  it('lets a verified, active citizen through', () => {
    expect(getAccountBlockReason({ isActive: true }, active, null, CitizenProfileStatus.VERIFIED)).toBeNull();
  });
});
