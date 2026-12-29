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

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function fetchWithWakeupRetry(
  url: string,
  init: RequestInit,
  maxAttempts = 4
): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const res = await fetch(url, init);
      if ((res.status === 502 || res.status === 503 || res.status === 504) && attempt < maxAttempts - 1) {
        await sleepWithAbort(3500 * (attempt + 1), init.signal ?? undefined);
        continue;
      }
      return res;
    } catch (err) {
      if ((err as Error).name === 'AbortError') throw err;
      lastError = err;
      if (attempt < maxAttempts - 1) {
        await sleepWithAbort(2500 * (attempt + 1), init.signal ?? undefined);
        continue;
      }
    }
  }
  throw lastError ?? new Error(`Unable to reach the CrownPrism server at ${API_BASE_URL}.`);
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
    res = await fetchWithWakeupRetry(
      `${API_BASE_URL}${endpoint}`,
      {
        method: 'POST',
        body: formData,
        signal
      }
    );
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    throw new Error(
      `Unable to reach the CrownPrism server at ${API_BASE_URL}. If the free backend was sleeping, wait 20 seconds and retry.`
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
  const res = await fetchWithWakeupRetry(
    `${API_BASE_URL}${endpoint}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal
    }
  );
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
  const res = await fetchWithWakeupRetry(
    `${API_BASE_URL}${endpoint}`,
    {
      method: 'POST',
      body: formData,
      signal
    }
  );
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
  const res = await fetchWithWakeupRetry(fullUrl, {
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
