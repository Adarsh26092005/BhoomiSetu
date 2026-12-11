import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { Prisma } from '@prisma/client';

/**
 * Shared query for the read-only record registers (documents, compensation,
 * possession, R&R, audit, notifications). Every filter is optional; the
 * caller's jurisdiction scope is always applied by the service on top.
 */
export class RecordQueryDto {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 25, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 25;

  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(64) projectId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(64) parcelId?: string;
  @ApiPropertyOptional({ description: 'Status filter (module-specific enum value)' })
  @IsOptional() @IsString() @MaxLength(64) status?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(64) category?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(120) search?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(64) entityType?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(64) entityId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(64) action?: string;
  @ApiPropertyOptional({ description: 'Notifications: "true" for unread only' })
  @IsOptional() @IsString() @MaxLength(5) unread?: string;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export function pageArgs(q: RecordQueryDto): { page: number; limit: number; skip: number } {
  const page = Math.max(1, Number(q.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(q.limit) || 25));
  return { page, limit, skip: (page - 1) * limit };
}

export function paginated<T>(items: T[], total: number, page: number, limit: number): Paginated<T> {
  return { items, total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) };
}

/** Accept a filter value only if it is one of the enum's members (avoids 500s on bad input). */
export function enumValue<T extends Record<string, string>>(e: T, v?: string): T[keyof T] | undefined {
  return v && (Object.values(e) as string[]).includes(v) ? (v as T[keyof T]) : undefined;
}

const SECRET_KEY = /pass(word)?|hash|token|secret|otp|aadhaar(?!Last4)|ip_?address|user_?agent/i;

/** Remove anything credential-like from free-form JSON snapshots before returning them. */
export function redactSecrets(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactSecrets);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SECRET_KEY.test(k) ? '[redacted]' : redactSecrets(v);
    }
    return out;
  }
  return value;
}

/** Recursively turn Prisma.Decimal values into numbers (money/area fields). */
export function plainNumbers<T>(value: T): T {
  if (value === null || value === undefined) return value;
  if (value instanceof Date) return value;
  if (Prisma.Decimal.isDecimal(value)) {
    return Number((value as Prisma.Decimal).toString()) as unknown as T;
  }
  if (Array.isArray(value)) return value.map(plainNumbers) as unknown as T;
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = plainNumbers(v);
    return out as T;
  }
  return value;
}
