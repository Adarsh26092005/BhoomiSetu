import { Module } from '@nestjs/common';
import { ProjectsController } from './projects.controller';
import { ProjectsService } from './projects.service';
import { WorkflowModule } from '../workflow/workflow.module';
import { ProjectReadinessService } from './project-readiness.service';
import { OwnershipLedgerService } from '../citizen/ownership-ledger.service';
import { ProjectLandController } from './project-land.controller';
import { ProjectLandService } from './project-land.service';

@Module({
  imports: [WorkflowModule],
  controllers: [ProjectsController, ProjectLandController],
  providers: [ProjectsService, ProjectReadinessService, ProjectLandService, OwnershipLedgerService],
  exports: [ProjectsService, ProjectReadinessService],
})
export class ProjectsModule {}
