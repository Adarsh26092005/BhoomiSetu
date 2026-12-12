-- Citizen / landowner role and government-supervised citizen land transactions.
-- Additive: existing acquisition data is unchanged (parcels.projectId becomes optional;
-- parcel_landowners gains history columns, every existing row stays active).


-- CreateEnum
CREATE TYPE "CitizenProfileStatus" AS ENUM ('PENDING', 'NEEDS_INFO', 'VERIFIED', 'REJECTED', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "OwnershipClaimStatus" AS ENUM ('PENDING', 'NEEDS_INFO', 'VERIFIED', 'REJECTED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "CitizenLinkStatus" AS ENUM ('ACTIVE', 'REVOKED');

-- CreateEnum
CREATE TYPE "EncumbranceType" AS ENUM ('MORTGAGE', 'LIEN', 'COURT_STAY', 'GOVERNMENT_RESTRICTION', 'OTHER');

-- CreateEnum
CREATE TYPE "ListingStatus" AS ENUM ('PENDING_REVIEW', 'NEEDS_INFO', 'PUBLISHED', 'REJECTED', 'WITHDRAWN', 'UNDER_TRANSACTION', 'SOLD');

-- CreateEnum
CREATE TYPE "ConsentStatus" AS ENUM ('PENDING', 'GIVEN', 'REFUSED');

-- CreateEnum
CREATE TYPE "OfferStatus" AS ENUM ('PENDING', 'COUNTERED', 'ACCEPTED', 'REJECTED', 'WITHDRAWN', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "OfferEventType" AS ENUM ('OFFERED', 'COUNTERED', 'ACCEPTED', 'REJECTED', 'WITHDRAWN', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "TransactionCaseStatus" AS ENUM ('PURCHASE_REQUESTED', 'SELLER_ACCEPTED', 'OFFICER_REVIEW', 'DOCUMENT_VERIFICATION', 'APPOINTMENT_SCHEDULED', 'LEGAL_REGISTRATION_PENDING', 'REGISTRATION_CONFIRMED', 'OWNERSHIP_TRANSFER_APPROVED', 'COMPLETED', 'ON_HOLD', 'DISPUTED', 'ESCALATED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "AppointmentStatus" AS ENUM ('SCHEDULED', 'RESCHEDULED', 'COMPLETED', 'MISSED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "CitizenDocumentContext" AS ENUM ('IDENTITY', 'CLAIM', 'LISTING', 'CASE');

-- AlterEnum
ALTER TYPE "UserRole" ADD VALUE 'CITIZEN';

-- AlterEnum
ALTER TYPE "AccountType" ADD VALUE 'CITIZEN';

-- AlterEnum
ALTER TYPE "OrganizationType" ADD VALUE 'CITIZEN_REGISTRY';

-- AlterEnum
ALTER TYPE "ApprovalRequestType" ADD VALUE 'CITIZEN_REGISTRATION';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'CITIZEN_VERIFICATION';
ALTER TYPE "NotificationType" ADD VALUE 'OWNERSHIP_CLAIM';
ALTER TYPE "NotificationType" ADD VALUE 'LISTING_REVIEW';
ALTER TYPE "NotificationType" ADD VALUE 'PURCHASE_OFFER';
ALTER TYPE "NotificationType" ADD VALUE 'TRANSACTION_CASE';
ALTER TYPE "NotificationType" ADD VALUE 'APPOINTMENT';

-- DropIndex
DROP INDEX "parcel_landowners_parcelId_landownerId_key";

-- AlterTable
ALTER TABLE "parcels" ADD COLUMN     "recordRefNumber" TEXT,
ADD COLUMN     "recordSource" TEXT,
ADD COLUMN     "recordedAt" TIMESTAMP(3),
ADD COLUMN     "recordedById" TEXT,
ADD COLUMN     "ulpin" TEXT,
ALTER COLUMN "projectId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "parcel_landowners" ADD COLUMN     "acquiredViaTransferId" TEXT,
ADD COLUMN     "endedViaTransferId" TEXT,
ADD COLUMN     "isActive" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "validFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "validTo" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "citizen_profiles" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "fatherOrSpouseName" TEXT,
    "dateOfBirth" DATE,
    "aadhaarLast4" TEXT,
    "idProofType" TEXT NOT NULL,
    "idProofNumberMasked" TEXT NOT NULL,
    "addressLine" TEXT,
    "state" TEXT NOT NULL,
    "district" TEXT NOT NULL,
    "tehsil" TEXT,
    "village" TEXT,
    "pincode" TEXT,
    "status" "CitizenProfileStatus" NOT NULL DEFAULT 'PENDING',
    "assignedOfficerId" TEXT,
    "assignedOrgId" TEXT,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionRemarks" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "citizen_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "citizen_landowner_links" (
    "id" TEXT NOT NULL,
    "citizenProfileId" TEXT NOT NULL,
    "landownerId" TEXT NOT NULL,
    "status" "CitizenLinkStatus" NOT NULL DEFAULT 'ACTIVE',
    "claimId" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "citizen_landowner_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ownership_claims" (
    "id" TEXT NOT NULL,
    "claimNumber" TEXT NOT NULL,
    "citizenProfileId" TEXT NOT NULL,
    "parcelId" TEXT NOT NULL,
    "landownerId" TEXT,
    "claimantNote" TEXT,
    "status" "OwnershipClaimStatus" NOT NULL DEFAULT 'PENDING',
    "assignedOfficerId" TEXT,
    "assignedOrgId" TEXT,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionRemarks" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ownership_claims_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "parcel_encumbrances" (
    "id" TEXT NOT NULL,
    "parcelId" TEXT NOT NULL,
    "type" "EncumbranceType" NOT NULL,
    "holder" TEXT,
    "referenceNumber" TEXT,
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "recordedById" TEXT NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "releasedById" TEXT,
    "releasedAt" TIMESTAMP(3),
    "releaseRemarks" TEXT,

    CONSTRAINT "parcel_encumbrances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "land_listings" (
    "id" TEXT NOT NULL,
    "listingNumber" TEXT NOT NULL,
    "parcelId" TEXT NOT NULL,
    "sellerCitizenId" TEXT NOT NULL,
    "landownerId" TEXT NOT NULL,
    "shareOfferedPercent" DECIMAL(5,2) NOT NULL,
    "areaHectares" DECIMAL(12,4) NOT NULL,
    "askingPriceInr" DECIMAL(18,2) NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "status" "ListingStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
    "assignedOfficerId" TEXT,
    "assignedOrgId" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewRemarks" TEXT,
    "eligibilitySnapshot" JSONB,
    "publishedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "land_listings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "listing_co_owner_consents" (
    "id" TEXT NOT NULL,
    "listingId" TEXT NOT NULL,
    "landownerId" TEXT NOT NULL,
    "status" "ConsentStatus" NOT NULL DEFAULT 'PENDING',
    "recordedById" TEXT,
    "recordedAt" TIMESTAMP(3),
    "remarks" TEXT,

    CONSTRAINT "listing_co_owner_consents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_offers" (
    "id" TEXT NOT NULL,
    "listingId" TEXT NOT NULL,
    "buyerCitizenId" TEXT NOT NULL,
    "amountInr" DECIMAL(18,2) NOT NULL,
    "awaiting" TEXT NOT NULL DEFAULT 'SELLER',
    "message" TEXT,
    "status" "OfferStatus" NOT NULL DEFAULT 'PENDING',
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "purchase_offers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_offer_events" (
    "id" TEXT NOT NULL,
    "offerId" TEXT NOT NULL,
    "actorUserId" TEXT NOT NULL,
    "type" "OfferEventType" NOT NULL,
    "amountInr" DECIMAL(18,2),
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_offer_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "land_transaction_cases" (
    "id" TEXT NOT NULL,
    "caseNumber" TEXT NOT NULL,
    "listingId" TEXT NOT NULL,
    "offerId" TEXT NOT NULL,
    "parcelId" TEXT NOT NULL,
    "sellerCitizenId" TEXT NOT NULL,
    "buyerCitizenId" TEXT NOT NULL,
    "sellerLandownerId" TEXT NOT NULL,
    "sharePercent" DECIMAL(5,2) NOT NULL,
    "agreedAmountInr" DECIMAL(18,2) NOT NULL,
    "status" "TransactionCaseStatus" NOT NULL DEFAULT 'SELLER_ACCEPTED',
    "resumeStatus" "TransactionCaseStatus",
    "assignedOfficerId" TEXT,
    "assignedOrgId" TEXT,
    "escalationLevel" INTEGER NOT NULL DEFAULT 0,
    "subRegistrarOffice" TEXT,
    "registrationNumber" TEXT,
    "registrationDate" DATE,
    "registrationConfirmedById" TEXT,
    "registrationConfirmedAt" TIMESTAMP(3),
    "transferApproverId" TEXT,
    "transferApprovedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "land_transaction_cases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transaction_case_events" (
    "id" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "fromStatus" "TransactionCaseStatus",
    "toStatus" "TransactionCaseStatus",
    "actorUserId" TEXT,
    "remarks" TEXT,
    "isPublic" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "transaction_case_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transaction_appointments" (
    "id" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "scheduledAt" TIMESTAMP(3) NOT NULL,
    "location" TEXT NOT NULL,
    "purpose" TEXT,
    "status" "AppointmentStatus" NOT NULL DEFAULT 'SCHEDULED',
    "outcome" TEXT,
    "scheduledById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "transaction_appointments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "citizen_documents" (
    "id" TEXT NOT NULL,
    "uploadedById" TEXT NOT NULL,
    "context" "CitizenDocumentContext" NOT NULL,
    "contextId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "storageKey" TEXT NOT NULL,
    "checksumSha256" TEXT NOT NULL,
    "isConfidential" BOOLEAN NOT NULL DEFAULT true,
    "verificationStatus" "DocumentVerificationStatus" NOT NULL DEFAULT 'PENDING',
    "verifiedById" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "citizen_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ownership_transfers" (
    "id" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "parcelId" TEXT NOT NULL,
    "fromLandownerId" TEXT NOT NULL,
    "toLandownerId" TEXT NOT NULL,
    "sharePercent" DECIMAL(5,2) NOT NULL,
    "areaHectares" DECIMAL(12,4) NOT NULL,
    "considerationInr" DECIMAL(18,2) NOT NULL,
    "registrationNumber" TEXT NOT NULL,
    "registrationDate" DATE NOT NULL,
    "approvedById" TEXT NOT NULL,
    "ledgerSequence" INTEGER,
    "executedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ownership_transfers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ownership_ledger" (
    "sequence" SERIAL NOT NULL,
    "eventType" TEXT NOT NULL,
    "parcelId" TEXT,
    "entityId" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "prevHash" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ownership_ledger_pkey" PRIMARY KEY ("sequence")
);

-- CreateIndex
CREATE UNIQUE INDEX "citizen_profiles_userId_key" ON "citizen_profiles"("userId");

-- CreateIndex
CREATE INDEX "citizen_profiles_status_idx" ON "citizen_profiles"("status");

-- CreateIndex
CREATE INDEX "citizen_profiles_state_district_idx" ON "citizen_profiles"("state", "district");

-- CreateIndex
CREATE INDEX "citizen_profiles_assignedOfficerId_idx" ON "citizen_profiles"("assignedOfficerId");

-- CreateIndex
CREATE INDEX "citizen_landowner_links_landownerId_idx" ON "citizen_landowner_links"("landownerId");

-- CreateIndex
CREATE UNIQUE INDEX "citizen_landowner_links_citizenProfileId_landownerId_key" ON "citizen_landowner_links"("citizenProfileId", "landownerId");

-- CreateIndex
CREATE UNIQUE INDEX "ownership_claims_claimNumber_key" ON "ownership_claims"("claimNumber");

-- CreateIndex
CREATE INDEX "ownership_claims_citizenProfileId_idx" ON "ownership_claims"("citizenProfileId");

-- CreateIndex
CREATE INDEX "ownership_claims_parcelId_idx" ON "ownership_claims"("parcelId");

-- CreateIndex
CREATE INDEX "ownership_claims_status_idx" ON "ownership_claims"("status");

-- CreateIndex
CREATE INDEX "ownership_claims_assignedOfficerId_idx" ON "ownership_claims"("assignedOfficerId");

-- CreateIndex
CREATE INDEX "parcel_encumbrances_parcelId_isActive_idx" ON "parcel_encumbrances"("parcelId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "land_listings_listingNumber_key" ON "land_listings"("listingNumber");

-- CreateIndex
CREATE INDEX "land_listings_status_idx" ON "land_listings"("status");

-- CreateIndex
CREATE INDEX "land_listings_parcelId_idx" ON "land_listings"("parcelId");

-- CreateIndex
CREATE INDEX "land_listings_sellerCitizenId_idx" ON "land_listings"("sellerCitizenId");

-- CreateIndex
CREATE INDEX "land_listings_assignedOfficerId_idx" ON "land_listings"("assignedOfficerId");

-- CreateIndex
CREATE UNIQUE INDEX "listing_co_owner_consents_listingId_landownerId_key" ON "listing_co_owner_consents"("listingId", "landownerId");

-- CreateIndex
CREATE INDEX "purchase_offers_listingId_status_idx" ON "purchase_offers"("listingId", "status");

-- CreateIndex
CREATE INDEX "purchase_offers_buyerCitizenId_idx" ON "purchase_offers"("buyerCitizenId");

-- CreateIndex
CREATE INDEX "purchase_offer_events_offerId_idx" ON "purchase_offer_events"("offerId");

-- CreateIndex
CREATE UNIQUE INDEX "land_transaction_cases_caseNumber_key" ON "land_transaction_cases"("caseNumber");

-- CreateIndex
CREATE UNIQUE INDEX "land_transaction_cases_offerId_key" ON "land_transaction_cases"("offerId");

-- CreateIndex
CREATE INDEX "land_transaction_cases_status_idx" ON "land_transaction_cases"("status");

-- CreateIndex
CREATE INDEX "land_transaction_cases_parcelId_idx" ON "land_transaction_cases"("parcelId");

-- CreateIndex
CREATE INDEX "land_transaction_cases_assignedOfficerId_idx" ON "land_transaction_cases"("assignedOfficerId");

-- CreateIndex
CREATE INDEX "land_transaction_cases_sellerCitizenId_idx" ON "land_transaction_cases"("sellerCitizenId");

-- CreateIndex
CREATE INDEX "land_transaction_cases_buyerCitizenId_idx" ON "land_transaction_cases"("buyerCitizenId");

-- CreateIndex
CREATE INDEX "transaction_case_events_caseId_createdAt_idx" ON "transaction_case_events"("caseId", "createdAt");

-- CreateIndex
CREATE INDEX "transaction_appointments_caseId_idx" ON "transaction_appointments"("caseId");

-- CreateIndex
CREATE INDEX "transaction_appointments_scheduledAt_idx" ON "transaction_appointments"("scheduledAt");

-- CreateIndex
CREATE UNIQUE INDEX "citizen_documents_storageKey_key" ON "citizen_documents"("storageKey");

-- CreateIndex
CREATE INDEX "citizen_documents_context_contextId_idx" ON "citizen_documents"("context", "contextId");

-- CreateIndex
CREATE INDEX "citizen_documents_uploadedById_idx" ON "citizen_documents"("uploadedById");

-- CreateIndex
CREATE UNIQUE INDEX "ownership_transfers_caseId_key" ON "ownership_transfers"("caseId");

-- CreateIndex
CREATE INDEX "ownership_transfers_parcelId_idx" ON "ownership_transfers"("parcelId");

-- CreateIndex
CREATE UNIQUE INDEX "ownership_ledger_hash_key" ON "ownership_ledger"("hash");

-- CreateIndex
CREATE INDEX "ownership_ledger_parcelId_idx" ON "ownership_ledger"("parcelId");

-- CreateIndex
CREATE UNIQUE INDEX "parcels_ulpin_key" ON "parcels"("ulpin");

-- CreateIndex
CREATE INDEX "parcel_landowners_isActive_idx" ON "parcel_landowners"("isActive");

-- AddForeignKey
ALTER TABLE "parcels" ADD CONSTRAINT "parcels_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "citizen_profiles" ADD CONSTRAINT "citizen_profiles_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "citizen_profiles" ADD CONSTRAINT "citizen_profiles_assignedOfficerId_fkey" FOREIGN KEY ("assignedOfficerId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "citizen_profiles" ADD CONSTRAINT "citizen_profiles_assignedOrgId_fkey" FOREIGN KEY ("assignedOrgId") REFERENCES "organizations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "citizen_profiles" ADD CONSTRAINT "citizen_profiles_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "citizen_landowner_links" ADD CONSTRAINT "citizen_landowner_links_citizenProfileId_fkey" FOREIGN KEY ("citizenProfileId") REFERENCES "citizen_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "citizen_landowner_links" ADD CONSTRAINT "citizen_landowner_links_landownerId_fkey" FOREIGN KEY ("landownerId") REFERENCES "landowners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "citizen_landowner_links" ADD CONSTRAINT "citizen_landowner_links_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ownership_claims" ADD CONSTRAINT "ownership_claims_citizenProfileId_fkey" FOREIGN KEY ("citizenProfileId") REFERENCES "citizen_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ownership_claims" ADD CONSTRAINT "ownership_claims_parcelId_fkey" FOREIGN KEY ("parcelId") REFERENCES "parcels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ownership_claims" ADD CONSTRAINT "ownership_claims_assignedOfficerId_fkey" FOREIGN KEY ("assignedOfficerId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ownership_claims" ADD CONSTRAINT "ownership_claims_assignedOrgId_fkey" FOREIGN KEY ("assignedOrgId") REFERENCES "organizations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ownership_claims" ADD CONSTRAINT "ownership_claims_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parcel_encumbrances" ADD CONSTRAINT "parcel_encumbrances_parcelId_fkey" FOREIGN KEY ("parcelId") REFERENCES "parcels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parcel_encumbrances" ADD CONSTRAINT "parcel_encumbrances_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parcel_encumbrances" ADD CONSTRAINT "parcel_encumbrances_releasedById_fkey" FOREIGN KEY ("releasedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "land_listings" ADD CONSTRAINT "land_listings_parcelId_fkey" FOREIGN KEY ("parcelId") REFERENCES "parcels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "land_listings" ADD CONSTRAINT "land_listings_sellerCitizenId_fkey" FOREIGN KEY ("sellerCitizenId") REFERENCES "citizen_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "land_listings" ADD CONSTRAINT "land_listings_landownerId_fkey" FOREIGN KEY ("landownerId") REFERENCES "landowners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "land_listings" ADD CONSTRAINT "land_listings_assignedOfficerId_fkey" FOREIGN KEY ("assignedOfficerId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "land_listings" ADD CONSTRAINT "land_listings_assignedOrgId_fkey" FOREIGN KEY ("assignedOrgId") REFERENCES "organizations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "land_listings" ADD CONSTRAINT "land_listings_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "listing_co_owner_consents" ADD CONSTRAINT "listing_co_owner_consents_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "land_listings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "listing_co_owner_consents" ADD CONSTRAINT "listing_co_owner_consents_landownerId_fkey" FOREIGN KEY ("landownerId") REFERENCES "landowners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "listing_co_owner_consents" ADD CONSTRAINT "listing_co_owner_consents_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_offers" ADD CONSTRAINT "purchase_offers_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "land_listings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_offers" ADD CONSTRAINT "purchase_offers_buyerCitizenId_fkey" FOREIGN KEY ("buyerCitizenId") REFERENCES "citizen_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_offer_events" ADD CONSTRAINT "purchase_offer_events_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "purchase_offers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_offer_events" ADD CONSTRAINT "purchase_offer_events_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "land_transaction_cases" ADD CONSTRAINT "land_transaction_cases_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "land_listings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "land_transaction_cases" ADD CONSTRAINT "land_transaction_cases_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "purchase_offers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "land_transaction_cases" ADD CONSTRAINT "land_transaction_cases_parcelId_fkey" FOREIGN KEY ("parcelId") REFERENCES "parcels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "land_transaction_cases" ADD CONSTRAINT "land_transaction_cases_sellerCitizenId_fkey" FOREIGN KEY ("sellerCitizenId") REFERENCES "citizen_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "land_transaction_cases" ADD CONSTRAINT "land_transaction_cases_buyerCitizenId_fkey" FOREIGN KEY ("buyerCitizenId") REFERENCES "citizen_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "land_transaction_cases" ADD CONSTRAINT "land_transaction_cases_assignedOfficerId_fkey" FOREIGN KEY ("assignedOfficerId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "land_transaction_cases" ADD CONSTRAINT "land_transaction_cases_assignedOrgId_fkey" FOREIGN KEY ("assignedOrgId") REFERENCES "organizations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "land_transaction_cases" ADD CONSTRAINT "land_transaction_cases_registrationConfirmedById_fkey" FOREIGN KEY ("registrationConfirmedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "land_transaction_cases" ADD CONSTRAINT "land_transaction_cases_transferApproverId_fkey" FOREIGN KEY ("transferApproverId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transaction_case_events" ADD CONSTRAINT "transaction_case_events_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "land_transaction_cases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transaction_case_events" ADD CONSTRAINT "transaction_case_events_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transaction_appointments" ADD CONSTRAINT "transaction_appointments_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "land_transaction_cases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transaction_appointments" ADD CONSTRAINT "transaction_appointments_scheduledById_fkey" FOREIGN KEY ("scheduledById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "citizen_documents" ADD CONSTRAINT "citizen_documents_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "citizen_documents" ADD CONSTRAINT "citizen_documents_verifiedById_fkey" FOREIGN KEY ("verifiedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ownership_transfers" ADD CONSTRAINT "ownership_transfers_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "land_transaction_cases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ownership_transfers" ADD CONSTRAINT "ownership_transfers_parcelId_fkey" FOREIGN KEY ("parcelId") REFERENCES "parcels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ownership_transfers" ADD CONSTRAINT "ownership_transfers_fromLandownerId_fkey" FOREIGN KEY ("fromLandownerId") REFERENCES "landowners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ownership_transfers" ADD CONSTRAINT "ownership_transfers_toLandownerId_fkey" FOREIGN KEY ("toLandownerId") REFERENCES "landowners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ownership_transfers" ADD CONSTRAINT "ownership_transfers_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Constraints Prisma cannot express (partial unique indexes)
-- ---------------------------------------------------------------------------

-- One ACTIVE ownership row per (parcel, landowner); closed history rows may repeat.
CREATE UNIQUE INDEX "parcel_landowners_active_parcel_landowner_key"
  ON "parcel_landowners"("parcelId", "landownerId") WHERE "isActive";

-- A land-register parcel (not under an acquisition project) is recorded once per survey number.
CREATE UNIQUE INDEX "parcels_register_survey_key"
  ON "parcels"("state", "district", COALESCE("tehsil", ''), "village", "surveyNumber")
  WHERE "projectId" IS NULL;

-- At most one open listing per (parcel, landowner share).
CREATE UNIQUE INDEX "land_listings_open_parcel_landowner_key"
  ON "land_listings"("parcelId", "landownerId")
  WHERE "status" IN ('PENDING_REVIEW', 'NEEDS_INFO', 'PUBLISHED', 'UNDER_TRANSACTION');

-- At most one live offer thread per (listing, buyer).
CREATE UNIQUE INDEX "purchase_offers_open_listing_buyer_key"
  ON "purchase_offers"("listingId", "buyerCitizenId")
  WHERE "status" IN ('PENDING', 'COUNTERED');

-- At most one open transaction case per listing.
CREATE UNIQUE INDEX "land_transaction_cases_open_listing_key"
  ON "land_transaction_cases"("listingId")
  WHERE "status" NOT IN ('COMPLETED', 'REJECTED', 'CANCELLED');

-- ---------------------------------------------------------------------------
-- Ownership history is never rewritten: transfers and the ledger are append-only.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION nlams_ownership_append_only() RETURNS trigger AS $fn$ BEGIN RAISE EXCEPTION '% is append-only: % is not permitted', TG_TABLE_NAME, TG_OP USING ERRCODE = 'insufficient_privilege'; END $fn$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS ownership_transfers_append_only_rows ON "ownership_transfers";
CREATE TRIGGER ownership_transfers_append_only_rows BEFORE UPDATE OR DELETE ON "ownership_transfers" FOR EACH ROW EXECUTE FUNCTION nlams_ownership_append_only();
DROP TRIGGER IF EXISTS ownership_transfers_append_only_truncate ON "ownership_transfers";
CREATE TRIGGER ownership_transfers_append_only_truncate BEFORE TRUNCATE ON "ownership_transfers" FOR EACH STATEMENT EXECUTE FUNCTION nlams_ownership_append_only();

DROP TRIGGER IF EXISTS ownership_ledger_append_only_rows ON "ownership_ledger";
CREATE TRIGGER ownership_ledger_append_only_rows BEFORE UPDATE OR DELETE ON "ownership_ledger" FOR EACH ROW EXECUTE FUNCTION nlams_ownership_append_only();
DROP TRIGGER IF EXISTS ownership_ledger_append_only_truncate ON "ownership_ledger";
CREATE TRIGGER ownership_ledger_append_only_truncate BEFORE TRUNCATE ON "ownership_ledger" FOR EACH STATEMENT EXECUTE FUNCTION nlams_ownership_append_only();

-- Closed ownership rows (history) cannot be reopened, edited or deleted.
CREATE OR REPLACE FUNCTION nlams_parcel_landowner_history_guard() RETURNS trigger AS $fn$ BEGIN IF NOT OLD."isActive" THEN RAISE EXCEPTION 'closed ownership history rows cannot be % (parcel_landowners)', lower(TG_OP) USING ERRCODE = 'insufficient_privilege'; END IF; IF TG_OP = 'DELETE' THEN RETURN OLD; END IF; RETURN NEW; END $fn$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS parcel_landowners_history_guard ON "parcel_landowners";
CREATE TRIGGER parcel_landowners_history_guard BEFORE UPDATE OR DELETE ON "parcel_landowners" FOR EACH ROW EXECUTE FUNCTION nlams_parcel_landowner_history_guard();
