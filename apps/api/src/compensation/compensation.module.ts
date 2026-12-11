import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { CompensationController } from './compensation.controller';
import { CompensationService } from './compensation.service';

@Module({ imports: [DatabaseModule], controllers: [CompensationController], providers: [CompensationService] })
export class CompensationModule {}
