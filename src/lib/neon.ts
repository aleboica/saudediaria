const AUTH_URL = (import.meta.env.VITE_NEON_AUTH_URL ?? '').replace(/\/+$/, '');
const DATA_API_URL = (import.meta.env.VITE_NEON_DATA_API_URL ?? '').replace(/\/+$/, '');

const SESSION_TOKEN_KEY = 'saudediaria_session_token';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  image?: string | null;
}

export interface AuthSession {
  user: AuthUser;
  token?: string;
}

let cachedJwt: { token: string; expiresAt: number } | null = null;

function getStoredSessionToken(): string | null {
  try {
    return localStorage.getItem(SESSION_TOKEN_KEY);
  } catch {
    return null;
  }
}

function setStoredSessionToken(token: string | null) {
  try {
    if (token) {
      localStorage.setItem(SESSION_TOKEN_KEY, token);
    } else {
      localStorage.removeItem(SESSION_TOKEN_KEY);
    }
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

function decodeJwtExpiry(jwt: string): number {
  try {
    const payloadPart = jwt.split('.')[1];
    if (!payloadPart) return Date.now() + 5 * 60 * 1000;
    const normalized = payloadPart.replace(/-/g, '+').replace(/_/g, '/');
    const decoded = JSON.parse(atob(normalized)) as { exp?: number };
    return decoded.exp ? decoded.exp * 1000 : Date.now() + 5 * 60 * 1000;
  } catch {
    return Date.now() + 5 * 60 * 1000;
  }
}

function ensureConfig() {
  if (!AUTH_URL || !DATA_API_URL) {
    throw new Error(
      'Configuração do Neon ausente. Verifique VITE_NEON_AUTH_URL e VITE_NEON_DATA_API_URL no arquivo .env.'
    );
  }
}

function translateAuthError(message?: string, code?: string): string {
  const normalized = `${code ?? ''} ${message ?? ''}`.toLowerCase();

  if (
    normalized.includes('invalid_email_or_password') ||
    normalized.includes('invalid email or password') ||
    normalized.includes('invalid credentials') ||
    normalized.includes('user not found')
  ) {
    return 'Email ou senha incorretos. Confira os dados e tente novamente.';
  }

  if (
    normalized.includes('user_already_exists') ||
    normalized.includes('already exists') ||
    normalized.includes('already registered')
  ) {
    return 'Já existe uma conta cadastrada com este email. Tente fazer login.';
  }

  if (normalized.includes('password') && normalized.includes('short')) {
    return 'A senha precisa ter pelo menos 6 caracteres.';
  }

  if (normalized.includes('invalid email')) {
    return 'Digite um endereço de email válido.';
  }

  if (normalized.includes('failed to fetch') || normalized.includes('network')) {
    return 'Não foi possível conectar ao servidor. Verifique sua internet e tente novamente.';
  }

  return message || 'Não foi possível concluir a operação. Tente novamente.';
}

async function authFetch(path: string, init: RequestInit = {}): Promise<Response> {
  ensureConfig();

  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const sessionToken = getStoredSessionToken();
  if (sessionToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${sessionToken}`);
  }

  const response = await fetch(`${AUTH_URL}${path}`, {
    ...init,
    headers,
    credentials: 'include',
  });

  const headerSessionToken = response.headers.get('set-auth-token');
  if (headerSessionToken) {
    setStoredSessionToken(headerSessionToken);
  }

  const headerJwt = response.headers.get('set-auth-jwt');
  if (headerJwt) {
    cachedJwt = {
      token: headerJwt,
      expiresAt: decodeJwtExpiry(headerJwt),
    };
  }

  return response;
}

export const neonAuth = {
  async signUp(params: {
    name: string;
    email: string;
    password: string;
  }): Promise<AuthSession> {
    const response = await authFetch('/sign-up/email', {
      method: 'POST',
      body: JSON.stringify({
        name: params.name.trim(),
        email: params.email.trim().toLowerCase(),
        password: params.password,
      }),
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(translateAuthError(data.message, data.code));
    }

    if (data.token) {
      setStoredSessionToken(data.token);
    }

    return {
      user: data.user as AuthUser,
      token: data.token as string | undefined,
    };
  },

  async signIn(params: {
    email: string;
    password: string;
  }): Promise<AuthSession> {
    const response = await authFetch('/sign-in/email', {
      method: 'POST',
      body: JSON.stringify({
        email: params.email.trim().toLowerCase(),
        password: params.password,
        rememberMe: true,
      }),
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(translateAuthError(data.message, data.code));
    }

    if (data.token) {
      setStoredSessionToken(data.token);
    }

    return {
      user: data.user as AuthUser,
      token: data.token as string | undefined,
    };
  },

  async getSession(): Promise<AuthSession | null> {
    try {
      const response = await authFetch('/get-session', {
        method: 'GET',
      });

      if (!response.ok) {
        if (response.status === 401) {
          setStoredSessionToken(null);
          cachedJwt = null;
        }
        return null;
      }

      const data = await response.json().catch(() => null);
      if (!data || !data.user) {
        return null;
      }

      return {
        user: data.user as AuthUser,
        token: data.session?.token as string | undefined,
      };
    } catch {
      return null;
    }
  },

  async getJwt(forceRefresh = false): Promise<string> {
    if (!forceRefresh && cachedJwt && cachedJwt.expiresAt > Date.now() + 30_000) {
      return cachedJwt.token;
    }

    const response = await authFetch('/token', {
      method: 'GET',
    });

    if (!response.ok) {
      cachedJwt = null;
      throw new Error('Sua sessão expirou. Faça login novamente.');
    }

    const data = (await response.json().catch(() => ({}))) as { token?: string };
    if (!data.token) {
      throw new Error('Não foi possível obter o token de acesso seguro.');
    }

    cachedJwt = {
      token: data.token,
      expiresAt: decodeJwtExpiry(data.token),
    };

    return data.token;
  },

  async signOut(): Promise<void> {
    try {
      await authFetch('/sign-out', {
        method: 'POST',
        body: JSON.stringify({}),
      });
    } finally {
      setStoredSessionToken(null);
      cachedJwt = null;
    }
  },
};

export interface DataApiRequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  query?: Record<string, string>;
  body?: unknown;
  prefer?: string;
}

export async function neonDataRequest<T>(
  table: string,
  options: DataApiRequestOptions = {}
): Promise<T> {
  ensureConfig();

  const buildRequest = async (forceRefresh = false) => {
    const jwt = await neonAuth.getJwt(forceRefresh);
    const url = new URL(`${DATA_API_URL}/${table}`);

    if (options.query) {
      for (const [key, value] of Object.entries(options.query)) {
        url.searchParams.set(key, value);
      }
    }

    const headers: Record<string, string> = {
      Authorization: `Bearer ${jwt}`,
      Accept: 'application/json',
    };

    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

    if (options.prefer) {
      headers['Prefer'] = options.prefer;
    }

    return fetch(url.toString(), {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  };

  let response = await buildRequest(false);

  if (response.status === 401) {
    response = await buildRequest(true);
  }

  if (!response.ok) {
    const errBody = await response.json().catch(() => ({}));
    const detail = errBody.message || errBody.details || `Erro ${response.status}`;
    throw new Error(detail);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  if (!text) {
    return undefined as T;
  }

  return JSON.parse(text) as T;
}
