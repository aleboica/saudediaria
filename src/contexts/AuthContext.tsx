import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { neonAuth, neonDataRequest, type AuthUser } from '@/lib/neon';
import type { PerfilSaude, TamanhoFonte } from '@/types/database';

interface AuthContextValue {
  user: AuthUser | null;
  perfil: PerfilSaude | null;
  loading: boolean;
  fontSize: TamanhoFonte;
  setFontSize: (size: TamanhoFonte) => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (name: string, email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshPerfil: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const FONT_SIZE_KEY = 'saudediaria_font_size';

function getInitialFontSize(): TamanhoFonte {
  try {
    const saved = localStorage.getItem(FONT_SIZE_KEY);
    if (saved === 'normal' || saved === 'grande' || saved === 'extra_grande') {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return 'grande';
}

function applyFontSizeToDom(size: TamanhoFonte) {
  document.documentElement.setAttribute('data-font-size', size);
  try {
    localStorage.setItem(FONT_SIZE_KEY, size);
  } catch {
    // Ignore storage errors
  }
}

async function fetchOrCreatePerfil(authUser: AuthUser, fallbackName?: string): Promise<PerfilSaude | null> {
  try {
    const existing = await neonDataRequest<PerfilSaude[]>('perfis_saude', {
      method: 'GET',
      query: {
        select: '*',
        user_id: `eq.${authUser.id}`,
        limit: '1',
      },
    });

    if (existing && existing.length > 0) {
      return existing[0];
    }

    const created = await neonDataRequest<PerfilSaude[]>('perfis_saude', {
      method: 'POST',
      prefer: 'return=representation',
      body: {
        user_id: authUser.id,
        nome: (fallbackName || authUser.name || 'Usuário').trim(),
        email: authUser.email.trim().toLowerCase(),
        tamanho_fonte: getInitialFontSize(),
      },
    });

    return created?.[0] ?? null;
  } catch (err) {
    console.error('Erro ao carregar ou criar perfil de saúde:', err);
    return null;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [perfil, setPerfil] = useState<PerfilSaude | null>(null);
  const [loading, setLoading] = useState(true);
  const [fontSize, setFontSizeState] = useState<TamanhoFonte>(getInitialFontSize);

  useEffect(() => {
    applyFontSizeToDom(fontSize);
  }, [fontSize]);

  const hydratePerfil = useCallback(async (authUser: AuthUser, fallbackName?: string) => {
    const loaded = await fetchOrCreatePerfil(authUser, fallbackName);
    setPerfil(loaded);
    if (
      loaded?.tamanho_fonte === 'normal' ||
      loaded?.tamanho_fonte === 'grande' ||
      loaded?.tamanho_fonte === 'extra_grande'
    ) {
      setFontSizeState(loaded.tamanho_fonte);
    }
  }, []);

  useEffect(() => {
    let active = true;

    async function init() {
      try {
        const session = await neonAuth.getSession();
        if (!active) return;

        if (session?.user) {
          setUser(session.user);
          await hydratePerfil(session.user);
        } else {
          setUser(null);
          setPerfil(null);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void init();

    return () => {
      active = false;
    };
  }, [hydratePerfil]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      const session = await neonAuth.signIn({ email, password });
      setUser(session.user);
      await hydratePerfil(session.user);
    },
    [hydratePerfil]
  );

  const signUp = useCallback(
    async (name: string, email: string, password: string) => {
      const session = await neonAuth.signUp({ name, email, password });
      setUser(session.user);
      await hydratePerfil(session.user, name);
    },
    [hydratePerfil]
  );

  const signOut = useCallback(async () => {
    await neonAuth.signOut();
    setUser(null);
    setPerfil(null);
  }, []);

  const refreshPerfil = useCallback(async () => {
    if (!user) return;
    await hydratePerfil(user);
  }, [user, hydratePerfil]);

  const setFontSize = useCallback(
    async (size: TamanhoFonte) => {
      setFontSizeState(size);
      applyFontSizeToDom(size);

      if (user) {
        try {
          const updated = await neonDataRequest<PerfilSaude[]>('perfis_saude', {
            method: 'PATCH',
            query: { user_id: `eq.${user.id}` },
            prefer: 'return=representation',
            body: { tamanho_fonte: size },
          });
          if (updated?.[0]) {
            setPerfil(updated[0]);
          }
        } catch (err) {
          console.error('Erro ao salvar tamanho da fonte:', err);
        }
      }
    },
    [user]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        perfil,
        loading,
        fontSize,
        setFontSize,
        signIn,
        signUp,
        signOut,
        refreshPerfil,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth deve ser usado dentro de AuthProvider.');
  }
  return ctx;
}
