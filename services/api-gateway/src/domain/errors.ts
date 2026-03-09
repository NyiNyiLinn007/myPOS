export interface ProblemShape {
  code: string;
  title: string;
  detail: string;
  statusCode: number;
}

export class DomainError extends Error {
  public readonly code: string;
  public readonly statusCode: number;
  public readonly title: string;

  public constructor(problem: ProblemShape) {
    super(problem.detail);
    this.name = 'DomainError';
    this.code = problem.code;
    this.statusCode = problem.statusCode;
    this.title = problem.title;
  }
}

export const badRequest = (detail: string, code = 'bad_request'): DomainError =>
  new DomainError({
    code,
    detail,
    statusCode: 400,
    title: 'Bad Request'
  });

export const unauthorized = (detail = 'The caller could not be authenticated.'): DomainError =>
  new DomainError({
    code: 'unauthorized',
    detail,
    statusCode: 401,
    title: 'Unauthorized'
  });

export const forbidden = (detail = 'The caller is not permitted to perform this action.'): DomainError =>
  new DomainError({
    code: 'forbidden',
    detail,
    statusCode: 403,
    title: 'Forbidden'
  });

export const notFound = (detail: string): DomainError =>
  new DomainError({
    code: 'not_found',
    detail,
    statusCode: 404,
    title: 'Not Found'
  });

export const conflict = (detail: string, code = 'conflict'): DomainError =>
  new DomainError({
    code,
    detail,
    statusCode: 409,
    title: 'Conflict'
  });

export const badGateway = (detail = 'The upstream service returned an invalid response.'): DomainError =>
  new DomainError({
    code: 'bad_gateway',
    detail,
    statusCode: 502,
    title: 'Bad Gateway'
  });

export const gatewayTimeout = (detail = 'The upstream service did not respond in time.'): DomainError =>
  new DomainError({
    code: 'gateway_timeout',
    detail,
    statusCode: 504,
    title: 'Gateway Timeout'
  });
