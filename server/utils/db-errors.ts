/** Postgres error code, unwrapping Drizzle's query error wrapper. */
export function pgErrorCode(error: unknown): string | undefined {
  const e = error as { code?: string, cause?: { code?: string } }
  return e?.code ?? e?.cause?.code
}

export const isUniqueViolation = (error: unknown) => pgErrorCode(error) === '23505'
export const isForeignKeyViolation = (error: unknown) => pgErrorCode(error) === '23503'
