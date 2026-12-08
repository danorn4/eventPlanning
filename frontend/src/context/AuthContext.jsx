import { createContext, useContext, useEffect, useState } from "react";
import { getMe } from "../api/client";
import { supabase } from "../lib/supabase";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [client, setClient] = useState(null);
  const [loading, setLoading] = useState(true);

  async function syncClient(nextSession) {
    setSession(nextSession);
    if (!nextSession) {
      setClient(null);
      setLoading(false);
      return;
    }
    try {
      const me = await getMe();
      setClient(me);
    } catch {
      setClient(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      syncClient(data.session);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      syncClient(nextSession);
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  async function signOut() {
    await supabase.auth.signOut();
    setSession(null);
    setClient(null);
  }

  return (
    <AuthContext.Provider value={{ session, client, loading, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}