const API_BASE_URL = import.meta.env.VITE_API_URL ?? '/api';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown
  ) {
    super(message);
  }
}

export interface RequestOptions extends RequestInit {
  token?: string | null;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { token, headers, ...rest } = options;
  const authToken = token ?? sessionStorage.getItem('etbs_token');

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...rest,
    headers: {
      'Content-Type': 'application/json',
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      ...headers,
    },
  });

  const json = (await response.json().catch(() => null)) as {
    success?: boolean;
    data?: T;
    meta?: unknown;
    error?: { code?: string; message?: string; details?: unknown };
  } | null;

  if (!response.ok || !json?.success) {
    throw new ApiError(
      response.status,
      json?.error?.code ?? 'REQUEST_FAILED',
      json?.error?.message ?? 'An unexpected error occurred',
      json?.error?.details
    );
  }

  if (json.meta !== undefined) {
    return { items: json.data, meta: json.meta } as unknown as T;
  }

  return json.data as T;
}
