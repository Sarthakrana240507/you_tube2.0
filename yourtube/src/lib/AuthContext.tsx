import { signInWithPopup, signOut } from "firebase/auth";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { auth, provider } from "./firebase";
import {
  authApi,
  errorCode,
  errorMessage,
  onSessionEnded,
  refreshSession,
  setAccessToken,
  type Session,
} from "./axiosinstance";
import { useHydrated, useStorage, writeStorage } from "./storage";
import type { User } from "@/types";

// The profile is cached for display. It grants nothing: the server checks the token.
const KEY = "user";

export interface OtpChallenge {
  otpRequired: true;
  challenge: string;
}
type SignInResult = Session | OtpChallenge;

interface AuthValue {
  user: User | null;
  /** True once the session has been restored; do not redirect before that. */
  ready: boolean;
  setUser: (user: User) => void;
  /** Each sign-in method returns a challenge if an e-mailed code is still needed. */
  signIn: (email: string, password: string) => Promise<OtpChallenge | null>;
  signInWithGoogle: () => Promise<OtpChallenge | null>;
  verifyOtp: (challenge: string, code: string) => Promise<void>;
  logout: () => Promise<void>;
  /** Forgets the session in this browser after the server has already ended it. */
  clearSession: () => void;
}

const AuthContext = createContext<AuthValue | null>(null);

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside UserProvider");
  return value;
}

const parse = (raw: string | null): User | null => {
  try {
    const value = raw ? JSON.parse(raw) : null;
    return value?._id ? value : null;
  } catch {
    return null;
  }
};

const setUser = (user: User) => writeStorage(KEY, JSON.stringify(user));

const clearSession = () => {
  setAccessToken(null);
  writeStorage(KEY, null);
};

function accept(result: SignInResult) {
  if ("otpRequired" in result) return result;
  // The token is set first because showing the user starts authenticated requests.
  setAccessToken(result.accessToken);
  setUser(result.user);
  return null;
}

export function UserProvider({ children }: { children: ReactNode }) {
  const raw = useStorage(KEY);
  const hydrated = useHydrated();
  const [restored, setRestored] = useState(false);
  const ready = hydrated && restored;
  const user = useMemo(() => (ready ? parse(raw) : null), [ready, raw]);

  useEffect(() => {
    onSessionEnded(clearSession);
    const restore = localStorage.getItem(KEY)
      ? refreshSession()
          .then(({ user: fresh }) => setUser(fresh))
          .catch((error) => {
            // Keep the cached profile if the server is only temporarily unreachable.
            if (["SESSION_EXPIRED", "ACCOUNT_SUSPENDED"].includes(errorCode(error) ?? "")) clearSession();
            else console.warn("Could not restore the session:", errorMessage(error));
          })
      : Promise.resolve();
    restore.finally(() => setRestored(true));
  }, []);

  // Signing out in another tab removes the cached profile here too.
  useEffect(() => {
    if (ready && !raw) setAccessToken(null);
  }, [ready, raw]);

  const signIn = useCallback(async (email: string, password: string) => {
    const { data } = await authApi.post<SignInResult>("/login", { email, password });
    return accept(data);
  }, []);

  const signInWithGoogle = useCallback(async () => {
    const result = await signInWithPopup(auth, provider);
    const idToken = await result.user.getIdToken();
    const { data } = await authApi.post<SignInResult>("/google", { idToken });
    // Our own session takes over; Firebase's is not needed any more.
    await signOut(auth).catch(() => {});
    return accept(data);
  }, []);

  const verifyOtp = useCallback(async (challenge: string, code: string) => {
    const { data } = await authApi.post<Session>("/otp/verify", { challenge, code });
    accept(data);
  }, []);

  const logout = useCallback(async () => {
    try {
      await authApi.post("/logout");
    } catch (error) {
      console.warn("Sign out could not reach the server:", errorMessage(error));
    }
    clearSession();
  }, []);

  const value = useMemo(
    () => ({ user, ready, setUser, signIn, signInWithGoogle, verifyOtp, logout, clearSession }),
    [user, ready, signIn, signInWithGoogle, verifyOtp, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
