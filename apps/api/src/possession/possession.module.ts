import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { PossessionController } from './possession.controller';
import { PossessionService } from './possession.service';

@Module({ imports: [DatabaseModule], controllers: [PossessionController], providers: [PossessionService] })
export class PossessionModule {}
