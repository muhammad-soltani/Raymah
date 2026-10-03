import type { Permission } from '../utils/permissions'

export interface AuthUser {
  id: string
  phone: string
  firstName: string | null
  lastName: string | null
  email: string | null
  hasPassword: boolean
  roles: string[]
  permissions: Permission[]
}

export interface OtpRequestResult {
  /** Seconds until the code expires. */
  expiresIn: number
  /** Seconds until another code may be requested. */
  resendIn: number
}

export interface SessionInfo {
  id: string
  userAgent: string | null
  ip: string | null
  lastSeenAt: string
  createdAt: string
  current: boolean
}

export interface Address {
  id: string
  title: string
  recipientName: string
  recipientPhone: string
  province: string
  city: string
  postalCode: string
  addressLine: string
  isDefault: boolean
}
