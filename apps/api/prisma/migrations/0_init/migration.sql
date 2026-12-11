-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateExtension
CREATE EXTENSION IF NOT EXISTS "postgis";

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('SUPER_ADMIN', 'CENTRAL_OFFICER', 'STATE_OFFICER', 'DISTRICT_OFFICER', 'PROJECT_IMPLEMENTING_AGENCY', 'LAND_ACQUISITION_OFFICER', 'SURVEY_OFFICER', 'REVENUE_OFFICER', 'VERIFICATION_OFFICER', 'FINANCE_OFFICER', 'R_AND_R_OFFICER', 'VIEWER');

-- CreateEnum
CREATE TYPE "AccountType" AS ENUM ('GOVERNMENT_OFFICER', 'PIA_USER');

-- CreateEnum
CREATE TYPE "OrganizationType" AS ENUM ('CENTRAL_MINISTRY', 'STATE_AUTHORITY', 'DISTRICT_AUTHORITY', 'PROJECT_IMPLEMENTING_AGENCY');

-- CreateEnum
CREATE TYPE "OrganizationStatus" AS ENUM ('PENDING_APPROVAL', 'ACTIVE', 'REJECTED', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "AdminJurisdictionLevel" AS ENUM ('CENTRAL', 'STATE_AREA');

-- CreateEnum
CREATE TYPE "ApprovalRequestType" AS ENUM ('OFFICER_REGISTRATION', 'PIA_REGISTRATION', 'LAND_ACQUISITION_REQUEST');

-- CreateEnum
CREATE TYPE "ApprovalRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'ON_HOLD');

-- CreateEnum
CREATE TYPE "ProjectStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'UNDER_SCRUTINY', 'DOCUMENT_VERIFICATION', 'DISTRICT_APPROVAL', 'STATE_APPROVAL', 'CENTRAL_APPROVAL', 'NOTIFICATION_ISSUED', 'AWARD_DECLARED', 'COMPENSATION_ASSESSED', 'COMPENSATION_DISBURSED', 'POSSESSION_PENDING', 'POSSESSION_COMPLETED', 'R_AND_R_IN_PROGRESS', 'COMPLETED', 'REJECTED', 'ON_HOLD');

-- CreateEnum
CREATE TYPE "ProjectCategory" AS ENUM ('HIGHWAY', 'RAILWAY', 'IRRIGATION', 'INDUSTRIAL_CORRIDOR', 'URBAN_INFRASTRUCTURE', 'ENERGY', 'DEFENCE');

-- CreateEnum
CREATE TYPE "ParcelStatus" AS ENUM ('IDENTIFIED', 'VERIFICATION_PENDING', 'VERIFIED', 'DISPUTED', 'UNDER_ACQUISITION', 'AWARD_DECLARED', 'COMPENSATION_PENDING', 'COMPENSATION_PAID', 'POSSESSION_PENDING', 'POSSESSION_TAKEN');

-- CreateEnum
CREATE TYPE "LandType" AS ENUM ('AGRICULTURAL', 'HOMESTEAD', 'FOREST', 'COMMERCIAL', 'GOVERNMENT_WASTE');

-- CreateEnum
CREATE TYPE "OwnershipVerificationStatus" AS ENUM ('VERIFIED', 'PENDING', 'DISPUTED');

-- CreateEnum
CREATE TYPE "DocumentCategory" AS ENUM ('GAZETTE_NOTIFICATION', 'SURVEY_RECORD', 'TITLE_DOCUMENT', 'AWARD_DOCUMENT', 'COMPENSATION_DOCUMENT', 'POSSESSION_DOCUMENT', 'OBJECTION_FILING', 'R_AND_R_DOCUMENT', 'COURT_ORDER', 'PROJECT_PROPOSAL', 'OTHER');

-- CreateEnum
CREATE TYPE "DocumentVerificationStatus" AS ENUM ('PENDING', 'UNDER_REVIEW', 'VERIFIED', 'REJECTED', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "WorkflowTaskStatus" AS ENUM ('PENDING', 'IN_REVIEW', 'COMPLETED', 'REJECTED', 'ON_HOLD');

-- CreateEnum
CREATE TYPE "WorkflowPriority" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

-- CreateEnum
CREATE TYPE "WorkflowSlaStatus" AS ENUM ('ON_TRACK', 'DUE_SOON', 'OVERDUE', 'COMPLETED');

-- CreateEnum
CREATE TYPE "CompensationAssessmentStatus" AS ENUM ('ASSESSMENT_PENDING', 'UNDER_ASSESSMENT', 'ASSESSMENT_COMPLETED', 'AWARD_PENDING', 'AWARD_DECLARED', 'PAYMENT_APPROVAL_PENDING', 'PAYMENT_APPROVED', 'DISBURSEMENT_PENDING', 'PARTIALLY_DISBURSED', 'DISBURSED', 'ON_HOLD', 'DISPUTED');

-- CreateEnum
CREATE TYPE "CompensationPaymentStatus" AS ENUM ('PENDING', 'APPROVED', 'PROCESSING', 'PARTIALLY_DISBURSED', 'DISBURSED', 'FAILED', 'ON_HOLD', 'DISPUTED');

-- CreateEnum
CREATE TYPE "PossessionStatus" AS ENUM ('READY_FOR_POSSESSION', 'NOTICE_PREPARED', 'NOTICE_ISSUED', 'SCHEDULED', 'SITE_VERIFICATION', 'POSSESSION_PENDING', 'POSSESSION_TAKEN', 'CERTIFICATE_PENDING', 'CERTIFICATE_ISSUED', 'ON_HOLD', 'DISPUTED');

-- CreateEnum
CREATE TYPE "PossessionType" AS ENUM ('VOLUNTARY', 'STATUTORY', 'PARTIAL', 'FULL');

-- CreateEnum
CREATE TYPE "SiteVerificationResult" AS ENUM ('VERIFIED', 'REQUIRES_REVIEW', 'BLOCKED');

-- CreateEnum
CREATE TYPE "RAndRStatus" AS ENUM ('IDENTIFIED', 'ASSESSMENT_PENDING', 'ELIGIBILITY_REVIEW', 'ENTITLEMENT_DEFINED', 'PLAN_PREPARED', 'APPROVAL_PENDING', 'BENEFIT_APPROVED', 'BENEFIT_IN_PROGRESS', 'RELOCATION_IN_PROGRESS', 'POST_RELOCATION_VERIFICATION', 'COMPLETED', 'ON_HOLD', 'DISPUTED');

-- CreateEnum
CREATE TYPE "RAndREligibilityStatus" AS ENUM ('PENDING', 'UNDER_REVIEW', 'ELIGIBLE', 'NOT_ELIGIBLE', 'REQUIRES_DOCUMENTATION', 'DISPUTED');

-- CreateEnum
CREATE TYPE "RAndRBenefitType" AS ENUM ('HOUSING_ASSISTANCE', 'RESETTLEMENT_SITE', 'LIVELIHOOD_ASSISTANCE', 'TRANSPORT_ASSISTANCE', 'TEMPORARY_ACCOMMODATION', 'EMPLOYMENT_ASSISTANCE', 'TRAINING_ASSISTANCE', 'OTHER_ASSISTANCE');

-- CreateEnum
CREATE TYPE "RAndRBenefitStatus" AS ENUM ('NOT_STARTED', 'PLANNED', 'APPROVAL_PENDING', 'APPROVED', 'IN_PROGRESS', 'DELIVERED', 'VERIFIED', 'ON_HOLD', 'DISPUTED');

-- CreateEnum
CREATE TYPE "RelocationStatus" AS ENUM ('NOT_STARTED', 'PLANNED', 'IN_PROGRESS', 'COMPLETED', 'NOT_REQUIRED');

-- CreateEnum
CREATE TYPE "NotificationType" AS ENUM ('SYSTEM', 'WORKFLOW_ASSIGNED', 'SLA_WARNING', 'SLA_BREACH', 'STATUS_CHANGE', 'DISBURSEMENT_RECORDED', 'POSSESSION_HANDOVER', 'DOCUMENT_VERIFICATION');

-- CreateTable
CREATE TABLE "organizations" (
    "id" TEXT NOT NULL,
    "code" TEXT,
    "name" TEXT NOT NULL,
    "type" "OrganizationType" NOT NULL,
    "status" "OrganizationStatus" NOT NULL DEFAULT 'ACTIVE',
    "state" TEXT,
    "district" TEXT,
    "jurisdiction" JSONB,
    "parentId" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "organizations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "phone" TEXT,
    "accountType" "AccountType" NOT NULL DEFAULT 'GOVERNMENT_OFFICER',
    "role" "UserRole" NOT NULL,
    "designation" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "avatarUrl" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastLoginAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_sessions" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "auth_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_assignments" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "UserRole" NOT NULL,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "assignedById" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "project_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "administrative_areas" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "description" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "administrative_areas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "administrative_area_districts" (
    "id" TEXT NOT NULL,
    "administrativeAreaId" TEXT NOT NULL,
    "district" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "administrative_area_districts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "super_admin_assignments" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "administrativeAreaId" TEXT,
    "jurisdictionLevel" "AdminJurisdictionLevel" NOT NULL DEFAULT 'STATE_AREA',
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "assignedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "super_admin_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "approval_requests" (
    "id" TEXT NOT NULL,
    "requestType" "ApprovalRequestType" NOT NULL,
    "requesterUserId" TEXT,
    "organizationId" TEXT,
    "state" TEXT NOT NULL,
    "district" TEXT,
    "administrativeAreaId" TEXT,
    "assignedApproverId" TEXT,
    "status" "ApprovalRequestStatus" NOT NULL DEFAULT 'PENDING',
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMP(3),
    "reviewedById" TEXT,
    "rejectionReason" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "approval_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "category" "ProjectCategory" NOT NULL DEFAULT 'HIGHWAY',
    "status" "ProjectStatus" NOT NULL DEFAULT 'DRAFT',
    "implementingAgencyOrgId" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "districts" JSONB NOT NULL,
    "totalAreaHectares" DECIMAL(12,4) NOT NULL DEFAULT 0.0,
    "estimatedCompensationInr" DECIMAL(18,2) NOT NULL DEFAULT 0.0,
    "disbursedCompensationInr" DECIMAL(18,2) NOT NULL DEFAULT 0.0,
    "spatialBounds" JSONB,
    "notifiedOn" TIMESTAMP(3),
    "targetCompletionOn" TIMESTAMP(3),
    "metadata" JSONB,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "projects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "parcels" (
    "id" TEXT NOT NULL,
    "surveyNumber" TEXT NOT NULL,
    "khasraNumber" TEXT,
    "projectId" TEXT NOT NULL,
    "village" TEXT NOT NULL,
    "tehsil" TEXT,
    "district" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "landType" "LandType" NOT NULL DEFAULT 'AGRICULTURAL',
    "areaHectares" DECIMAL(12,4) NOT NULL,
    "status" "ParcelStatus" NOT NULL DEFAULT 'IDENTIFIED',
    "marketRateInrPerHectare" DECIMAL(14,2) NOT NULL DEFAULT 0.0,
    "compensationInr" DECIMAL(18,2) NOT NULL DEFAULT 0.0,
    "centroidLat" DECIMAL(10,7),
    "centroidLng" DECIMAL(10,7),
    "spatialGeometry" JSONB,
    "gisPolygonReference" TEXT,
    "metadata" JSONB,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "parcels_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "landowners" (
    "id" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "fatherOrSpouseName" TEXT,
    "aadhaarLast4" TEXT,
    "village" TEXT,
    "contactPhone" TEXT,
    "bankAccountLinked" BOOLEAN NOT NULL DEFAULT false,
    "isVerified" BOOLEAN NOT NULL DEFAULT false,
    "metadata" JSONB,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "landowners_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "parcel_landowners" (
    "id" TEXT NOT NULL,
    "parcelId" TEXT NOT NULL,
    "landownerId" TEXT NOT NULL,
    "ownershipPercentage" DECIMAL(5,2) NOT NULL,
    "eligibleAreaHectares" DECIMAL(12,4) NOT NULL,
    "ownershipType" TEXT DEFAULT 'SOLE_OR_JOINT',
    "verificationStatus" "OwnershipVerificationStatus" NOT NULL DEFAULT 'PENDING',
    "remarks" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "parcel_landowners_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "documents" (
    "id" TEXT NOT NULL,
    "documentNumber" TEXT,
    "title" TEXT NOT NULL,
    "category" "DocumentCategory" NOT NULL,
    "projectId" TEXT NOT NULL,
    "parcelId" TEXT,
    "fileName" TEXT NOT NULL,
    "fileType" TEXT NOT NULL,
    "fileSizeKb" INTEGER NOT NULL,
    "mimeType" TEXT,
    "storageProvider" TEXT NOT NULL DEFAULT 'MINIO_S3',
    "storageBucket" TEXT NOT NULL DEFAULT 'nlams-documents',
    "storageKey" TEXT NOT NULL,
    "checksumSha256" TEXT,
    "currentVersion" INTEGER NOT NULL DEFAULT 1,
    "isConfidential" BOOLEAN NOT NULL DEFAULT false,
    "isInternalOnly" BOOLEAN NOT NULL DEFAULT false,
    "verificationStatus" "DocumentVerificationStatus" NOT NULL DEFAULT 'PENDING',
    "uploadedById" TEXT NOT NULL,
    "verifiedById" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "remarks" TEXT,
    "metadata" JSONB,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_versions" (
    "id" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "fileName" TEXT NOT NULL,
    "fileSizeKb" INTEGER NOT NULL,
    "mimeType" TEXT,
    "storageKey" TEXT NOT NULL,
    "checksumSha256" TEXT,
    "uploadedById" TEXT NOT NULL,
    "verificationStatus" "DocumentVerificationStatus" NOT NULL DEFAULT 'PENDING',
    "remarks" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_activities" (
    "id" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "remarks" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_activities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workflow_tasks" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "currentStage" "ProjectStatus" NOT NULL,
    "targetStage" "ProjectStatus",
    "taskType" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "assignedRoleId" "UserRole" NOT NULL,
    "assignedOfficerId" TEXT NOT NULL,
    "assignedOrgId" TEXT NOT NULL,
    "status" "WorkflowTaskStatus" NOT NULL DEFAULT 'PENDING',
    "priority" "WorkflowPriority" NOT NULL DEFAULT 'MEDIUM',
    "slaDays" INTEGER NOT NULL DEFAULT 7,
    "slaStatus" "WorkflowSlaStatus" NOT NULL DEFAULT 'ON_TRACK',
    "dueAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),
    "availableActions" JSONB,
    "remarks" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "workflow_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workflow_history" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "fromStatus" TEXT,
    "toStatus" TEXT,
    "performedById" TEXT NOT NULL,
    "remarks" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workflow_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workflow_comments" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "comment" TEXT NOT NULL,
    "isInternalOnly" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workflow_comments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "compensation_assessments" (
    "id" TEXT NOT NULL,
    "assessmentNumber" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "parcelId" TEXT NOT NULL,
    "awardId" TEXT,
    "awardDate" TIMESTAMP(3),
    "awardAuthority" TEXT,
    "assessmentStatus" "CompensationAssessmentStatus" NOT NULL DEFAULT 'ASSESSMENT_PENDING',
    "paymentStatus" "CompensationPaymentStatus" NOT NULL DEFAULT 'PENDING',
    "landAreaHectares" DECIMAL(12,4) NOT NULL,
    "landClassification" TEXT NOT NULL,
    "totalMarketValueInr" DECIMAL(18,2) NOT NULL DEFAULT 0.0,
    "solatiumAmountInr" DECIMAL(18,2) NOT NULL DEFAULT 0.0,
    "additionalCompensationInr" DECIMAL(18,2) NOT NULL DEFAULT 0.0,
    "statutoryBenefitsInr" DECIMAL(18,2) NOT NULL DEFAULT 0.0,
    "deductionsInr" DECIMAL(18,2) NOT NULL DEFAULT 0.0,
    "totalAssessedAmountInr" DECIMAL(18,2) NOT NULL DEFAULT 0.0,
    "totalPayableAmountInr" DECIMAL(18,2) NOT NULL DEFAULT 0.0,
    "amountDisbursedInr" DECIMAL(18,2) NOT NULL DEFAULT 0.0,
    "amountPendingInr" DECIMAL(18,2) NOT NULL DEFAULT 0.0,
    "assessmentDate" TIMESTAMP(3),
    "awardDeclaredDate" TIMESTAMP(3),
    "approvedDate" TIMESTAMP(3),
    "assessingOfficerId" TEXT,
    "remarks" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "compensation_assessments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "landowner_compensations" (
    "id" TEXT NOT NULL,
    "assessmentId" TEXT NOT NULL,
    "parcelId" TEXT NOT NULL,
    "landownerId" TEXT NOT NULL,
    "ownershipShare" DECIMAL(5,4) NOT NULL,
    "eligibleAreaHectares" DECIMAL(12,4) NOT NULL,
    "marketValueShareInr" DECIMAL(18,2) NOT NULL DEFAULT 0.0,
    "solatiumShareInr" DECIMAL(18,2) NOT NULL DEFAULT 0.0,
    "additionalBenefitsInr" DECIMAL(18,2) NOT NULL DEFAULT 0.0,
    "deductionsInr" DECIMAL(18,2) NOT NULL DEFAULT 0.0,
    "payableAmountInr" DECIMAL(18,2) NOT NULL DEFAULT 0.0,
    "disbursedAmountInr" DECIMAL(18,2) NOT NULL DEFAULT 0.0,
    "pendingAmountInr" DECIMAL(18,2) NOT NULL DEFAULT 0.0,
    "paymentStatus" "CompensationPaymentStatus" NOT NULL DEFAULT 'PENDING',
    "bankReferenceMasked" TEXT,
    "remarks" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "landowner_compensations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "compensation_payment_transactions" (
    "id" TEXT NOT NULL,
    "assessmentId" TEXT NOT NULL,
    "entitlementId" TEXT,
    "landownerId" TEXT,
    "transactionReference" TEXT NOT NULL,
    "amountInr" DECIMAL(18,2) NOT NULL,
    "paymentStatus" "CompensationPaymentStatus" NOT NULL DEFAULT 'DISBURSED',
    "paymentMethod" TEXT NOT NULL DEFAULT 'PFMS_DBT',
    "recordedById" TEXT NOT NULL,
    "remarks" TEXT,
    "transactedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "compensation_payment_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "possession_records" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "parcelId" TEXT NOT NULL,
    "possessionStatus" "PossessionStatus" NOT NULL DEFAULT 'POSSESSION_PENDING',
    "possessionType" "PossessionType" NOT NULL DEFAULT 'STATUTORY',
    "slaStatus" "WorkflowSlaStatus" NOT NULL DEFAULT 'ON_TRACK',
    "landAreaHectares" DECIMAL(12,4) NOT NULL,
    "landClassification" TEXT NOT NULL,
    "assignedOfficerId" TEXT NOT NULL,
    "scheduledDate" TIMESTAMP(3),
    "noticeDate" TIMESTAMP(3),
    "noticeReference" TEXT,
    "noticeDocumentId" TEXT,
    "siteVerificationDate" TIMESTAMP(3),
    "siteVerificationOfficer" TEXT,
    "siteVerificationResult" "SiteVerificationResult",
    "siteObservations" TEXT,
    "possessionDate" TIMESTAMP(3),
    "certificateId" TEXT,
    "certificateDocumentId" TEXT,
    "certificateDate" TIMESTAMP(3),
    "compensationStatus" TEXT NOT NULL DEFAULT 'PENDING',
    "totalCompensationInr" DECIMAL(18,2) NOT NULL DEFAULT 0.0,
    "disbursedCompensationInr" DECIMAL(18,2) NOT NULL DEFAULT 0.0,
    "pendingCompensationInr" DECIMAL(18,2) NOT NULL DEFAULT 0.0,
    "readinessStatus" TEXT NOT NULL DEFAULT 'READY',
    "holdReason" TEXT,
    "disputeReason" TEXT,
    "remarks" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "possession_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "possession_checklist_items" (
    "id" TEXT NOT NULL,
    "possessionId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "supportingRef" TEXT,
    "isBlocking" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "possession_checklist_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "possession_timeline_events" (
    "id" TEXT NOT NULL,
    "possessionId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "remarks" TEXT,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "possession_timeline_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "possession_remarks" (
    "id" TEXT NOT NULL,
    "possessionId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "remark" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "possession_remarks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "randr_cases" (
    "id" TEXT NOT NULL,
    "caseNumber" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "status" "RAndRStatus" NOT NULL DEFAULT 'IDENTIFIED',
    "eligibilityStatus" "RAndREligibilityStatus" NOT NULL DEFAULT 'PENDING',
    "totalAffectedFamilies" INTEGER NOT NULL DEFAULT 0,
    "totalEligibleFamilies" INTEGER NOT NULL DEFAULT 0,
    "benefitsApprovedInr" DECIMAL(18,2) NOT NULL DEFAULT 0.0,
    "benefitsDeliveredInr" DECIMAL(18,2) NOT NULL DEFAULT 0.0,
    "relocationStatus" "RelocationStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "rAndRCompletionPercentage" DECIMAL(5,2) NOT NULL DEFAULT 0.0,
    "remarks" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "randr_cases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "affected_households" (
    "id" TEXT NOT NULL,
    "householdReference" TEXT NOT NULL,
    "rAndRCaseId" TEXT,
    "projectId" TEXT NOT NULL,
    "parcelId" TEXT NOT NULL,
    "headOfHouseholdName" TEXT,
    "village" TEXT NOT NULL,
    "tehsil" TEXT,
    "district" TEXT NOT NULL,
    "familySize" INTEGER NOT NULL DEFAULT 1,
    "affectedMembers" INTEGER NOT NULL DEFAULT 1,
    "vulnerableMemberCount" INTEGER NOT NULL DEFAULT 0,
    "livelihoodType" TEXT,
    "relocationRequired" BOOLEAN NOT NULL DEFAULT false,
    "documentationStatus" TEXT NOT NULL DEFAULT 'PENDING',
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "affected_households_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "randr_entitlements" (
    "id" TEXT NOT NULL,
    "rAndRCaseId" TEXT NOT NULL,
    "entitlementType" "RAndRBenefitType" NOT NULL,
    "description" TEXT NOT NULL,
    "quantityValue" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DEFINED',
    "approvalReference" TEXT,
    "approvedDate" TIMESTAMP(3),
    "deliveredDate" TIMESTAMP(3),
    "remarks" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "randr_entitlements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "randr_benefits" (
    "id" TEXT NOT NULL,
    "rAndRCaseId" TEXT NOT NULL,
    "benefitType" "RAndRBenefitType" NOT NULL,
    "status" "RAndRBenefitStatus" NOT NULL DEFAULT 'PLANNED',
    "plannedValueInr" DECIMAL(18,2) NOT NULL DEFAULT 0.0,
    "approvedValueInr" DECIMAL(18,2) NOT NULL DEFAULT 0.0,
    "deliveredValueInr" DECIMAL(18,2) NOT NULL DEFAULT 0.0,
    "deliveryDate" TIMESTAMP(3),
    "verificationDate" TIMESTAMP(3),
    "responsibleOfficerId" TEXT,
    "remarks" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "randr_benefits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" TEXT NOT NULL,
    "recipientId" TEXT NOT NULL,
    "type" "NotificationType" NOT NULL DEFAULT 'SYSTEM',
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "readAt" TIMESTAMP(3),
    "entityType" TEXT,
    "entityId" TEXT,
    "linkUrl" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" TEXT NOT NULL,
    "actorId" TEXT,
    "organizationId" TEXT,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "previousState" JSONB,
    "newState" JSONB,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "correlationId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "system_health" (
    "id" TEXT NOT NULL,
    "nodeName" TEXT NOT NULL DEFAULT 'nlams-core-api',
    "status" TEXT NOT NULL DEFAULT 'HEALTHY',
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "system_health_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "organizations_code_key" ON "organizations"("code");

-- CreateIndex
CREATE INDEX "organizations_type_idx" ON "organizations"("type");

-- CreateIndex
CREATE INDEX "organizations_status_idx" ON "organizations"("status");

-- CreateIndex
CREATE INDEX "organizations_state_district_idx" ON "organizations"("state", "district");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "users_role_idx" ON "users"("role");

-- CreateIndex
CREATE INDEX "users_accountType_idx" ON "users"("accountType");

-- CreateIndex
CREATE INDEX "users_organizationId_idx" ON "users"("organizationId");

-- CreateIndex
CREATE INDEX "users_isActive_idx" ON "users"("isActive");

-- CreateIndex
CREATE INDEX "auth_sessions_userId_idx" ON "auth_sessions"("userId");

-- CreateIndex
CREATE INDEX "auth_sessions_tokenHash_idx" ON "auth_sessions"("tokenHash");

-- CreateIndex
CREATE INDEX "project_assignments_projectId_idx" ON "project_assignments"("projectId");

-- CreateIndex
CREATE INDEX "project_assignments_userId_idx" ON "project_assignments"("userId");

-- CreateIndex
CREATE INDEX "project_assignments_isActive_idx" ON "project_assignments"("isActive");

-- CreateIndex
CREATE UNIQUE INDEX "project_assignments_projectId_userId_key" ON "project_assignments"("projectId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "administrative_areas_code_key" ON "administrative_areas"("code");

-- CreateIndex
CREATE INDEX "administrative_areas_state_idx" ON "administrative_areas"("state");

-- CreateIndex
CREATE INDEX "administrative_areas_active_idx" ON "administrative_areas"("active");

-- CreateIndex
CREATE INDEX "administrative_area_districts_administrativeAreaId_idx" ON "administrative_area_districts"("administrativeAreaId");

-- CreateIndex
CREATE INDEX "administrative_area_districts_district_idx" ON "administrative_area_districts"("district");

-- CreateIndex
CREATE UNIQUE INDEX "administrative_area_districts_administrativeAreaId_district_key" ON "administrative_area_districts"("administrativeAreaId", "district");

-- CreateIndex
CREATE INDEX "super_admin_assignments_userId_idx" ON "super_admin_assignments"("userId");

-- CreateIndex
CREATE INDEX "super_admin_assignments_administrativeAreaId_idx" ON "super_admin_assignments"("administrativeAreaId");

-- CreateIndex
CREATE INDEX "super_admin_assignments_isActive_idx" ON "super_admin_assignments"("isActive");

-- CreateIndex
CREATE INDEX "approval_requests_status_idx" ON "approval_requests"("status");

-- CreateIndex
CREATE INDEX "approval_requests_state_district_idx" ON "approval_requests"("state", "district");

-- CreateIndex
CREATE INDEX "approval_requests_administrativeAreaId_idx" ON "approval_requests"("administrativeAreaId");

-- CreateIndex
CREATE INDEX "approval_requests_assignedApproverId_idx" ON "approval_requests"("assignedApproverId");

-- CreateIndex
CREATE UNIQUE INDEX "projects_code_key" ON "projects"("code");

-- CreateIndex
CREATE INDEX "projects_status_idx" ON "projects"("status");

-- CreateIndex
CREATE INDEX "projects_state_idx" ON "projects"("state");

-- CreateIndex
CREATE INDEX "projects_implementingAgencyOrgId_idx" ON "projects"("implementingAgencyOrgId");

-- CreateIndex
CREATE INDEX "projects_category_idx" ON "projects"("category");

-- CreateIndex
CREATE INDEX "parcels_projectId_idx" ON "parcels"("projectId");

-- CreateIndex
CREATE INDEX "parcels_status_idx" ON "parcels"("status");

-- CreateIndex
CREATE INDEX "parcels_state_district_village_idx" ON "parcels"("state", "district", "village");

-- CreateIndex
CREATE INDEX "parcels_landType_idx" ON "parcels"("landType");

-- CreateIndex
CREATE UNIQUE INDEX "parcels_projectId_surveyNumber_key" ON "parcels"("projectId", "surveyNumber");

-- CreateIndex
CREATE INDEX "landowners_fullName_idx" ON "landowners"("fullName");

-- CreateIndex
CREATE INDEX "landowners_village_idx" ON "landowners"("village");

-- CreateIndex
CREATE INDEX "parcel_landowners_parcelId_idx" ON "parcel_landowners"("parcelId");

-- CreateIndex
CREATE INDEX "parcel_landowners_landownerId_idx" ON "parcel_landowners"("landownerId");

-- CreateIndex
CREATE INDEX "parcel_landowners_verificationStatus_idx" ON "parcel_landowners"("verificationStatus");

-- CreateIndex
CREATE UNIQUE INDEX "parcel_landowners_parcelId_landownerId_key" ON "parcel_landowners"("parcelId", "landownerId");

-- CreateIndex
CREATE UNIQUE INDEX "documents_documentNumber_key" ON "documents"("documentNumber");

-- CreateIndex
CREATE INDEX "documents_projectId_idx" ON "documents"("projectId");

-- CreateIndex
CREATE INDEX "documents_parcelId_idx" ON "documents"("parcelId");

-- CreateIndex
CREATE INDEX "documents_category_idx" ON "documents"("category");

-- CreateIndex
CREATE INDEX "documents_verificationStatus_idx" ON "documents"("verificationStatus");

-- CreateIndex
CREATE INDEX "document_versions_documentId_idx" ON "document_versions"("documentId");

-- CreateIndex
CREATE UNIQUE INDEX "document_versions_documentId_versionNumber_key" ON "document_versions"("documentId", "versionNumber");

-- CreateIndex
CREATE INDEX "document_activities_documentId_idx" ON "document_activities"("documentId");

-- CreateIndex
CREATE INDEX "workflow_tasks_projectId_idx" ON "workflow_tasks"("projectId");

-- CreateIndex
CREATE INDEX "workflow_tasks_status_idx" ON "workflow_tasks"("status");

-- CreateIndex
CREATE INDEX "workflow_tasks_assignedOfficerId_idx" ON "workflow_tasks"("assignedOfficerId");

-- CreateIndex
CREATE INDEX "workflow_tasks_assignedRoleId_idx" ON "workflow_tasks"("assignedRoleId");

-- CreateIndex
CREATE INDEX "workflow_tasks_dueAt_idx" ON "workflow_tasks"("dueAt");

-- CreateIndex
CREATE INDEX "workflow_tasks_slaStatus_idx" ON "workflow_tasks"("slaStatus");

-- CreateIndex
CREATE INDEX "workflow_history_taskId_idx" ON "workflow_history"("taskId");

-- CreateIndex
CREATE INDEX "workflow_history_performedById_idx" ON "workflow_history"("performedById");

-- CreateIndex
CREATE INDEX "workflow_comments_taskId_idx" ON "workflow_comments"("taskId");

-- CreateIndex
CREATE UNIQUE INDEX "compensation_assessments_assessmentNumber_key" ON "compensation_assessments"("assessmentNumber");

-- CreateIndex
CREATE INDEX "compensation_assessments_projectId_idx" ON "compensation_assessments"("projectId");

-- CreateIndex
CREATE INDEX "compensation_assessments_parcelId_idx" ON "compensation_assessments"("parcelId");

-- CreateIndex
CREATE INDEX "compensation_assessments_assessmentStatus_idx" ON "compensation_assessments"("assessmentStatus");

-- CreateIndex
CREATE INDEX "compensation_assessments_paymentStatus_idx" ON "compensation_assessments"("paymentStatus");

-- CreateIndex
CREATE INDEX "landowner_compensations_assessmentId_idx" ON "landowner_compensations"("assessmentId");

-- CreateIndex
CREATE INDEX "landowner_compensations_parcelId_idx" ON "landowner_compensations"("parcelId");

-- CreateIndex
CREATE INDEX "landowner_compensations_landownerId_idx" ON "landowner_compensations"("landownerId");

-- CreateIndex
CREATE INDEX "landowner_compensations_paymentStatus_idx" ON "landowner_compensations"("paymentStatus");

-- CreateIndex
CREATE UNIQUE INDEX "landowner_compensations_assessmentId_landownerId_key" ON "landowner_compensations"("assessmentId", "landownerId");

-- CreateIndex
CREATE UNIQUE INDEX "compensation_payment_transactions_transactionReference_key" ON "compensation_payment_transactions"("transactionReference");

-- CreateIndex
CREATE INDEX "compensation_payment_transactions_assessmentId_idx" ON "compensation_payment_transactions"("assessmentId");

-- CreateIndex
CREATE INDEX "compensation_payment_transactions_entitlementId_idx" ON "compensation_payment_transactions"("entitlementId");

-- CreateIndex
CREATE INDEX "compensation_payment_transactions_landownerId_idx" ON "compensation_payment_transactions"("landownerId");

-- CreateIndex
CREATE INDEX "compensation_payment_transactions_paymentStatus_idx" ON "compensation_payment_transactions"("paymentStatus");

-- CreateIndex
CREATE INDEX "possession_records_projectId_idx" ON "possession_records"("projectId");

-- CreateIndex
CREATE INDEX "possession_records_parcelId_idx" ON "possession_records"("parcelId");

-- CreateIndex
CREATE INDEX "possession_records_possessionStatus_idx" ON "possession_records"("possessionStatus");

-- CreateIndex
CREATE INDEX "possession_records_assignedOfficerId_idx" ON "possession_records"("assignedOfficerId");

-- CreateIndex
CREATE UNIQUE INDEX "possession_records_projectId_parcelId_key" ON "possession_records"("projectId", "parcelId");

-- CreateIndex
CREATE INDEX "possession_checklist_items_possessionId_idx" ON "possession_checklist_items"("possessionId");

-- CreateIndex
CREATE INDEX "possession_timeline_events_possessionId_idx" ON "possession_timeline_events"("possessionId");

-- CreateIndex
CREATE INDEX "possession_remarks_possessionId_idx" ON "possession_remarks"("possessionId");

-- CreateIndex
CREATE UNIQUE INDEX "randr_cases_caseNumber_key" ON "randr_cases"("caseNumber");

-- CreateIndex
CREATE INDEX "randr_cases_projectId_idx" ON "randr_cases"("projectId");

-- CreateIndex
CREATE INDEX "randr_cases_status_idx" ON "randr_cases"("status");

-- CreateIndex
CREATE INDEX "randr_cases_eligibilityStatus_idx" ON "randr_cases"("eligibilityStatus");

-- CreateIndex
CREATE UNIQUE INDEX "affected_households_householdReference_key" ON "affected_households"("householdReference");

-- CreateIndex
CREATE INDEX "affected_households_rAndRCaseId_idx" ON "affected_households"("rAndRCaseId");

-- CreateIndex
CREATE INDEX "affected_households_projectId_idx" ON "affected_households"("projectId");

-- CreateIndex
CREATE INDEX "affected_households_parcelId_idx" ON "affected_households"("parcelId");

-- CreateIndex
CREATE INDEX "randr_entitlements_rAndRCaseId_idx" ON "randr_entitlements"("rAndRCaseId");

-- CreateIndex
CREATE INDEX "randr_benefits_rAndRCaseId_idx" ON "randr_benefits"("rAndRCaseId");

-- CreateIndex
CREATE INDEX "randr_benefits_status_idx" ON "randr_benefits"("status");

-- CreateIndex
CREATE INDEX "notifications_recipientId_idx" ON "notifications"("recipientId");

-- CreateIndex
CREATE INDEX "notifications_isRead_idx" ON "notifications"("isRead");

-- CreateIndex
CREATE INDEX "notifications_createdAt_idx" ON "notifications"("createdAt");

-- CreateIndex
CREATE INDEX "audit_logs_entityType_entityId_idx" ON "audit_logs"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "audit_logs_actorId_idx" ON "audit_logs"("actorId");

-- CreateIndex
CREATE INDEX "audit_logs_organizationId_idx" ON "audit_logs"("organizationId");

-- CreateIndex
CREATE INDEX "audit_logs_createdAt_idx" ON "audit_logs"("createdAt");

-- CreateIndex
CREATE INDEX "audit_logs_correlationId_idx" ON "audit_logs"("correlationId");

-- AddForeignKey
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_assignments" ADD CONSTRAINT "project_assignments_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_assignments" ADD CONSTRAINT "project_assignments_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_assignments" ADD CONSTRAINT "project_assignments_assignedById_fkey" FOREIGN KEY ("assignedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "administrative_area_districts" ADD CONSTRAINT "administrative_area_districts_administrativeAreaId_fkey" FOREIGN KEY ("administrativeAreaId") REFERENCES "administrative_areas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "super_admin_assignments" ADD CONSTRAINT "super_admin_assignments_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "super_admin_assignments" ADD CONSTRAINT "super_admin_assignments_administrativeAreaId_fkey" FOREIGN KEY ("administrativeAreaId") REFERENCES "administrative_areas"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "super_admin_assignments" ADD CONSTRAINT "super_admin_assignments_assignedById_fkey" FOREIGN KEY ("assignedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approval_requests" ADD CONSTRAINT "approval_requests_requesterUserId_fkey" FOREIGN KEY ("requesterUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approval_requests" ADD CONSTRAINT "approval_requests_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approval_requests" ADD CONSTRAINT "approval_requests_administrativeAreaId_fkey" FOREIGN KEY ("administrativeAreaId") REFERENCES "administrative_areas"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approval_requests" ADD CONSTRAINT "approval_requests_assignedApproverId_fkey" FOREIGN KEY ("assignedApproverId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approval_requests" ADD CONSTRAINT "approval_requests_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_implementingAgencyOrgId_fkey" FOREIGN KEY ("implementingAgencyOrgId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parcels" ADD CONSTRAINT "parcels_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parcel_landowners" ADD CONSTRAINT "parcel_landowners_parcelId_fkey" FOREIGN KEY ("parcelId") REFERENCES "parcels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parcel_landowners" ADD CONSTRAINT "parcel_landowners_landownerId_fkey" FOREIGN KEY ("landownerId") REFERENCES "landowners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_parcelId_fkey" FOREIGN KEY ("parcelId") REFERENCES "parcels"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_verifiedById_fkey" FOREIGN KEY ("verifiedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_activities" ADD CONSTRAINT "document_activities_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_activities" ADD CONSTRAINT "document_activities_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_tasks" ADD CONSTRAINT "workflow_tasks_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_tasks" ADD CONSTRAINT "workflow_tasks_assignedOfficerId_fkey" FOREIGN KEY ("assignedOfficerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_tasks" ADD CONSTRAINT "workflow_tasks_assignedOrgId_fkey" FOREIGN KEY ("assignedOrgId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_history" ADD CONSTRAINT "workflow_history_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "workflow_tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_history" ADD CONSTRAINT "workflow_history_performedById_fkey" FOREIGN KEY ("performedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_comments" ADD CONSTRAINT "workflow_comments_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "workflow_tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_comments" ADD CONSTRAINT "workflow_comments_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compensation_assessments" ADD CONSTRAINT "compensation_assessments_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compensation_assessments" ADD CONSTRAINT "compensation_assessments_parcelId_fkey" FOREIGN KEY ("parcelId") REFERENCES "parcels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compensation_assessments" ADD CONSTRAINT "compensation_assessments_assessingOfficerId_fkey" FOREIGN KEY ("assessingOfficerId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "landowner_compensations" ADD CONSTRAINT "landowner_compensations_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "compensation_assessments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "landowner_compensations" ADD CONSTRAINT "landowner_compensations_parcelId_fkey" FOREIGN KEY ("parcelId") REFERENCES "parcels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "landowner_compensations" ADD CONSTRAINT "landowner_compensations_landownerId_fkey" FOREIGN KEY ("landownerId") REFERENCES "landowners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compensation_payment_transactions" ADD CONSTRAINT "compensation_payment_transactions_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "compensation_assessments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compensation_payment_transactions" ADD CONSTRAINT "compensation_payment_transactions_entitlementId_fkey" FOREIGN KEY ("entitlementId") REFERENCES "landowner_compensations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compensation_payment_transactions" ADD CONSTRAINT "compensation_payment_transactions_landownerId_fkey" FOREIGN KEY ("landownerId") REFERENCES "landowners"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compensation_payment_transactions" ADD CONSTRAINT "compensation_payment_transactions_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "possession_records" ADD CONSTRAINT "possession_records_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "possession_records" ADD CONSTRAINT "possession_records_parcelId_fkey" FOREIGN KEY ("parcelId") REFERENCES "parcels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "possession_records" ADD CONSTRAINT "possession_records_assignedOfficerId_fkey" FOREIGN KEY ("assignedOfficerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "possession_records" ADD CONSTRAINT "possession_records_noticeDocumentId_fkey" FOREIGN KEY ("noticeDocumentId") REFERENCES "documents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "possession_records" ADD CONSTRAINT "possession_records_certificateDocumentId_fkey" FOREIGN KEY ("certificateDocumentId") REFERENCES "documents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "possession_checklist_items" ADD CONSTRAINT "possession_checklist_items_possessionId_fkey" FOREIGN KEY ("possessionId") REFERENCES "possession_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "possession_timeline_events" ADD CONSTRAINT "possession_timeline_events_possessionId_fkey" FOREIGN KEY ("possessionId") REFERENCES "possession_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "possession_timeline_events" ADD CONSTRAINT "possession_timeline_events_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "possession_remarks" ADD CONSTRAINT "possession_remarks_possessionId_fkey" FOREIGN KEY ("possessionId") REFERENCES "possession_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "possession_remarks" ADD CONSTRAINT "possession_remarks_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "randr_cases" ADD CONSTRAINT "randr_cases_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "affected_households" ADD CONSTRAINT "affected_households_rAndRCaseId_fkey" FOREIGN KEY ("rAndRCaseId") REFERENCES "randr_cases"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "affected_households" ADD CONSTRAINT "affected_households_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "affected_households" ADD CONSTRAINT "affected_households_parcelId_fkey" FOREIGN KEY ("parcelId") REFERENCES "parcels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "randr_entitlements" ADD CONSTRAINT "randr_entitlements_rAndRCaseId_fkey" FOREIGN KEY ("rAndRCaseId") REFERENCES "randr_cases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "randr_benefits" ADD CONSTRAINT "randr_benefits_rAndRCaseId_fkey" FOREIGN KEY ("rAndRCaseId") REFERENCES "randr_cases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "randr_benefits" ADD CONSTRAINT "randr_benefits_responsibleOfficerId_fkey" FOREIGN KEY ("responsibleOfficerId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
