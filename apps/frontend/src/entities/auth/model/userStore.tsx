import {
  onAuthStateChanged,
  signInAnonymously,
  type FirebaseAuthTypes,
} from "@react-native-firebase/auth";
import { createElement, useState, ReactNode, useEffect } from "react";
import { buildContext } from "react-simplikit";

import auth from "@/core/auth";

interface UserContextValues {
  user: FirebaseAuthTypes.User | null;
  authError: boolean;
  retryAuth: () => void;
}

const [UserContextProvider, useUserStore] = buildContext<UserContextValues>("UserContext", {
  user: null,
  authError: false,
  retryAuth: () => {},
});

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

  const retryAuth = () => {
    setAuthError(false);
    setAttempt((previous) => previous + 1);
  };

  // eslint-disable-next-line react/no-children-prop
  return createElement(UserContextProvider, { user, authError, retryAuth, children });
}

export { UserProvider, useUserStore };
