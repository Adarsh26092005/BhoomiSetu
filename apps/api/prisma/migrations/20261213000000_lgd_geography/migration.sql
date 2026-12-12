-- CreateEnum
CREATE TYPE "AdminUnitLevel" AS ENUM ('STATE', 'DISTRICT', 'SUBDISTRICT', 'BLOCK', 'VILLAGE', 'PANCHAYAT', 'URBAN_LOCAL_BODY', 'WARD');

-- CreateEnum
CREATE TYPE "DataSyncStatus" AS ENUM ('RUNNING', 'SUCCEEDED', 'FAILED', 'SKIPPED');

-- CreateEnum
CREATE TYPE "LandRecordIntegrationStatus" AS ENUM ('NOT_INTEGRATED', 'REQUESTED', 'AUTHORIZED', 'ACTIVE', 'SUSPENDED');

-- CreateTable
CREATE TABLE "data_sources" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "publisher" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "upstreamUrl" TEXT,
    "licence" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "data_sources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "data_sync_runs" (
    "id" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "dataset" TEXT NOT NULL,
    "observedOn" DATE,
    "identity" TEXT,
    "sha256" TEXT,
    "status" "DataSyncStatus" NOT NULL DEFAULT 'RUNNING',
    "rowsRead" INTEGER NOT NULL DEFAULT 0,
    "inserted" INTEGER NOT NULL DEFAULT 0,
    "updated" INTEGER NOT NULL DEFAULT 0,
    "unchanged" INTEGER NOT NULL DEFAULT 0,
    "retired" INTEGER NOT NULL DEFAULT 0,
    "rejected" INTEGER NOT NULL DEFAULT 0,
    "rejectSample" JSONB,
    "error" TEXT,
    "triggeredById" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "data_sync_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_units" (
    "id" TEXT NOT NULL,
    "level" "AdminUnitLevel" NOT NULL,
    "lgdCode" INTEGER NOT NULL,
    "version" INTEGER,
    "name" TEXT NOT NULL,
    "nameLocal" TEXT,
    "stateCode" INTEGER NOT NULL,
    "districtCode" INTEGER,
    "subdistrictCode" INTEGER,
    "blockCode" INTEGER,
    "panchayatCode" INTEGER,
    "parentId" TEXT,
    "census2001Code" TEXT,
    "census2011Code" TEXT,
    "category" TEXT,
    "localBodyTypeCode" INTEGER,
    "contentHash" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "firstSeenOn" DATE NOT NULL,
    "lastSeenOn" DATE NOT NULL,
    "retiredAt" TIMESTAMP(3),
    "sourceId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "admin_units_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "land_record_integrations" (
    "id" TEXT NOT NULL,
    "lgdStateCode" INTEGER NOT NULL,
    "stateName" TEXT NOT NULL,
    "recordSystem" TEXT,
    "portalUrl" TEXT,
    "status" "LandRecordIntegrationStatus" NOT NULL DEFAULT 'NOT_INTEGRATED',
    "authorizationReference" TEXT,
    "coverageNotes" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "land_record_integrations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "data_sync_runs_sourceId_dataset_startedAt_idx" ON "data_sync_runs"("sourceId", "dataset", "startedAt");

-- CreateIndex
CREATE INDEX "data_sync_runs_status_idx" ON "data_sync_runs"("status");

-- CreateIndex
CREATE INDEX "admin_units_parentId_name_idx" ON "admin_units"("parentId", "name");

-- CreateIndex
CREATE INDEX "admin_units_level_stateCode_idx" ON "admin_units"("level", "stateCode");

-- CreateIndex
CREATE INDEX "admin_units_level_districtCode_idx" ON "admin_units"("level", "districtCode");

-- CreateIndex
CREATE INDEX "admin_units_level_subdistrictCode_idx" ON "admin_units"("level", "subdistrictCode");

-- CreateIndex
CREATE UNIQUE INDEX "admin_units_level_lgdCode_key" ON "admin_units"("level", "lgdCode");

-- CreateIndex
CREATE UNIQUE INDEX "land_record_integrations_lgdStateCode_key" ON "land_record_integrations"("lgdStateCode");

-- AddForeignKey
ALTER TABLE "data_sync_runs" ADD CONSTRAINT "data_sync_runs_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "data_sources"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_units" ADD CONSTRAINT "admin_units_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "admin_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_units" ADD CONSTRAINT "admin_units_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "data_sources"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Administrative units are retired (isActive=false, retiredAt), never deleted.
CREATE OR REPLACE FUNCTION nlams_admin_units_no_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'admin_units rows are never deleted; retire the unit instead'; END; $$;
CREATE TRIGGER admin_units_no_delete BEFORE DELETE ON "admin_units" FOR EACH ROW EXECUTE FUNCTION nlams_admin_units_no_delete();
