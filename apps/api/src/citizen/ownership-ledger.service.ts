import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash } from 'crypto';
import { PrismaService } from '../database/prisma.service';

/** prevHash of the first entry. */
export const LEDGER_GENESIS_HASH = '0'.repeat(64);
/** Serialises ledger appends across connections (pg_advisory_xact_lock key). */
const LEDGER_LOCK_KEY = 7_420_261_212;

export type LedgerEventType =
  | 'PARCEL_RECORDED'
  | 'PARCEL_CORRECTED'
  | 'ENCUMBRANCE_RECORDED'
  | 'ENCUMBRANCE_RELEASED'
  | 'OWNERSHIP_LINKED'
  | 'OWNERSHIP_TRANSFERRED'
  | 'ACQUISITION_LAND_SELECTED'
  | 'ACQUISITION_STAGE';

/** JSON with object keys sorted at every level, so the same data always hashes the same. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value ?? null);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const obj = value as Record<string, unknown>;
  return `{${Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`)
    .join(',')}}`;
}

const sha256 = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');

export function ledgerHash(prevHash: string, sequence: number, eventType: string, payload: unknown): string {
  return sha256(`${prevHash}|${sequence}|${eventType}|${canonicalJson(payload)}`);
}

/**
 * Tamper-evident, append-only ownership ledger (plan §6.4): every land-register and ownership event
 * is chained to the previous one by SHA-256. The table is append-only at the database level, and
 * `verify()` recomputes the whole chain, so any edit to a past entry is detectable.
 *
 * Payloads carry identifiers and facts (shares, areas, references), never personal data.
 */
@Injectable()
export class OwnershipLedgerService {
  constructor(private readonly prisma: PrismaService) {}

  /** Appends one event inside the caller's transaction (so it commits or rolls back with it). */
  async append(
    tx: Prisma.TransactionClient,
    event: { eventType: LedgerEventType; parcelId: string | null; entityId: string; payload: Record<string, unknown> },
  ) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${LEDGER_LOCK_KEY}::bigint)`;
    const last = await tx.ownershipLedger.findFirst({ orderBy: { sequence: 'desc' }, select: { sequence: true, hash: true } });
    const sequence = (last?.sequence ?? 0) + 1;
    const prevHash = last?.hash ?? LEDGER_GENESIS_HASH;
    // Round-trip through JSON so what is hashed is exactly what jsonb stores (dates → strings etc.).
    const payload = JSON.parse(JSON.stringify(event.payload)) as Record<string, unknown>;
    return tx.ownershipLedger.create({
      data: {
        sequence,
        eventType: event.eventType,
        parcelId: event.parcelId,
        entityId: event.entityId,
        payload: payload as Prisma.InputJsonValue,
        payloadHash: sha256(canonicalJson(payload)),
        prevHash,
        hash: ledgerHash(prevHash, sequence, event.eventType, payload),
      },
    });
  }

  /** Recomputes the chain from the first entry; reports the first entry that does not match. */
  async verify() {
    let prevHash = LEDGER_GENESIS_HASH;
    let expectedSequence = 1;
    let checked = 0;
    let cursor = 0;
    for (;;) {
      const batch = await this.prisma.ownershipLedger.findMany({
        where: { sequence: { gt: cursor } },
        orderBy: { sequence: 'asc' },
        take: 500,
      });
      if (batch.length === 0) break;
      for (const e of batch) {
        const problems: string[] = [];
        if (e.sequence !== expectedSequence) problems.push(`sequence gap (expected ${expectedSequence})`);
        if (e.prevHash !== prevHash) problems.push('prevHash does not match the previous entry');
        if (e.payloadHash !== sha256(canonicalJson(e.payload))) problems.push('payload was altered');
        if (e.hash !== ledgerHash(e.prevHash, e.sequence, e.eventType, e.payload)) problems.push('hash mismatch');
        if (problems.length) {
          return { valid: false, entriesChecked: checked, brokenAt: e.sequence, problems };
        }
        prevHash = e.hash;
        expectedSequence = e.sequence + 1;
        cursor = e.sequence;
        checked++;
      }
    }
    return { valid: true, entriesChecked: checked, lastHash: checked ? prevHash : null };
  }

  async historyForParcel(parcelId: string) {
    return this.prisma.ownershipLedger.findMany({
      where: { parcelId },
      orderBy: { sequence: 'asc' },
      select: { sequence: true, eventType: true, entityId: true, hash: true, prevHash: true, payload: true, createdAt: true },
    });
  }
}
