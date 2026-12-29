import { create } from "zustand";
import { api, setCsrfToken } from "@/services/api";
import type { User } from "@/types/api";

interface AuthState {
  user: User | null;
  initialized: boolean;
  setSession: (user: User, csrfToken?: string) => void;
  clearSession: () => void;
  hydrate: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  initialized: false,
  setSession: (user, csrfToken) => {
    if (csrfToken) setCsrfToken(csrfToken);
    set({ user, initialized: true });
  },
  clearSession: () => {
    setCsrfToken(null);
    set({ user: null, initialized: true });
  },
  hydrate: async () => {
    try {
      const user = await api.users.me();
      set({ user, initialized: true });
    } catch {
      set({ user: null, initialized: true });
    }
  },
}));
