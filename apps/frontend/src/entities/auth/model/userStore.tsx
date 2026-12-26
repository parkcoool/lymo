import {
  onAuthStateChanged,
  signInAnonymously,
  type FirebaseAuthTypes,
} from "@react-native-firebase/auth";
import { createContext, createElement, useCallback, useContext, useMemo, useState, ReactNode, useEffect } from "react";

import auth from "@/core/auth";

interface UserContextValues {
  user: FirebaseAuthTypes.User | null;
  authError: boolean;
  retryAuth: () => void;
}

const UserContext = createContext<UserContextValues | null>(null);

function useUserStore() {
  const state = useContext(UserContext);
  if (!state) throw new Error("UserProvider가 필요합니다.");
  return state;
}

function UserProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<FirebaseAuthTypes.User | null>(null);
  const [authError, setAuthError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    let signingIn = false;
    const unsubscribe = onAuthStateChanged(auth, (next) => {
      if (!active) return;
      setUser(next);
      if (next) {
        signingIn = false;
        setAuthError(false);
        return;
      }
      if (signingIn) return;

      signingIn = true;
      signInAnonymously(auth).catch(() => {
        if (active) setAuthError(true);
      });
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [attempt]);

  const retryAuth = useCallback(() => {
    setAuthError(false);
    setAttempt((previous) => previous + 1);
  }, []);

  const value = useMemo(() => ({
    user, authError, retryAuth,
  }), [user, authError, retryAuth]);
  return createElement(UserContext.Provider, { value }, children);
}

export { UserProvider, useUserStore };
