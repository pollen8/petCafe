export type ApiErrorPayload = {
  error?: string;
  conflict?: boolean;
  currentRevision?: string | null;
  issues?: unknown;
};

export class ApiError extends Error {
  readonly status: number;
  readonly payload: ApiErrorPayload;

  constructor(status: number, payload: ApiErrorPayload, fallback?: string) {
    super(payload.error ?? fallback ?? `Request failed (${status})`);
    this.name = "ApiError";
    this.status = status;
    this.payload = payload;
  }

  get isConflict(): boolean {
    return this.status === 409 || this.payload.conflict === true;
  }

  get currentRevision(): string | null {
    return this.payload.currentRevision ?? null;
  }
}

export async function readJsonResponse<T>(res: Response): Promise<T> {
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const payload: ApiErrorPayload =
      data && typeof data === "object" ? (data as ApiErrorPayload) : {};
    throw new ApiError(
      res.status,
      payload,
      `Request failed (${res.status})`
    );
  }
  return data as T;
}
