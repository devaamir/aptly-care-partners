// Reads the server's error shape:
// { success: false, message, errors?: [{ field, message }], code? }
// The server writes `message` for people to read, so it is shown as it is.

export interface ApiError {
  message: string;
  status?: number;
  code?: string;
  fieldErrors: Record<string, string>;
}

const DEFAULT_MESSAGE = 'Something went wrong. Please try again.';

export const parseApiError = (
  err: unknown,
  fallback: string = DEFAULT_MESSAGE,
): ApiError => {
  const response = (err as {
    response?: {
      status?: number;
      data?: {
        message?: unknown;
        code?: unknown;
        errors?: Array<{ field?: string; message?: string }>;
      };
    };
  })?.response;

  const data = response?.data;
  const fieldErrors: Record<string, string> = {};
  if (Array.isArray(data?.errors)) {
    for (const e of data!.errors!) {
      if (e?.field && e?.message && !fieldErrors[e.field]) {
        fieldErrors[e.field] = e.message;
      }
    }
  }

  let message = typeof data?.message === 'string' ? data.message : '';
  if (!message && !response) {
    message = 'Could not reach the server. Check your connection and try again.';
  }

  return {
    message: message || fallback,
    status: response?.status,
    code: typeof data?.code === 'string' ? data.code : undefined,
    fieldErrors,
  };
};
