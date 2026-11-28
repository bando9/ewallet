import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react"
import {
  ApiError,
  loginUser,
  refreshSession,
  logoutUser,
  getCurrentUser,
  type AuthSessionResponse,
  type AuthUserResponse,
  type CurrentUserResponse,
  type LoginPayload,
} from "@/service/auth-api"
import {
  AuthContext,
  type AuthContextValue,
  type AuthStatus,
} from "./auth-context"

interface AuthState {
  status: AuthStatus
  user: AuthUserResponse | null
  accessToken: string | null
  expiresAtUtc: string | null
}

const EMPTY_SESSION = {
  user: null,
  accessToken: null,
  expiresAtUtc: null,
} as const

interface AuthProviderProps {
  children: ReactNode
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [auth, setAuth] = useState<AuthState>({
    status: "checking",
    ...EMPTY_SESSION,
  })

  const applySession = useCallback(
    ({ user, accessToken, expiresAtUtc }: AuthSessionResponse): void => {
      setAuth({ status: "authenticated", user, accessToken, expiresAtUtc })
    },
    []
  )

  const clearSession = useCallback((): void => {
    setAuth({ status: "anonymous", ...EMPTY_SESSION })
  }, [])

  useEffect(() => {
    let active = true

    refreshSession()
      .then((session) => {
        if (active) applySession(session)
      })
      .catch(() => {
        if (active) clearSession()
      })

    return () => {
      active = false
    }
  }, [applySession, clearSession])

  const login = useCallback(
    async (credentials: LoginPayload): Promise<AuthSessionResponse> => {
      const session = await loginUser(credentials)
      applySession(session)
      return session
    },
    [applySession]
  )

  const refreshAccessToken =
    useCallback(async (): Promise<AuthSessionResponse> => {
      try {
        const session = await refreshSession()
        applySession(session)
        return session
      } catch (error) {
        if (error instanceof ApiError && [401, 403].includes(error.status)) {
          clearSession()
        }
        throw error
      }
    }, [applySession, clearSession])

  const loadCurrentUser =
    useCallback(async (): Promise<CurrentUserResponse> => {
      if (!auth.accessToken) {
        throw new ApiError(401, "Access Token belum tersedia.")
      }

      try {
        return await getCurrentUser(auth.accessToken)
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 401) throw error

        const { accessToken } = await refreshAccessToken()
        return getCurrentUser(accessToken)
      }
    }, [auth.accessToken, refreshAccessToken])

  const logout = useCallback(async (): Promise<void> => {
    try {
      await logoutUser()
    } finally {
      clearSession()
    }
  }, [clearSession])

  const contextValue = useMemo<AuthContextValue>(
    () => ({
      ...auth,
      isAuthenticated:
        auth.status === "authenticated" && Boolean(auth.accessToken),
      login,
      refreshAccessToken,
      loadCurrentUser,
      logout,
    }),
    [auth, login, refreshAccessToken, loadCurrentUser, logout]
  )

  return (
    <AuthContext.Provider value={contextValue}>{children}</AuthContext.Provider>
  )
}
