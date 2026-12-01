import { API_BASE_URL } from '../config/env';
import type { AuthSession } from '../types/auth';
import type { ApiErrorPayload } from '../types/domain';
import {
  getAccessToken,
  getRefreshToken,
  notifyUnauthorized,
  saveAuthSession,
} from './tokenStore';

export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code = 'request_failed') {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.code = code;
  }
}

interface RequestOptions extends RequestInit {
  skipAuth?: boolean;
}

let inFlightRefresh: Promise<string | null> | null = null;

function parseErrorPayload(rawText: string, fallback: string): { detail: string; code: string } {
  try {
    const parsed = JSON.parse(rawText) as ApiErrorPayload;
    return {
      detail: parsed.detail || fallback,
      code: parsed.code || 'request_failed',
    };
  } catch {
    return { detail: fallback, code: 'request_failed' };
  }
}

async function tryRefreshAccessToken(): Promise<string | null> {
  const refreshToken = getRefreshToken();
  if (!refreshToken) return null;

  if (!inFlightRefresh) {
    inFlightRefresh = (async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ refresh_token: refreshToken }),
        });
        if (!response.ok) return null;
        const session = (await response.json()) as AuthSession;
        saveAuthSession(session);
        return session.access_token;
      } catch {
        return null;
      } finally {
        inFlightRefresh = null;
      }
    })();
  }

  return inFlightRefresh;
}

function buildAuthHeaders(skipAuth: boolean, customHeaders?: HeadersInit): Headers {
  const headers = new Headers(customHeaders);
  headers.set('Accept', 'application/json');
  if (!skipAuth) {
    const token = getAccessToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }
  return headers;
}

export async function requestJson<T>(path: string, options?: RequestOptions): Promise<T> {
  const { skipAuth = false, ...init } = options ?? {};
  const url = `${API_BASE_URL}${path}`;

  const execute = async () => {
    try {
      return await fetch(url, {
        ...init,
        headers: buildAuthHeaders(skipAuth, init.headers),
      });
    } catch {
      throw new ApiRequestError(
        'Unable to reach the AnemoHub API server. Make sure the backend is running.',
        0,
        'network_error',
      );
    }
  };

  let response = await execute();

  if (response.status === 401 && !skipAuth) {
    const refreshedToken = await tryRefreshAccessToken();
    if (refreshedToken) {
      response = await execute();
    }
  }

  if (!response.ok) {
    if (response.status === 401 && !skipAuth) {
      notifyUnauthorized();
    }
    const text = await response.text();
    const { detail, code } = parseErrorPayload(
      text,
      `Request failed with HTTP ${response.status}.`,
    );
    throw new ApiRequestError(detail, response.status, code);
  }

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new ApiRequestError(
      `API returned unexpected content (${contentType || 'non-JSON'}) from ${url}. ` +
        'Check that VITE_API_URL points to your public Railway backend URL (starting with https://).',
      response.status,
      'invalid_api_response',
    );
  }

  return (await response.json()) as T;
}

export async function requestVoid(path: string, options?: RequestOptions): Promise<void> {
  const { skipAuth = false, ...init } = options ?? {};
  const url = `${API_BASE_URL}${path}`;

  const execute = async () => {
    try {
      return await fetch(url, {
        ...init,
        headers: buildAuthHeaders(skipAuth, init.headers),
      });
    } catch {
      throw new ApiRequestError(
        'Unable to reach the AnemoHub API server. Make sure the backend is running.',
        0,
        'network_error',
      );
    }
  };

  let response = await execute();

  if (response.status === 401 && !skipAuth) {
    const refreshedToken = await tryRefreshAccessToken();
    if (refreshedToken) {
      response = await execute();
    }
  }

  if (!response.ok) {
    if (response.status === 401 && !skipAuth) {
      notifyUnauthorized();
    }
    const text = await response.text();
    const { detail, code } = parseErrorPayload(
      text,
      `Request failed with HTTP ${response.status}.`,
    );
    throw new ApiRequestError(detail, response.status, code);
  }
}

function sendMultipartUpload<T>(
  path: string,
  file: File,
  token: string | null,
  onProgress?: (percent: number) => void,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE_URL}${path}`);
    xhr.setRequestHeader('Accept', 'application/json');
    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    }

    xhr.upload.onprogress = (event: ProgressEvent) => {
      if (!event.lengthComputable || !onProgress) return;
      const percent = Math.min(100, Math.round((event.loaded / event.total) * 100));
      onProgress(percent);
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText) as T);
        } catch {
          reject(new ApiRequestError('Server returned an unexpected response.', xhr.status));
        }
        return;
      }

      const { detail, code } = parseErrorPayload(
        xhr.responseText,
        `Upload failed with HTTP ${xhr.status}.`,
      );
      reject(new ApiRequestError(detail, xhr.status, code));
    };

    xhr.onerror = () => {
      reject(
        new ApiRequestError(
          'Upload failed due to a network error. Please verify the API server is reachable.',
          0,
          'network_error',
        ),
      );
    };

    const formData = new FormData();
    formData.append('file', file);
    xhr.send(formData);
  });
}

export async function uploadFileWithProgress<T>(
  path: string,
  file: File,
  onProgress?: (percent: number) => void,
): Promise<T> {
  try {
    return await sendMultipartUpload<T>(path, file, getAccessToken(), onProgress);
  } catch (err) {
    if (err instanceof ApiRequestError && err.status === 401) {
      const refreshedToken = await tryRefreshAccessToken();
      if (refreshedToken) {
        return sendMultipartUpload<T>(path, file, refreshedToken, onProgress);
      }
      notifyUnauthorized();
    }
    throw err;
  }
}
