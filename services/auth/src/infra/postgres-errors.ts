export interface PostgresError {
  code?: string;
  constraint?: string;
}

export const isUniqueViolation = (error: unknown): error is PostgresError =>
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  (error as PostgresError).code === '23505';
