import type { ZodType } from "zod";
import { ApiError, humanizeErrorMessage } from "@/shared/api/api-error";
import { getApiBaseUrl } from "@/shared/config/env";
import { envelope } from "@/shared/api/schemas";

type Query = Record<string, string | number | boolean | null | undefined>;
type Options = Omit<RequestInit, "body" | "headers"> & {
  auth?: boolean;
  body?: unknown;
  query?: Query;
};

type AuthAdapter = { getToken: () => string | null; onUnauthorized: () => void };

/** Pesan BE saat role yang sedang dipakai sudah dicabut: sesi ini tidak bisa dipakai lagi. */
const ROLE_REMOVED = "This role was removed from your account. Sign in again.";
let adapter: AuthAdapter | null = null;

export function configureHttpAuth(next: AuthAdapter) {
  adapter = next;
}

function buildUrl(path: string, query?: Query) {
  const url = new URL(`${getApiBaseUrl()}${path.startsWith("/") ? path : `/${path}`}`);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== null && value !== undefined && value !== "") url.searchParams.set(key, String(value));
  }
  return url;
}

/** Respons BE selalu dibungkus; fungsi ini membuka `data` dan memvalidasinya dengan zod. */
export async function apiRequest<T>(
  path: string,
  options: Options,
  schema: ZodType<T>,
): Promise<{ data: T; meta?: { page: number; limit: number; total: number } }> {
  const { auth = true, body, query, ...init } = options;
  const headers = new Headers({ Accept: "application/json" });
  const multipart = body instanceof FormData;
  if (body !== undefined && !multipart) headers.set("Content-Type", "application/json");
  const token = auth ? adapter?.getToken() : null;
  if (token) headers.set("Authorization", `Bearer ${token}`);

  let response: Response;
  try {
    response = await fetch(buildUrl(path, query), {
      ...init,
      headers,
      body: body === undefined ? undefined : multipart ? body : JSON.stringify(body),
    });
  } catch {
    throw new ApiError("Cannot reach the server. Check the connection and API configuration.");
  }

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    /* respons tanpa body JSON */
  }

  if (!response.ok) {
    const p = payload as { message?: string; errors?: unknown } | null;
    if (auth && (response.status === 401 || (response.status === 403 && p?.message === ROLE_REMOVED))) {
      adapter?.onUnauthorized();
    }
    const rawMessage = p?.message ?? `Request failed with status ${response.status}`;
    const rawErrors = p?.errors && typeof p.errors === "object" ? p.errors : undefined;
    const humanMessage = humanizeErrorMessage(rawMessage, rawErrors);
    throw new ApiError(
      humanMessage,
      response.status,
      // rincian mentah BE sudah diterjemahkan ke `message`; jangan diteruskan ke UI
    );
  }

  const parsed = envelope(schema).safeParse(payload);
  if (!parsed.success) {
    throw new ApiError("The server response does not match the API contract", 502, parsed.error.issues);
  }
  return { data: parsed.data.data as T, meta: parsed.data.meta };
}

/** Unduh file melalui autentikasi yang sama dengan permintaan API lainnya. */
export async function apiBlobRequest(
  path: string,
  options: { query?: Query; accept?: string; errorMessage?: string; signal?: AbortSignal } = {},
): Promise<Blob> {
  const { query, accept = "image/png, image/jpeg", errorMessage = "The evidence photo could not be loaded", signal } = options;
  const headers = new Headers({ Accept: accept });
  const token = adapter?.getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  let response: Response;
  try { response = await fetch(buildUrl(path, query), { headers, signal }); }
  catch { throw new ApiError("Cannot reach the server."); }
  if (!response.ok) {
    if (response.status === 401) adapter?.onUnauthorized();
    throw new ApiError(errorMessage, response.status);
  }
  return response.blob();
}
