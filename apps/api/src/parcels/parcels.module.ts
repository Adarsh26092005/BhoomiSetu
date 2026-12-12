import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { ParcelsController } from './parcels.controller';
import { ParcelsService } from './parcels.service';
import { OwnershipLedgerService } from '../citizen/ownership-ledger.service';

@Module({
  imports: [DatabaseModule],
  controllers: [ParcelsController],
  providers: [ParcelsService, OwnershipLedgerService],
  exports: [ParcelsService],
})
export class ParcelsModule {}
