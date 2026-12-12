import { Module } from '@nestjs/common';
import { GeographyController } from './geography.controller';
import { GeographyService } from './geography.service';
import { LandRecordConnectorRegistry } from './land-record-connectors';
import { LgdReconciliationService } from './lgd-reconciliation.service';

/** LGD administrative geography: lookups, coverage and the land-record integration register. */
@Module({
  controllers: [GeographyController],
  providers: [GeographyService, LandRecordConnectorRegistry, LgdReconciliationService],
  exports: [GeographyService, LandRecordConnectorRegistry],
})
export class GeographyModule {}
