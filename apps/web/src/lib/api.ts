export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function apiResponse(
  path: string,
  organizationId?: string,
  options: RequestInit = {},
) {
  const headers = new Headers(options.headers);
  if (options.body) headers.set("Content-Type", "application/json");
  if (options.method && options.method !== "GET")
    headers.set("X-LedgerFlow-Request", "1");
  if (organizationId) headers.set("X-Organization-Id", organizationId);
  const response = await fetch("/api/v1" + path, {
    ...options,
    headers,
    credentials: "same-origin",
    cache: "no-store",
  });
  if (!response.ok) {
    const payload = (await response.json().catch(() => ({}))) as {
      message?: string;
      details?: { message: string }[];
    };
    throw new ApiError(
      response.status,
      payload.details?.[0]?.message ??
        payload.message ??
        "The request could not be completed.",
    );
  }
  return response;
}

export async function api<T>(
  path: string,
  organizationId?: string,
  options?: RequestInit,
): Promise<T> {
  const response = await apiResponse(path, organizationId, options);
  return response.status === 204
    ? (undefined as T)
    : (response.json() as Promise<T>);
}

export function requestBody(
  method: string,
  value?: unknown,
  headers?: HeadersInit,
) {
  return {
    method,
    ...(value === undefined ? {} : { body: JSON.stringify(value) }),
    headers,
  };
}

export function queryPath(
  base: string,
  params: Record<string, string | number | undefined>,
) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params))
    if (value !== undefined && value !== "") query.set(key, String(value));
  return base + "?" + query;
}

export const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong.";
