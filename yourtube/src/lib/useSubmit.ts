import { useState, type FormEvent } from "react";
import { errorCode, errorMessage } from "./axiosinstance";

/** Busy and error state for a form. */
export function useSubmit(action: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState({ message: "", code: "" });

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    setBusy(true);
    setFailure({ message: "", code: "" });
    try {
      await action();
    } catch (error) {
      setFailure({ message: errorMessage(error), code: errorCode(error) ?? "" });
    } finally {
      setBusy(false);
    }
  };

  return { submit, busy, error: failure.message, code: failure.code };
}
