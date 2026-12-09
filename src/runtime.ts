import { Capacitor } from '@capacitor/core'

export const androidDownloadsAvailable = true
export const professionalVersion = '1.3.24'
export const professionalApkUrl = `https://raw.githubusercontent.com/GustavoShneiter/App-Machado/main/releases/android/Machado-Profissional-v${professionalVersion}.apk`
export const appVersion = import.meta.env.VITE_APP_EDITION === 'professional' ? professionalVersion : '1.21.25'
export const publicSiteUrl = import.meta.env.VITE_PUBLIC_SITE_URL || 'https://app-machado.45-140-203-243.sslip.io'
export const bookingSiteUrl = publicSiteUrl
export const managementSiteUrl = import.meta.env.VITE_MANAGEMENT_SITE_URL || 'https://gestao-machado.45-140-203-243.sslip.io'
export const professionalSiteUrl = import.meta.env.VITE_PROFESSIONAL_SITE_URL || 'https://profissionais-machado.45-140-203-243.sslip.io'

export function publicUnitSlug() {
  if (typeof window === 'undefined' || Capacitor.isNativePlatform()) return ''
  const path = window.location.pathname
  if (path !== '/' && !path.startsWith('/agendar') && path !== '/privacidade') return ''
  return new URLSearchParams(window.location.search).get('unidade')?.trim() || ''
}

export function unitPath(path: string) {
  const slug = publicUnitSlug()
  if (!slug) return path
  const url = new URL(path, 'https://machado.local')
  url.searchParams.set('unidade', slug)
  return url.pathname + url.search + url.hash
}

export function whatsappUrl(phone: string | null | undefined) {
  const digits = String(phone ?? '').replace(/\D/g, '')
  const number = digits.length === 10 || digits.length === 11 ? `55${digits}` : digits
  return /^55\d{10,11}$/.test(number) ? `https://wa.me/${number}` : null
}

export async function fetchWithTimeout(input: RequestInfo | URL, init?: RequestInit) {
  const controller = new AbortController()
  const abort = () => controller.abort(init?.signal?.reason)
  if (init?.signal?.aborted) abort()
  else init?.signal?.addEventListener('abort', abort, { once: true })
  const timer = window.setTimeout(() => controller.abort(), 20000)
  try {
    return await fetch(input, { ...init, signal: controller.signal })
  } finally {
    window.clearTimeout(timer)
    init?.signal?.removeEventListener('abort', abort)
  }
}
