import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

/**
 * Connector framework for State/UT land-record systems (Records of Rights, survey numbers,
 * ownership). Each State runs its own system under DILRMP and access needs that State's
 * authorisation, so NLAMS ships NO connector: one is added per State only when an authorised
 * integration exists, and it is used only while the register marks that State ACTIVE.
 *
 * A connector returns what the State system returned, labelled with its source; it never
 * fills gaps. Anything it returns is still recorded in NLAMS by the Revenue Officer through the
 * land register, so the existing verification, audit and ownership ledger apply unchanged.
 */
export interface LandRecordQuery {
  lgdStateCode: number;
  lgdDistrictCode?: number;
  lgdSubdistrictCode?: number;
  lgdVillageCode?: number;
  surveyNumber?: string;
  ulpin?: string;
}

export interface LandRecordOwner {
  name: string;
  fatherOrSpouseName?: string;
  sharePercent?: number;
}

export interface LandRecordResult {
  /** Identifier of the record in the State system (khata, RoR number, …). */
  recordRef: string;
  surveyNumber: string;
  ulpin?: string;
  areaHectares?: number;
  landClass?: string;
  owners: LandRecordOwner[];
  encumbrances?: string[];
  /** Where the record came from and when it was read, for the audit trail. */
  source: { system: string; fetchedAt: string; reference?: string };
}

export interface LandRecordConnector {
  /** LGD state code this connector serves. */
  readonly lgdStateCode: number;
  /** Name of the State system, as in the integration register. */
  readonly system: string;
  findParcel(query: LandRecordQuery): Promise<LandRecordResult[]>;
}

export type ConnectorAvailability =
  | { available: true; connector: LandRecordConnector }
  | { available: false; reason: 'NOT_INTEGRATED' | 'NOT_ACTIVE' | 'NO_CONNECTOR'; status?: string };

/** Connectors compiled into this build. Empty: none has been authorised. */
export const LAND_RECORD_CONNECTORS: readonly LandRecordConnector[] = [];

@Injectable()
export class LandRecordConnectorRegistry {
  private readonly byState: Map<number, LandRecordConnector>;

  constructor(private readonly prisma: PrismaService) {
    this.byState = new Map(LAND_RECORD_CONNECTORS.map((c) => [c.lgdStateCode, c]));
  }

  /** A connector is usable only when one exists AND the register says the integration is ACTIVE. */
  async forState(lgdStateCode: number): Promise<ConnectorAvailability> {
    const entry = await this.prisma.landRecordIntegration.findUnique({ where: { lgdStateCode }, select: { status: true, authorizationReference: true } });
    if (!entry) return { available: false, reason: 'NOT_INTEGRATED' };
    if (entry.status !== 'ACTIVE' || !entry.authorizationReference) return { available: false, reason: 'NOT_ACTIVE', status: entry.status };
    const connector = this.byState.get(lgdStateCode);
    if (!connector) return { available: false, reason: 'NO_CONNECTOR', status: entry.status };
    return { available: true, connector };
  }
}
