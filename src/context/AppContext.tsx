import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  type FC,
  type ReactNode,
} from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { AppState } from 'react-native'
import type {
  UserContext,
  UserMedicalCenter,
  Speciality,
  MedicalSystem,
  Qualification,
  SwitchContextResponse,
} from '../services/types'
import {
  getSpecialties,
  getMedicalSystems,
  getQualifications,
  unregisterDeviceToken,
  onSessionExpired,
  refreshSessionQuietly,
  getContexts,
} from '../services/api'

interface AuthUser {
  id: string
  name: string
  phoneNumber: string
  emailAddress: string
  role: string
  medicalCenterId: string
}

type ActiveDoctor = SwitchContextResponse['data']['doctor']

interface AppContextValue {
  user: AuthUser | null
  setUser: (u: AuthUser | null) => void
  accessToken: string | null
  refreshToken: string | null
  setTokens: (access: string, refresh: string) => Promise<void>
  contexts: UserContext[]
  setContexts: (c: UserContext[]) => void
  /** Reload the profiles from the server and update the current clinic's
   *  details (e.g. after it was edited on the web). Returns the profiles. */
  refreshActiveContext: () => Promise<UserContext[] | null>
  activeContext: UserContext | null
  setActiveContext: (c: UserContext) => Promise<void>
  activeDoctor: ActiveDoctor
  setActiveDoctor: (d: ActiveDoctor) => Promise<void>
  logout: (opts?: { local?: boolean }) => Promise<void>
  specialties: Speciality[]
  medicalSystems: MedicalSystem[]
  qualifications: Qualification[]
  isInitialized: boolean
  fcmToken: string | null
  setFcmToken: (token: string | null) => void
}

const AppContext = createContext<AppContextValue>(null!)

