import { z } from 'zod';

/** True for a UUID string. Ids from the client are checked before querying. */
export function isUuid(value: unknown): value is string {
  return z.uuid().safeParse(value).success;
}
