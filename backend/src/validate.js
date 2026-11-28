import { AppError } from './errors.js';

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
