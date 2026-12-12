import { Module } from '@nestjs/common';
import { JurisdictionModule } from '../jurisdiction/jurisdiction.module';
import { StorageModule } from '../storage/storage.module';
import { CitizenController, CitizenRegistrationsController } from './citizen.controller';
import {
  CitizenLandsController,
  LandRegisterController,
  OwnershipClaimsController,
  OwnershipLedgerController,
} from './citizen-lands.controller';
import { CitizenJurisdictionService } from './citizen-jurisdiction.service';
import { CitizenRegistrationService } from './citizen-registration.service';
import { LandRegisterService } from './land-register.service';
import { MyLandsService } from './my-lands.service';
import { OwnershipClaimsService } from './ownership-claims.service';
import { OwnershipLedgerService } from './ownership-ledger.service';

/** Citizen / landowner role and government-supervised citizen land transactions. */
@Module({
  imports: [JurisdictionModule, StorageModule],
  controllers: [
    CitizenController,
    CitizenRegistrationsController,
    CitizenLandsController,
    OwnershipClaimsController,
    LandRegisterController,
    OwnershipLedgerController,
  ],
  providers: [
    CitizenJurisdictionService,
    CitizenRegistrationService,
    OwnershipLedgerService,
    LandRegisterService,
    OwnershipClaimsService,
    MyLandsService,
  ],
  exports: [CitizenJurisdictionService, OwnershipLedgerService],
})
export class CitizenModule {}
