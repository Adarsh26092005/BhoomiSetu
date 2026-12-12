import { ListingStatus, TransactionCaseStatus } from '@prisma/client';

/** Listings that still hold the land (not withdrawn, rejected or sold). */
export const LISTING_OPEN_STATUSES: ListingStatus[] = [
  ListingStatus.PENDING_REVIEW,
  ListingStatus.NEEDS_INFO,
  ListingStatus.PUBLISHED,
  ListingStatus.UNDER_TRANSACTION,
];

/** Transaction cases that are not finished (completed, rejected or cancelled). */
export const CaseStatusOpen: TransactionCaseStatus[] = Object.values(TransactionCaseStatus).filter(
  (s) =>
    s !== TransactionCaseStatus.COMPLETED &&
    s !== TransactionCaseStatus.REJECTED &&
    s !== TransactionCaseStatus.CANCELLED,
);
