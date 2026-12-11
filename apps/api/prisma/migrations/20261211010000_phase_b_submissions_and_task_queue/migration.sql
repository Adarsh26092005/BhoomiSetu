-- Phase B: submission tracking, return-for-correction and the unassigned-task queue.
-- Additive only: one new enum, one new table, and two task columns made nullable.
-- No existing row is changed. Review before applying to a real database.

-- CreateEnum
CREATE TYPE "ProjectSubmissionOutcome" AS ENUM ('PENDING', 'ACCEPTED', 'RETURNED', 'REJECTED');

-- A task may wait in the unassigned queue until an administrator assigns it.
-- Existing tasks all keep their officer and office.
ALTER TABLE "workflow_tasks" ALTER COLUMN "assignedOfficerId" DROP NOT NULL,
ALTER COLUMN "assignedOrgId" DROP NOT NULL;

-- Every submission of a proposal (maker) and the decision on it (checker).
CREATE TABLE "project_submissions" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "outcome" "ProjectSubmissionOutcome" NOT NULL DEFAULT 'PENDING',
    "submittedById" TEXT NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "snapshot" JSONB NOT NULL,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionRemarks" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "project_submissions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "project_submissions_outcome_idx" ON "project_submissions"("outcome");

-- CreateIndex
CREATE INDEX "project_submissions_submittedById_idx" ON "project_submissions"("submittedById");

-- CreateIndex
CREATE UNIQUE INDEX "project_submissions_projectId_version_key" ON "project_submissions"("projectId", "version");

-- AddForeignKey
ALTER TABLE "project_submissions" ADD CONSTRAINT "project_submissions_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_submissions" ADD CONSTRAINT "project_submissions_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_submissions" ADD CONSTRAINT "project_submissions_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
