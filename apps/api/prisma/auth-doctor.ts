/**
 * NLAMS Auth Doctor — finds accounts that cannot log in, and explains why.
 *
 *   npm run auth:doctor            (read-only report, changes nothing)
 *   npm run auth:doctor -- --fix   (applies ONLY the safe repairs listed below)
 *
 * Safe repair applied by --fix:
 *   - Users with role PROJECT_IMPLEMENTING_AGENCY in a PROJECT_IMPLEMENTING_AGENCY
 *     organisation but accountType GOVERNMENT_OFFICER are changed to PIA_USER
 *     (the old seed created them this way; they could not use the Agency portal).
 *
 * Everything else is reported only, because the right action is an
 * administrator decision (approve, re-activate, merge, etc.).
 * Emails are masked in the output.
 */
import {
  AccountType,
  ApprovalRequestStatus,
  OrganizationStatus,
  OrganizationType,
  PrismaClient,
  UserRole,
} from '@prisma/client';

const prisma = new PrismaClient();
const FIX = process.argv.includes('--fix');

const mask = (email: string) => email.replace(/^(.{3}).*(@.*)$/, '$1***$2');

async function main() {
  const users = await prisma.user.findMany({
    include: {
      organization: { select: { id: true, name: true, type: true, status: true } },
      requestedApprovalRequests: {
        orderBy: { submittedAt: 'desc' },
        take: 1,
        select: { id: true, status: true, requestType: true },
      },
    },
  });

  const findings: string[] = [];
  const piaTypeFixes: string[] = [];

  for (const u of users) {
    const who = `${mask(u.email)} (${u.role})`;
    const latest = u.requestedApprovalRequests[0];

    if (u.email !== u.email.trim().toLowerCase()) {
      findings.push(`${who}: stored email is not lower-case/trimmed; login lower-cases input, so this account can never log in.`);
    }
    if (
      u.role === UserRole.PROJECT_IMPLEMENTING_AGENCY &&
      u.accountType === AccountType.GOVERNMENT_OFFICER
    ) {
      if (u.organization.type === OrganizationType.PROJECT_IMPLEMENTING_AGENCY) {
        piaTypeFixes.push(u.id);
        findings.push(`${who}: PIA role but accountType GOVERNMENT_OFFICER; rejected by the Agency portal. [fixable with --fix]`);
      } else {
        findings.push(`${who}: PIA role but belongs to non-PIA organisation "${u.organization.name}"; needs an administrator decision.`);
      }
    }
    if (u.accountType === AccountType.PIA_USER && u.organization.type !== OrganizationType.PROJECT_IMPLEMENTING_AGENCY) {
      findings.push(`${who}: PIA_USER account in non-PIA organisation "${u.organization.name}".`);
    }
    if (u.isActive && u.organization.status !== OrganizationStatus.ACTIVE) {
      findings.push(`${who}: account active but organisation "${u.organization.name}" is ${u.organization.status}; login is blocked until the organisation is approved/re-activated.`);
    }
    if (!u.isActive && latest?.status === ApprovalRequestStatus.APPROVED) {
      findings.push(`${who}: request was APPROVED but the account is inactive (e.g. deactivated later, or locked by the old organisation-suspension bug). An administrator can re-activate it from User Management.`);
    }
    if (u.isActive && (latest?.status === ApprovalRequestStatus.PENDING || latest?.status === ApprovalRequestStatus.ON_HOLD)) {
      findings.push(`${who}: account is active although its access request is still ${latest.status}.`);
    }
    if (!u.isActive && latest?.status === ApprovalRequestStatus.ON_HOLD) {
      findings.push(`${who}: access request is ON_HOLD; it can now be approved or rejected (previously this was a dead end).`);
    }
  }

  const dupEmails = await prisma.$queryRaw<{ e: string; n: bigint }[]>`
    SELECT lower(trim(email)) AS e, count(*) AS n FROM users GROUP BY 1 HAVING count(*) > 1`;
  for (const d of dupEmails) {
    findings.push(`Duplicate email (case/whitespace variants): ${mask(d.e)} x${d.n}`);
  }

  const dupOrgs = await prisma.$queryRaw<{ name: string; type: string; n: bigint }[]>`
    SELECT lower(trim(name)) AS name, type::text AS type, count(*) AS n
    FROM organizations GROUP BY 1, 2 HAVING count(*) > 1`;
  for (const d of dupOrgs) {
    findings.push(`Organisation name used ${d.n} times for type ${d.type}: "${d.name}" (officers may be split across them).`);
  }

  console.log(`NLAMS Auth Doctor: checked ${users.length} users.`);
  if (findings.length === 0) {
    console.log('No account-state problems found.');
  } else {
    console.log(`${findings.length} finding(s):`);
    findings.forEach((f, i) => console.log(`  ${i + 1}. ${f}`));
  }

  if (piaTypeFixes.length > 0) {
    if (FIX) {
      const res = await prisma.user.updateMany({
        where: { id: { in: piaTypeFixes } },
        data: { accountType: AccountType.PIA_USER },
      });
      await prisma.auditLog.createMany({
        data: piaTypeFixes.map((id) => ({
          action: 'AUTH_DOCTOR_FIX_ACCOUNT_TYPE',
          entityType: 'User',
          entityId: id,
          previousState: { accountType: AccountType.GOVERNMENT_OFFICER },
          newState: { accountType: AccountType.PIA_USER },
        })),
      });
      console.log(`--fix: corrected accountType on ${res.count} PIA user(s) (audited).`);
    } else {
      console.log(`Run with --fix to correct accountType on ${piaTypeFixes.length} PIA user(s).`);
    }
  }
}

main()
  .catch((e) => {
    console.error('Auth doctor failed:', e instanceof Error ? e.message : e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
