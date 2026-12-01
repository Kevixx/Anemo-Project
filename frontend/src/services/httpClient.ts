import { API_BASE_URL } from "../config/env";
import type { ApiErrorPayload } from "../types/domain";

export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code = "request_failed") {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
    this.code = code;
  }
}

function parseErrorPayload(
  rawText: string,
  fallback: string,
): { detail: string; code: string } {
  try {
    const parsed = JSON.parse(rawText) as ApiErrorPayload;
    return {
      detail: parsed.detail || fallback,
      code: parsed.code || "request_failed",
    };
  } catch {
    return { detail: fallback, code: "request_failed" };
  }
}

export async function requestJson<T>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  const url = `${API_BASE_URL}${path}`;

  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers: {
        Accept: "application/json",
        ...init?.headers,
      },
    });
  } catch {
    throw new ApiRequestError(
      "Unable to reach the AnemoHub API server. Make sure the backend is running.",
      0,
      "network_error",
    );
  }

  if (!response.ok) {
    const text = await response.text();
    const { detail, code } = parseErrorPayload(
      text,
      `Request failed with HTTP ${response.status}.`,
    );
    throw new ApiRequestError(detail, response.status, code);
  }

  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) {
    throw new ApiRequestError(
      `API returned unexpected content (${contentType || "non-JSON"}) from ${url}. ` +
        "Check that VITE_API_URL points to your public Railway backend URL (starting with https://).",
      response.status,
      "invalid_api_response",
    );
  }

  return (await response.json()) as T;
}

export function uploadFileWithProgress<T>(
  path: string,
  file: File,
  onProgress?: (percent: number) => void,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_BASE_URL}${path}`);
    xhr.setRequestHeader("Accept", "application/json");

    xhr.upload.onprogress = (event: ProgressEvent) => {
      if (!event.lengthComputable || !onProgress) return;
      const percent = Math.min(
        100,
        Math.round((event.loaded / event.total) * 100),
      );
      onProgress(percent);
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText) as T);
        } catch {
          reject(
            new ApiRequestError(
              "Server returned an unexpected response.",
              xhr.status,
            ),
          );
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
          "Upload failed due to a network error. Please verify the API server is reachable.",
          0,
          "network_error",
        ),
      );
    };

    const formData = new FormData();
    formData.append("file", file);
    xhr.send(formData);
  });
}
