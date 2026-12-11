import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { RehabilitationController } from './rehabilitation.controller';
import { RehabilitationService } from './rehabilitation.service';

@Module({ imports: [DatabaseModule], controllers: [RehabilitationController], providers: [RehabilitationService] })
export class RehabilitationModule {}
