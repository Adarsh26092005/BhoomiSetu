import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import configuration from './config/configuration';
import redisConfig from './config/redis.config';
import { validateEnv } from './config/env.validation';
import { DatabaseModule } from './database/database.module';
import { HealthModule } from './health/health.module';
import { AuthModule } from './auth/auth.module';
import { JurisdictionModule } from './jurisdiction/jurisdiction.module';
import { OrganizationsModule } from './organizations/organizations.module';
import { UsersModule } from './users/users.module';
import { ProjectsModule } from './projects/projects.module';
import { ParcelsModule } from './parcels/parcels.module';
import { WorkflowModule } from './workflow/workflow.module';
import { DocumentsModule } from './documents/documents.module';
import { AuditModule } from './audit/audit.module';
import { CompensationModule } from './compensation/compensation.module';
import { PossessionModule } from './possession/possession.module';
import { RehabilitationModule } from './rehabilitation/rehabilitation.module';
import { NotificationsModule } from './notifications/notifications.module';
import { PublicStatsModule } from './public-stats/public-stats.module';
import { CitizenModule } from './citizen/citizen.module';
import { GeographyModule } from './geography/geography.module';
import { JwtAuthGuard } from './auth/guards/jwt-auth.guard';
import { RolesGuard } from './auth/guards/roles.guard';
import { CitizenAccessGuard } from './auth/guards/citizen-access.guard';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration, redisConfig],
      validate: validateEnv,
      envFilePath: ['.env.local', '.env'],
    }),
    DatabaseModule,
    HealthModule,
    AuthModule,
    JurisdictionModule,
    OrganizationsModule,
    UsersModule,
    ProjectsModule,
    ParcelsModule,
    WorkflowModule,
    DocumentsModule,
    AuditModule,
    CompensationModule,
    PossessionModule,
    RehabilitationModule,
    NotificationsModule,
    PublicStatsModule,
    CitizenModule,
    GeographyModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
    {
      // After authentication: citizens may only reach routes marked @CitizenRoute().
      provide: APP_GUARD,
      useClass: CitizenAccessGuard,
    },
  ],
})
export class AppModule {}
