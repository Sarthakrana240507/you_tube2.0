import axios, { type AxiosInstance, type InternalAxiosRequestConfig } from "axios";
import { API_URL } from "./config";
import type { User } from "@/types";

// The access token lives in memory only, so scripts cannot read it from storage later.
let accessToken: string | null = null;
let sessionEnded: () => void = () => {};
export const setAccessToken = (token: string | null) => {
  accessToken = token;
};
export const getAccessToken = () => accessToken;
export const onSessionEnded = (handler: () => void) => {
  sessionEnded = handler;
};

const options = { timeout: 120000 }; // free hosting tiers can take a while to wake up
/** API calls, sent straight to the backend. */
const api = axios.create({ baseURL: `${API_URL}/api`, ...options });
/** Sign-in calls, sent through this site so that the cookie is included. */
export const authApi = axios.create({ baseURL: "/api/auth", ...options });

export interface Session {
  user: User;
  accessToken: string;
}

let refreshing: Promise<Session> | null = null;

/** Gets a new access token from the refresh cookie. Concurrent callers share one request. */
export function refreshSession() {
  refreshing ??= authApi
    .post<Session>("/refresh")
    .then(({ data }) => {
      accessToken = data.accessToken;
      return data;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

type Retryable = InternalAxiosRequestConfig & { retried?: boolean };

/** Responses arrive unwrapped from { success, data }; errors carry the server's message and code. */
function configure(instance: AxiosInstance) {
  instance.interceptors.request.use((config) => {
    if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
    return config;
  });
  instance.interceptors.response.use(
    (response) => {
      if (response.data?.success === true) response.data = response.data.data;
      return response;
    },
    async (error) => {
      if (axios.isCancel(error)) return Promise.reject(error);
      const body = error.response?.data?.error;
      const config = error.config as Retryable | undefined;

      // An expired token is renewed once and the request repeated.
      const stale = body?.code === "TOKEN_EXPIRED" || (body?.code === "UNAUTHENTICATED" && accessToken);
      if (stale && config && !config.retried) {
        config.retried = true;
        await refreshSession();
        return instance(config);
      }
      if (body?.code === "SESSION_EXPIRED" || body?.code === "ACCOUNT_SUSPENDED") sessionEnded();

      error.message =
        body?.message ??
        (error.code === "ECONNABORTED"
          ? "The server took too long to respond"
          : error.response
            ? "Something went wrong"
            : "Cannot reach the server");
      if (body?.code) error.code = body.code;
      return Promise.reject(error);
    }
  );
}
configure(api);
configure(authApi);

export const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong";
export const errorCode = (error: unknown) => (axios.isAxiosError(error) ? error.code : undefined);

export default api;
