export type ErrorCode =
  | 'invalid_request'
  | 'not_found'
  | 'method_not_allowed'
  | 'payload_too_large'
  | 'unsupported_media_type'
  | 'rate_limited'
  | 'budget_exceeded'
  | 'internal_error'
  | 'upstream_error'
  | 'upstream_overloaded'
  | 'upstream_timeout';

interface ErrorSpec {
  status: number;
  retryable: boolean;
  message: string;
}

/** Single source of truth for the status, retryability and default message of every contract code. */
export const ERROR_SPECS: Record<ErrorCode, ErrorSpec> = {
  invalid_request: { status: 400, retryable: false, message: 'The request is not valid.' },
  not_found: { status: 404, retryable: false, message: 'The requested resource was not found.' },
  method_not_allowed: {
    status: 405,
    retryable: false,
    message: 'This method is not allowed for the requested resource.',
  },
  payload_too_large: { status: 413, retryable: false, message: 'The request body is too large.' },
  unsupported_media_type: {
    status: 415,
    retryable: false,
    message: 'Content-Type must be application/json.',
  },
  rate_limited: { status: 429, retryable: true, message: 'Too many requests. Try again later.' },
  budget_exceeded: {
    status: 429,
    retryable: false,
    message: 'The service has reached its daily usage limit. Please try again tomorrow.',
  },
  internal_error: {
    status: 500,
    retryable: false,
    message: 'Something went wrong on our side. Please try again.',
  },
  upstream_error: {
    status: 502,
    retryable: true,
    message: 'The model service failed to answer. Please try again.',
  },
  upstream_overloaded: {
    status: 503,
    retryable: true,
    message: 'The model service is busy right now. Please try again shortly.',
  },
  upstream_timeout: {
    status: 504,
    retryable: true,
    message: 'The model took too long to respond. Please try again.',
  },
};

export interface ErrorDetail {
  path: string;
  issue: string;
}

export interface ErrorEnvelope {
  error: {
    code: ErrorCode;
    message: string;
    requestId: string;
    retryable: boolean;
    details?: ErrorDetail[];
  };
}

/** Typed error mapped by the global filter (and by the SSE writer) to the contract envelope. */
export class AppError extends Error {
  readonly status: number;
  readonly retryable: boolean;

  constructor(
    readonly code: ErrorCode,
    message?: string,
    readonly options: {
      details?: ErrorDetail[];
      headers?: Record<string, string>;
    } = {},
  ) {
    super(message ?? ERROR_SPECS[code].message);
    this.name = 'AppError';
    this.status = ERROR_SPECS[code].status;
    this.retryable = ERROR_SPECS[code].retryable;
  }
}

export function toEnvelope(error: AppError, requestId: string): ErrorEnvelope {
  return {
    error: {
      code: error.code,
      message: error.message,
      requestId,
      retryable: error.retryable,
      ...(error.options.details ? { details: error.options.details } : {}),
    },
  };
}
