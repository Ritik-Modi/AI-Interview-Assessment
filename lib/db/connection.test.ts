import { describe, expect, it } from 'vitest';
import { databaseName, isLocalDatabaseUrl, migrationDatabaseUrl } from './connection';

const NEON_POOLED = 'postgres://u:p@ep-x-pooler.ap-southeast-1.aws.neon.tech/neondb';
const NEON_DIRECT = 'postgres://u:p@ep-x.ap-southeast-1.aws.neon.tech/neondb';

describe('migrationDatabaseUrl', () => {
  it('prefers the unpooled URL', () => {
    expect(
      migrationDatabaseUrl({ DATABASE_URL: NEON_POOLED, DATABASE_URL_UNPOOLED: NEON_DIRECT }),
    ).toBe(NEON_DIRECT);
  });

  it('falls back to DATABASE_URL, treating empty values as unset', () => {
    expect(migrationDatabaseUrl({ DATABASE_URL: NEON_POOLED, DATABASE_URL_UNPOOLED: '' })).toBe(
      NEON_POOLED,
    );
    expect(migrationDatabaseUrl({})).toBeUndefined();
  });
});

describe('isLocalDatabaseUrl / databaseName', () => {
  it('tells local hosts from Neon', () => {
    expect(isLocalDatabaseUrl('postgres://me@localhost:5432/interview_dev')).toBe(true);
    expect(isLocalDatabaseUrl(NEON_DIRECT)).toBe(false);
    expect(databaseName(NEON_DIRECT)).toBe('neondb');
  });
});
