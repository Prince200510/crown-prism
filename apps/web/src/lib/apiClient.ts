import type { ServerCapabilities } from '@crownprism/shared-types';

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, '') || 'http://localhost:8000';

export interface ServerJobResponse {
  job_id: string;
  job_token: string;
  filename: string;
  mime_type: string;
  size: number;
  original_size?: number | null;
  saved_percent?: number | null;
  width?: number | null;
  height?: number | null;
  page_count?: number | null;
  quality_applied?: number | null;
  download_url: string;
  expires_at: string;
  warnings: string[];
  constraint_message?: string | null;
  metadata: Record<string, unknown>;
}

export async function fetchServerCapabilities(): Promise<ServerCapabilities | null> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/v1/capabilities`, {
      cache: 'no-store'
    });
    if (!res.ok) return null;
    return (await res.json()) as ServerCapabilities;
  } catch {
    return null;
  }
}

export async function postServerFormJob(
  endpoint: string,
  formData: FormData,
  signal?: AbortSignal
): Promise<ServerJobResponse> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${endpoint}`, {
      method: 'POST',
      body: formData,
      signal
    });
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    throw new Error(
      `Unable to reach the CrownPrism server at ${API_BASE_URL}. Start the backend with ".\\scripts\\dev.ps1" or "docker compose up".`
    );
  }
  if (!res.ok) {
    let message = `Server error (${res.status})`;
    try {
      const errBody = (await res.json()) as { detail?: string };
      if (errBody.detail) message = errBody.detail;
    } catch {
      void 0;
    }
    throw new Error(message);
  }
  return (await res.json()) as ServerJobResponse;
}

export async function postServerJsonJob(
  endpoint: string,
  payload: unknown,
  signal?: AbortSignal
): Promise<ServerJobResponse> {
  const res = await fetch(`${API_BASE_URL}${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal
  });
  if (!res.ok) {
    let message = `Server error (${res.status})`;
    try {
      const errBody = (await res.json()) as { detail?: string };
      if (errBody.detail) message = errBody.detail;
    } catch {
      void 0;
    }
    throw new Error(message);
  }
  return (await res.json()) as ServerJobResponse;
}

export async function postServerRawJson<T>(
  endpoint: string,
  formData: FormData,
  signal?: AbortSignal
): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${endpoint}`, {
    method: 'POST',
    body: formData,
    signal
  });
  if (!res.ok) {
    let message = `Server error (${res.status})`;
    try {
      const errBody = (await res.json()) as { detail?: string };
      if (errBody.detail) message = errBody.detail;
    } catch {
      void 0;
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

export async function fetchServerJobBytes(
  downloadUrl: string,
  jobToken: string
): Promise<Uint8Array> {
  const fullUrl = downloadUrl.startsWith('http') ? downloadUrl : `${API_BASE_URL}${downloadUrl}`;
  const res = await fetch(fullUrl, {
    headers: { 'X-Job-Token': jobToken }
  });
  if (!res.ok) {
    throw new Error(`Unable to download temporary output (${res.status}).`);
  }
  return new Uint8Array(await res.arrayBuffer());
}

export async function deleteServerJob(jobId: string, jobToken: string): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/v1/jobs/${jobId}`, {
      method: 'DELETE',
      headers: { 'X-Job-Token': jobToken }
    });
    return res.ok;
  } catch {
    return false;
  }
}
