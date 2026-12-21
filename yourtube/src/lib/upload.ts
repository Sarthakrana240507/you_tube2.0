import axios, { isAxiosError } from "axios";
import api, { errorCode } from "./axiosinstance";
import type { Video } from "@/types";

interface Session {
  uploadId: string;
  /** A path on our API, or the cloud store's own address with the signed fields it needs. */
  target: { url: string; fields?: Record<string, string | number> };
}

export interface UploadDetails {
  videotitle: string;
  description: string;
  category: string;
  visibility: string;
  publish: boolean;
}

/**
 * One file's upload: announce, send, confirm. Calling `send` again after a failure re-sends the
 * file to the same upload, so the details are not asked for twice.
 */
export function createUploader(file: File, details: UploadDetails) {
  let session: Session | null = null;
  let abort: AbortController | null = null;

  return {
    async send(onProgress: (percent: number) => void): Promise<Video> {
      abort = new AbortController();
      const { signal } = abort;
      session ??= (await api.post<Session>("/uploads", { fileName: file.name, size: file.size, ...details }, { signal })).data;

      const { url, fields } = session.target;
      const form = new FormData();
      for (const [name, value] of Object.entries(fields ?? {})) form.append(name, String(value));
      form.append("file", file);
      const options = {
        timeout: 0,
        signal,
        onUploadProgress: (event: { loaded: number; total?: number }) => event.total && onProgress(Math.round((event.loaded * 100) / event.total)),
      };
      try {
        // The cloud store gets the file without our sign-in details.
        if (fields) await axios.post(url, form, options);
        else await api.post(url, form, options);
        return (await api.post<Video>(`/uploads/${session.uploadId}/complete`, {}, { signal })).data;
      } catch (error) {
        const refusal = isAxiosError(error) && error.config?.url === url ? error.response?.data?.error?.message : undefined;
        if (fields && refusal) {
          // Its signature lasts an hour, so the next try starts a new upload.
          await api.delete(`/uploads/${session.uploadId}`).catch(() => {});
          session = null;
          throw new Error(refusal);
        }
        // An expired or refused upload cannot be continued; the next try starts a new one.
        if (["NOT_FOUND", "UNSUPPORTED_MEDIA_TYPE"].includes(errorCode(error) ?? "")) session = null;
        throw error;
      }
    },
    /** Stops the transfer and removes what the server holds. */
    async cancel() {
      abort?.abort();
      const open = session;
      session = null;
      if (open) await api.delete(`/uploads/${open.uploadId}`);
    },
  };
}
