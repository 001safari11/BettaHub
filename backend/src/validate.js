import { z } from 'zod';
import { AppError } from './errors.js';

/**
 * An edit schema from a create schema: every field optional and without its default, so a
 * field the request leaves out stays as it was. (zod's .partial() keeps defaults, which would
 * quietly reset an unsent description or flag.)
 */
export function patchOf(schema) {
  const unDefault = (s) => (s.def?.type === 'default' ? s.def.innerType : s);
  return z.object(Object.fromEntries(Object.entries(schema.shape).map(([key, s]) => [key, unDefault(s).optional()])));
}

/** Parse `data` with a zod schema or throw a 400 with one message per field. */
export function parse(schema, data) {
  const result = schema.safeParse(data);
  if (result.success) return result.data;
  const fields = {};
  for (const issue of result.error.issues) {
    const key = issue.path.join('.') || '_';
    fields[key] ??= issue.message;
  }
  throw new AppError(400, 'VALIDATION', 'Please check the highlighted fields.', fields);
}