export const AppProvider: FC<{ children: ReactNode }> = ({ children }) => {
  const [isInitialized, setIsInitialized] = useState(false)
  const [user, setUser] = useState<AuthUser | null>(null)
  const [accessToken, setAccessToken] = useState<string | null>(null)
  const [refreshToken, setRefreshToken] = useState<string | null>(null)
  const [contexts, setContexts] = useState<UserContext[]>([])
  const [activeContext, setActiveContextState] = useState<UserContext | null>(null)
  const [activeDoctor, setActiveDoctorState] = useState<ActiveDoctor>(null)
  const [specialties, setSpecialties] = useState<Speciality[]>([])
  const [medicalSystems, setMedicalSystems] = useState<MedicalSystem[]>([])
  const [qualifications, setQualifications] = useState<Qualification[]>([])
  const [fcmToken, setFcmToken] = useState<string | null>(null)

  // Rehydrate from AsyncStorage on mount
  useEffect(() => {
    const rehydrate = async () => {
      try {
        const [
          storedAccess,
          storedRefresh,
          storedClinic,
          storedRole,
          storedDoctor,
        ] = await AsyncStorage.multiGet([
          'accessToken',
          'refreshToken',
          'selectedClinic',
          'selectedRole',
          'activeDoctor',
        ])

        const access = storedAccess[1]
        const refresh = storedRefresh[1]
        const clinicJson = storedClinic[1]
        const role = storedRole[1]
        const doctorJson = storedDoctor[1]

        if (access) setAccessToken(access)
        if (refresh) setRefreshToken(refresh)
        if (clinicJson && role) {
          try {
            const mc = JSON.parse(clinicJson) as UserMedicalCenter
            setActiveContextState({ role, medicalCenter: mc })
          } catch {}
        }
        if (doctorJson) {
          try {
            setActiveDoctorState(JSON.parse(doctorJson))
          } catch {}
        }
      } finally {
        setIsInitialized(true)
      }
    }
    rehydrate()
  }, [])

  // Load metadata when we have a token
  useEffect(() => {
    if (!accessToken) return
    getSpecialties().then(r => { if (r.success) setSpecialties(r.data) }).catch(() => {})
    getMedicalSystems().then(r => { if (r.success) setMedicalSystems(r.data) }).catch(() => {})
    getQualifications().then(r => { if (r.success) setQualifications(r.data) }).catch(() => {})
  }, [accessToken])

  const setTokens = async (access: string, refresh: string) => {
    setAccessToken(access)
    setRefreshToken(refresh)
    await AsyncStorage.multiSet([
      ['accessToken', access],
      ['refreshToken', refresh],
    ])
  }

  const setActiveContext = async (ctx: UserContext) => {
    setActiveContextState(ctx)
    await AsyncStorage.multiSet([
      ['selectedRole', ctx.role],
      ['selectedClinic', JSON.stringify(ctx.medicalCenter)],
    ])
  }

  const setActiveDoctor = async (d: ActiveDoctor) => {
    setActiveDoctorState(d)
    if (d) {
      await AsyncStorage.setItem('activeDoctor', JSON.stringify(d))
    } else {
      await AsyncStorage.removeItem('activeDoctor')
    }
  }

  const logout = async (opts?: { local?: boolean }) => {
    // Unregister device token from backend before clearing auth state.
    // Skipped when the session already expired: that call would only fail.
    if (fcmToken && !opts?.local) {
      try {
        await unregisterDeviceToken(fcmToken)
      } catch (e) {
        console.warn('[logout] Failed to unregister device token:', e)
      }
      setFcmToken(null)
    }
    setUser(null)
    setAccessToken(null)
    setRefreshToken(null)
    setContexts([])
    setSpecialties([])
    setMedicalSystems([])
    setQualifications([])
    setActiveContextState(null)
    setActiveDoctorState(null)
    await AsyncStorage.multiRemove([
      'accessToken',
      'refreshToken',
      'selectedRole',
      'selectedClinic',
      'activeDoctor',
      'selectedContextId',
      'pendingClinicSetup',
    ])
  }

  // Fresh clinic details for the profile in use (the stored copy is from
  // login time, so edits made on the web wouldn't show otherwise).
  const activeRef = useRef(activeContext)
  activeRef.current = activeContext
  const refreshActiveContext = async (): Promise<UserContext[] | null> => {
    try {
      const res = await getContexts()
      if (!res.success) return null
      setContexts(res.data)
      const cur = activeRef.current
      const match = cur
        ? res.data.find(
            c => c.role === cur.role && c.medicalCenter?.id === cur.medicalCenter?.id,
          )
        : undefined
      if (cur && match) {
        await setActiveContext({
          ...cur,
          ...match,
          medicalCenter: { ...cur.medicalCenter, ...match.medicalCenter },
        })
      }
      return res.data
    } catch {
      return null
    }
  }
  const refreshCtxRef = useRef(refreshActiveContext)
  refreshCtxRef.current = refreshActiveContext

  // The server ended the login (refresh token rejected): go to the login
  // screen instead of leaving screens stuck on "Invalid or expired token".
  const logoutRef = useRef(logout)
  logoutRef.current = logout
  useEffect(() => onSessionExpired(() => { logoutRef.current({ local: true }) }), [])

  // Coming back to the app after a while: renew the session first, so the
  // screens' first requests don't all hit an expired token at once.
  useEffect(() => {
    if (!accessToken) return
    let leftAt = 0
    const sub = AppState.addEventListener('change', state => {
      if (state !== 'active') {
        if (!leftAt) leftAt = Date.now()
        return
      }
      const away = leftAt ? Date.now() - leftAt : 0
      leftAt = 0
      if (away > 30 * 1000) refreshCtxRef.current()
      if (away > 10 * 60 * 1000) {
        refreshSessionQuietly().then(ok => {
          if (!ok) return
          AsyncStorage.multiGet(['accessToken', 'refreshToken']).then(([a, r]) => {
            if (a[1]) setAccessToken(a[1])
            if (r[1]) setRefreshToken(r[1])
          })
        })
      }
    })
    return () => sub.remove()
  }, [accessToken])

  return (
    <AppContext.Provider
      value={{
        user,
        setUser,
        accessToken,
        refreshToken,
        setTokens,
        contexts,
        setContexts,
        refreshActiveContext,
        activeContext,
        setActiveContext,
        activeDoctor,
        setActiveDoctor,
        logout,
        specialties,
        medicalSystems,
        qualifications,
        isInitialized,
        fcmToken,
        setFcmToken,
      }}
    >
      {children}
    </AppContext.Provider>
  )
}

export const useAppContext = () => useContext(AppContext)
