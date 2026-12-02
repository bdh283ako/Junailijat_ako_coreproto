'use client'

import React, { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { Accessibility, Baby, ChevronDown, Cookie, Database, Download, HeartHandshake, LocateFixed, LogOut, MapPin, Navigation, RefreshCw, Search, Shield, SlidersHorizontal, Sparkles, Trash2, Users } from 'lucide-react'
import { getAiConsentStorageKey, type AiConsentStatus } from './FamilyAiChatPanel'
import {
  AGE_GROUP_OPTIONS,
  AuthenticatedGoogleUser,
  DEFAULT_ACTIVITY_TAGS,
  inferAgeGroupsFromChildren,
  UserProfileState,
} from '@/lib/perhepiiri/protoData'
import {
  findNearestPksArea,
  formatTargetCitiesLabel,
  parseTargetCities,
  PKS_ALL_CITIES,
  PKS_AREA_OPTIONS,
  PKS_CITIES,
  resolvePksAreaOption,
  serializeTargetCities,
  type PksCityName,
} from '@/lib/perhepiiri/pksAreas'

interface DigitransitAddressSuggestion {
  label: string
  streetAddress: string | null
  postalCode: string | null
  municipality: string | null
  lat: number
  lon: number
}

interface ProfileSettingsPanelProps {
  currentUser: AuthenticatedGoogleUser
  profile: UserProfileState
  onChangeProfile: React.Dispatch<React.SetStateAction<UserProfileState>>
  totalParentsCount: number
  filteredDeckCount: number
  dbFeedCount: number
  profileSavedToast: boolean
  transientResetToast: boolean
  authRedirecting: boolean
  debugEnabled?: boolean
  onOpenMembers: () => void
  onOpenStoreInspector: () => void
  onSaveProfile: () => void
  onResetTransientData: () => void
  onSignOut: () => void
  onLogSelection: (action: string, detail: string) => void
}

export function ProfileSettingsPanel({
  currentUser,
  profile,
  onChangeProfile,
  totalParentsCount,
  filteredDeckCount,
  dbFeedCount,
  profileSavedToast,
  transientResetToast,
  authRedirecting,
  debugEnabled = false,
  onOpenMembers,
  onOpenStoreInspector,
  onSaveProfile,
  onResetTransientData,
  onSignOut,
  onLogSelection,
}: ProfileSettingsPanelProps) {
  const inferredAges = inferAgeGroupsFromChildren(profile.children)
  const [locationStatus, setLocationStatus] = useState<
    'idle' | 'locating' | 'ready' | 'saved' | 'denied' | 'unavailable' | 'error'
  >(profile.exactLocation ? 'saved' : 'idle')
  const [locationError, setLocationError] = useState('')
  const [editingExactCoords, setEditingExactCoords] = useState(false)
  const [exactLatInput, setExactLatInput] = useState('')
  const [exactLngInput, setExactLngInput] = useState('')
  const [exactCoordError, setExactCoordError] = useState('')
  const [resolvedAddress, setResolvedAddress] = useState<string | null>(
    profile.exactLocation?.address ?? null,
  )
  const [loadingReverseAddress, setLoadingReverseAddress] = useState(false)
  const [addressQuery, setAddressQuery] = useState('')
  const [addressSuggestions, setAddressSuggestions] = useState<DigitransitAddressSuggestion[]>([])
  const [searchingAddress, setSearchingAddress] = useState(false)
  const [addressSearchError, setAddressSearchError] = useState('')
  const [addressConfigured, setAddressConfigured] = useState<boolean | null>(null)
  const lastReversedKeyRef = useRef<string | null>(null)
  const skipNextAutocompleteRef = useRef(false)
  const [cityDropdownOpen, setCityDropdownOpen] = useState(false)
  const cityDropdownRef = useRef<HTMLDivElement>(null)
  const [gdprDeleteOpen, setGdprDeleteOpen] = useState(false)
  const [gdprConfirmText, setGdprConfirmText] = useState('')
  const [gdprDeleting, setGdprDeleting] = useState(false)
  const [gdprDeleteError, setGdprDeleteError] = useState('')
  const [aiConsentStatus, setAiConsentStatus] = useState<AiConsentStatus>('pending')
  const [aiConsentResetNotice, setAiConsentResetNotice] = useState(false)

  const aiConsentStorageKey = getAiConsentStorageKey(profile)

  useEffect(() => {
    let cancelled = false
    if (typeof window !== 'undefined') {
      try {
        const saved = window.localStorage.getItem(aiConsentStorageKey)
        if (saved === 'accepted' || saved === 'declined') {
          setAiConsentStatus(saved)
        } else {
          setAiConsentStatus('pending')
        }
      } catch {
        setAiConsentStatus('pending')
      }
    }
    void fetch('/api/akocoreproto-antigravity/ai-consent', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { status?: AiConsentStatus } | null) => {
        if (cancelled || !data?.status) return
        if (data.status === 'accepted' || data.status === 'declined' || data.status === 'pending') {
          setAiConsentStatus(data.status)
        }
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [aiConsentStorageKey])

  const handleResetAiConsentBlock = () => {
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem(aiConsentStorageKey)
      } catch {
        // Ignore storage errors
      }
    }
    setAiConsentStatus('pending')
    setAiConsentResetNotice(true)
    void fetch('/api/akocoreproto-antigravity/ai-consent', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'pending' }),
      cache: 'no-store',
    }).catch(() => undefined)
    onLogSelection('AI_CONSENT_RESET', 'AI-apurin käyttökielto nollattu profiilista')
  }

  const handleGdprDeleteAccount = async () => {
    if (gdprConfirmText.trim().toUpperCase() !== 'POISTA') {
      setGdprDeleteError('Kirjoita kenttään POISTA vahvistaaksesi pysyvän poiston.')
      return
    }
    setGdprDeleting(true)
    setGdprDeleteError('')
    try {
      const res = await fetch('/api/akocoreproto-antigravity/gdpr/delete-account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmText: 'POISTA' }),
        cache: 'no-store',
      })
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string }
      if (!res.ok) {
        throw new Error(json.error || `Profiilin poisto epäonnistui (HTTP ${res.status})`)
      }
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.removeItem(aiConsentStorageKey)
        } catch {
          // Ignore storage errors
        }
      }
      onLogSelection('GDPR_DELETE_ACCOUNT', 'confirmed')
      onResetTransientData()
      onSignOut()
    } catch (err) {
      setGdprDeleteError(
        err instanceof Error ? err.message : 'Profiilin poisto epäonnistui.',
      )
      setGdprDeleting(false)
    }
  }

  const selectedTargetCities = parseTargetCities(profile.filters.targetCity)

  useEffect(() => {
    if (!cityDropdownOpen) return
    const handleOutside = (event: MouseEvent) => {
      if (cityDropdownRef.current && !cityDropdownRef.current.contains(event.target as Node)) {
        setCityDropdownOpen(false)
      }
    }
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setCityDropdownOpen(false)
    }
    document.addEventListener('mousedown', handleOutside)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      document.removeEventListener('keydown', handleKey)
    }
  }, [cityDropdownOpen])

  const toggleTargetCity = (city: PksCityName) => {
    onChangeProfile((prev) => {
      const current = parseTargetCities(prev.filters.targetCity)
      const next = current.includes(city)
        ? current.filter((c) => c !== city)
        : [...current, city]
      return {
        ...prev,
        filters: { ...prev.filters, targetCity: serializeTargetCities(next) },
      }
    })
  }

  const savedExactCoords: [number, number] | null = profile.exactLocation
    ? [profile.exactLocation.lat, profile.exactLocation.lng]
    : null
  const savedLat = savedExactCoords?.[0] ?? null
  const savedLng = savedExactCoords?.[1] ?? null
  const savedAddressOverride = profile.exactLocation?.address?.trim() || null

  useEffect(() => {
    if (savedLat === null || savedLng === null) {
      setResolvedAddress(null)
      setLoadingReverseAddress(false)
      lastReversedKeyRef.current = null
      return
    }
    const coordKey = `${savedLat.toFixed(5)},${savedLng.toFixed(5)}`
    if (savedAddressOverride) {
      setResolvedAddress(savedAddressOverride)
      setLoadingReverseAddress(false)
      lastReversedKeyRef.current = coordKey
      return
    }
    if (lastReversedKeyRef.current === coordKey) return

    let cancelled = false
    const controller = new AbortController()
    setLoadingReverseAddress(true)
    fetch(
      `/api/akocoreproto-antigravity/geo/address?lat=${encodeURIComponent(String(savedLat))}&lon=${encodeURIComponent(String(savedLng))}`,
      { cache: 'no-store', signal: controller.signal },
    )
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          json: {
            configured?: boolean
            address?: DigitransitAddressSuggestion | null
          } | null,
        ) => {
          if (cancelled || !json) return
          lastReversedKeyRef.current = coordKey
          if (typeof json.configured === 'boolean') setAddressConfigured(json.configured)
          const label = json.address?.label ?? null
          setResolvedAddress(label)
          if (label) {
            setAddressQuery((prev) => (prev.trim() ? prev : label))
          }
        },
      )
      .catch(() => {
        if (!cancelled) setResolvedAddress(null)
      })
      .finally(() => {
        if (!cancelled) setLoadingReverseAddress(false)
      })

    return () => {
      cancelled = true
      controller.abort()
      setLoadingReverseAddress(false)
    }
  }, [savedLat, savedLng, savedAddressOverride])

  useEffect(() => {
    if (!editingExactCoords) {
      setSearchingAddress(false)
      return
    }
    if (skipNextAutocompleteRef.current) {
      skipNextAutocompleteRef.current = false
      setSearchingAddress(false)
      return
    }
    const q = addressQuery.trim()
    if (q.length < 2) {
      setAddressSuggestions([])
      setAddressSearchError('')
      setSearchingAddress(false)
      return
    }

    let cancelled = false
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      setSearchingAddress(true)
      setAddressSearchError('')
      fetch(
        `/api/akocoreproto-antigravity/geo/address?q=${encodeURIComponent(q)}`,
        { cache: 'no-store', signal: controller.signal },
      )
        .then(async (res) => {
          const payload = (await res.json().catch(() => null)) as {
            configured?: boolean
            suggestions?: DigitransitAddressSuggestion[]
            error?: string
          } | null
          if (!res.ok) {
            throw new Error(payload?.error || `Osoitehaku epäonnistui (HTTP ${res.status})`)
          }
          return payload
        })
        .then((json) => {
          if (cancelled || !json) return
          if (typeof json.configured === 'boolean') setAddressConfigured(json.configured)
          setAddressSuggestions(Array.isArray(json.suggestions) ? json.suggestions : [])
        })
        .catch((err: unknown) => {
          if (cancelled) return
          if (err instanceof DOMException && err.name === 'AbortError') return
          setAddressSuggestions([])
          setAddressSearchError(
            err instanceof Error ? err.message : 'Osoitehaku epäonnistui.',
          )
        })
        .finally(() => {
          if (!cancelled) setSearchingAddress(false)
        })
    }, 250)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
      controller.abort()
      setSearchingAddress(false)
    }
  }, [addressQuery, editingExactCoords])

  const openExactCoordsEditor = () => {
    const baseLat = profile.exactLocation?.lat ?? profile.homeCoords[0]
    const baseLng = profile.exactLocation?.lng ?? profile.homeCoords[1]
    setExactLatInput(baseLat.toFixed(5))
    setExactLngInput(baseLng.toFixed(5))
    skipNextAutocompleteRef.current = Boolean(resolvedAddress)
    setAddressQuery(resolvedAddress ?? '')
    setAddressSuggestions([])
    setAddressSearchError('')
    setExactCoordError('')
    setEditingExactCoords((open) => !open)
  }

  const selectAddressSuggestion = (suggestion: DigitransitAddressSuggestion) => {
    skipNextAutocompleteRef.current = true
    setAddressQuery(suggestion.label)
    setExactLatInput(suggestion.lat.toFixed(5))
    setExactLngInput(suggestion.lon.toFixed(5))
    setResolvedAddress(suggestion.label)
    lastReversedKeyRef.current = `${suggestion.lat.toFixed(5)},${suggestion.lon.toFixed(5)}`
    setAddressSuggestions([])
    setAddressSearchError('')
    setExactCoordError('')
  }

  const fetchAddressFromInputs = async () => {
    const parsedLat = Number(exactLatInput.trim().replace(',', '.'))
    const parsedLng = Number(exactLngInput.trim().replace(',', '.'))
    if (!Number.isFinite(parsedLat) || !Number.isFinite(parsedLng)) {
      setExactCoordError('Syötä kelvolliset koordinaatit ennen osoitteen hakua.')
      return
    }
    setLoadingReverseAddress(true)
    setExactCoordError('')
    try {
      const res = await fetch(
        `/api/akocoreproto-antigravity/geo/address?lat=${encodeURIComponent(String(parsedLat))}&lon=${encodeURIComponent(String(parsedLng))}`,
        { cache: 'no-store' },
      )
      const json = (await res.json()) as {
        configured?: boolean
        address?: DigitransitAddressSuggestion | null
        error?: string
      }
      if (!res.ok) {
        throw new Error(json.error || `HTTP ${res.status}`)
      }
      if (typeof json.configured === 'boolean') setAddressConfigured(json.configured)
      if (json.address?.label) {
        setAddressQuery(json.address.label)
        setResolvedAddress(json.address.label)
        setAddressSuggestions([])
      } else {
        setExactCoordError('Koordinaateille ei löytynyt katuosoitetta — voit kirjoittaa osoitteen itse.')
      }
    } catch (err) {
      setExactCoordError(
        err instanceof Error ? err.message : 'Katuosoitteen haku koordinaateista epäonnistui.',
      )
    } finally {
      setLoadingReverseAddress(false)
    }
  }

  const saveExactCoords = () => {
    const parsedLat = Number(exactLatInput.trim().replace(',', '.'))
    const parsedLng = Number(exactLngInput.trim().replace(',', '.'))
    if (
      !Number.isFinite(parsedLat) ||
      !Number.isFinite(parsedLng) ||
      parsedLat < 59.5 ||
      parsedLat > 70.5 ||
      parsedLng < 19.0 ||
      parsedLng > 32.0
    ) {
      setExactCoordError(
        'Anna kelvolliset Suomen koordinaatit (esim. lat 60.20550, lng 24.65590).',
      )
      return
    }
    const coords: [number, number] = [parsedLat, parsedLng]
    const nearestArea = findNearestPksArea(coords)
    const manualAddress = addressQuery.trim().slice(0, 160) || undefined
    if (manualAddress) {
      setResolvedAddress(manualAddress)
      lastReversedKeyRef.current = `${parsedLat.toFixed(5)},${parsedLng.toFixed(5)}`
    } else {
      lastReversedKeyRef.current = null
    }
    onChangeProfile((prev) => ({
      ...prev,
      homeCity: nearestArea?.city ?? prev.homeCity,
      area: nearestArea?.value ?? prev.area,
      homeCoords: coords,
      locationSource: 'geolocation',
      exactLocation: {
        lat: parsedLat,
        lng: parsedLng,
        source: 'geolocation',
        ...(manualAddress ? { address: manualAddress } : {}),
      },
    }))
    onLogSelection('PROFILE_EXACT_COORDS_EDIT', `${parsedLat.toFixed(5)},${parsedLng.toFixed(5)}`)
    setLocationStatus('saved')
    setLocationError('')
    setExactCoordError('')
    setEditingExactCoords(false)
  }

  const clearExactCoords = () => {
    const meta = resolvePksAreaOption(profile.area)
    onChangeProfile((prev) => ({
      ...prev,
      homeCoords: meta?.coords ?? prev.homeCoords,
      locationSource: 'area',
      exactLocation: null,
    }))
    onLogSelection('PROFILE_EXACT_COORDS_CLEAR', profile.area)
    setLocationStatus('idle')
    setExactCoordError('')
    setEditingExactCoords(false)
  }

  const locateExactPosition = () => {
    if (!navigator.geolocation) {
      setLocationStatus('unavailable')
      setLocationError('Selainpaikannus ei ole saatavilla tässä laitteessa.')
      return
    }

    setLocationStatus('locating')
    setLocationError('')
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const coords: [number, number] = [position.coords.latitude, position.coords.longitude]
        const nearestArea = findNearestPksArea(coords)
        onChangeProfile((prev) => ({
          ...prev,
          homeCity: nearestArea?.city ?? prev.homeCity,
          area: nearestArea?.value ?? prev.area,
          homeCoords: coords,
          locationSource: 'geolocation',
          exactLocation: { lat: coords[0], lng: coords[1], source: 'geolocation' },
        }))
        onLogSelection(
          'PROFILE_GEOLOCATION',
          nearestArea ? nearestArea.value : 'exact coordinates',
        )
        setLocationStatus('saved')
      },
      (error) => {
        if (error.code === error.PERMISSION_DENIED) {
          setLocationStatus('denied')
          setLocationError('Paikannuslupa evättiin. Voit silti valita alueen käsin.')
        } else if (error.code === error.POSITION_UNAVAILABLE) {
          setLocationStatus('unavailable')
          setLocationError('Paikannus ei ole tällä hetkellä saatavilla.')
        } else {
          setLocationStatus('error')
          setLocationError('Paikannusta ei voitu suorittaa. Yritä uudelleen.')
        }
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
    )
  }

  const handleAreaChange = (nextArea: string) => {
    const meta = resolvePksAreaOption(nextArea)
    onChangeProfile((prev) => ({
      ...prev,
      area: nextArea,
      homeCity: meta?.city ?? prev.homeCity,
      homeCoords: meta?.coords ?? prev.homeCoords,
      locationSource: 'area',
      exactLocation: null,
    }))
    onLogSelection('PROFILE_AREA', nextArea)
  }

  const toggleFavoriteActivity = (tag: string) => {
    onChangeProfile((prev) => {
      const current = prev.defaultPreset.favoriteActivities
      const exists = current.includes(tag)
      let nextFavorites: string[]

      if (exists) {
        nextFavorites = current.filter((item) => item !== tag)
      } else {
        // Pidätetään enintään 5 mieliaktiviteettia
        if (current.length >= 5) {
          onLogSelection('PRESET_MAX_5', 'max 5 favorite activities')
          return prev
        }
        nextFavorites = [...current, tag]
      }

      const mergedInterests = Array.from(new Set([...nextFavorites, ...prev.interests]))

      return {
        ...prev,
        interests: mergedInterests,
        defaultPreset: {
          ...prev.defaultPreset,
          favoriteActivities: nextFavorites,
        },
      }
    })
    onLogSelection('PRESET_ACTIVITY_TOGGLE', tag)
  }

  const applyInferredChildrenAges = () => {
    const ages = inferAgeGroupsFromChildren(profile.children)
    if (ages.length === 0) return
    onChangeProfile((prev) => ({
      ...prev,
      defaultPreset: {
        ...prev.defaultPreset,
        useChildrenAgeInference: true,
      },
      filters: {
        ...prev.filters,
        targetAgeGroups: ages,
      },
    }))
    onLogSelection('INFER_CHILD_AGES', ages.join(','))
  }

  const toggleAgeGroup = (group: string) => {
    onChangeProfile((prev) => {
      const exists = prev.filters.targetAgeGroups.includes(group)
      const nextAges = exists
        ? prev.filters.targetAgeGroups.filter((g) => g !== group)
        : [...prev.filters.targetAgeGroups, group]
      return {
        ...prev,
        filters: {
          ...prev.filters,
          targetAgeGroups: nextAges,
        },
      }
    })
  }

  const completeOnboarding = () => {
    const ages =
      profile.defaultPreset.useChildrenAgeInference && profile.children.length > 0
        ? inferAgeGroupsFromChildren(profile.children)
        : profile.filters.targetAgeGroups

    const activities =
      profile.defaultPreset.favoriteActivities.length > 0
        ? profile.defaultPreset.favoriteActivities
        : DEFAULT_ACTIVITY_TAGS.slice(0, 4)

    onChangeProfile((prev) => ({
      ...prev,
      onboardingCompleted: true,
      interests: Array.from(new Set([...activities, ...prev.interests])),
      defaultPreset: {
        ...prev.defaultPreset,
        enabled: true,
        favoriteActivities: activities,
      },
      filters: {
        ...prev.filters,
        maxDistanceKm: prev.filters.maxDistanceKm || 15,
        targetAgeGroups: ages.length > 0 ? ages : prev.filters.targetAgeGroups,
      },
    }))
    onLogSelection('ONBOARDING_COMPLETE', `${activities.length} activities, ${profile.filters.maxDistanceKm || 15}km`)
    onSaveProfile()
  }

  return (
    <div className="min-w-0 p-4 md:p-6 space-y-4 pb-8">
      {/* Onboarding-kortti perheen oletusrajauksille */}
      <section className="bg-[var(--color-surface)] rounded-3xl p-4 border border-[var(--color-border)] shadow-sm space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <span className={`inline-block px-2.5 py-0.5 rounded-full text-white text-[10px] font-bold ${
              profile.onboardingCompleted ? 'bg-[#2F5D50]' : 'bg-[var(--color-accent)]'
            }`}>
              {profile.onboardingCompleted ? '✓ Perheen oletusrajaukset tallennettu' : '🚀 Perheen oletusrajaukset (Onboarding)'}
            </span>
            <h2 className="break-words text-sm md:text-base font-extrabold text-slate-900 mt-1">
              Rajaa tapahtumatulva perheenne näköiseksi
            </h2>
            <p className="text-xs text-slate-600">
              Oletusetäisyys on <strong>15 km</strong>, ikäryhmät voidaan päätellä lasten iästä ja{' '}
              <strong>3–5 mieliaktiviteettia</strong> ohjaavat sekä tapahtumia että perhemätsejä.
            </p>
          </div>
          {profile.onboardingCompleted && (
            <button
              type="button"
              onClick={() =>
                onChangeProfile((prev) => ({ ...prev, onboardingCompleted: false }))
              }
              className="min-h-11 px-2.5 py-1 rounded-lg bg-white border border-[var(--color-border)] text-[var(--color-ink)] text-[11px] font-bold shrink-0"
            >
              Avaa velho
            </button>
          )}
        </div>

        {!profile.onboardingCompleted && (
          <div className="space-y-3 pt-1 border-t border-[var(--color-border)]">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
              <div className="bg-[var(--color-bg)] rounded-3xl p-2.5 border border-[var(--color-border)]">
                <span className="font-bold text-slate-800 block">1. Kotiseutu & säde (15 km)</span>
                <span className="text-slate-600">
                  {profile.area} • max {profile.filters.maxDistanceKm} km
                </span>
              </div>
              <div className="bg-[var(--color-bg)] rounded-3xl p-2.5 border border-[var(--color-border)]">
                <span className="font-bold text-slate-800 block">2. Lasten ikäryhmäpäättely</span>
                <span className="text-slate-600">
                  {profile.children.length > 0
                    ? `Lapset (${profile.children.map((c) => c.ageLabel).join(', ')}) → ${inferredAges.join(', ')}`
                    : 'Lisää lapset perheenjäsenissä'}
                </span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-800">
                  3. Valitse 3–5 mieliaktiviteettia ({profile.defaultPreset.favoriteActivities.length}/5)
                </span>
                <span className="text-[11px] text-[#2F5D50] font-semibold">
                  10 oletustägiä
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {DEFAULT_ACTIVITY_TAGS.map((tag) => {
                  const selected = profile.defaultPreset.favoriteActivities.includes(tag)
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleFavoriteActivity(tag)}
                      className={`min-h-11 px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors ${
                        selected
                          ? 'bg-[var(--color-accent)] text-white border-[var(--color-accent)]'
                          : 'bg-white text-[var(--color-ink)] border-[var(--color-border)] hover:bg-[var(--color-bg)]'
                      }`}
                    >
                      {selected ? `✓ ${tag}` : `+ ${tag}`}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-[11px] text-slate-600">
                Valinnat tallentuvat perheprofiiliin ja ohjaavat oletusnäkymää.
              </span>
              <button
                type="button"
                onClick={completeOnboarding}
                className="min-h-11 px-4 py-2 rounded-xl bg-[var(--color-accent)] hover:brightness-95 text-white text-xs font-extrabold shadow-xs"
              >
                Tallenna oletukset & jatka ✓
              </button>
            </div>
          </div>
        )}
      </section>

      <div className="grid min-w-0 grid-cols-1 md:grid-cols-2 gap-4 items-start">
        <div className="space-y-4">
          <section className="bg-white rounded-3xl p-4 border border-[var(--color-border)] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                Perheprofiili & kotiseutu
              </h2>
              <span className="px-2 py-0.5 rounded-full bg-[var(--color-accent-soft)] text-[var(--color-ink)] text-[10px] font-bold truncate max-w-[160px]">
                {currentUser.email}
              </span>
            </div>

            <div>
              <label
                htmlFor="profile-family-name"
                className="text-xs text-slate-500 block mb-1"
              >
                Perheen nimi
              </label>
              <input
                id="profile-family-name"
                value={profile.familyName}
                onChange={(e) => onChangeProfile({ ...profile, familyName: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-medium"
              />
            </div>

            <div>
              <label
                htmlFor="profile-home-area"
                className="text-xs text-slate-500 block mb-1"
              >
                Oma kotiseutu (kartan kotimerkki &amp; etäisyyskeskus)
              </label>
              <select
                id="profile-home-area"
                value={profile.area}
                onChange={(e) => handleAreaChange(e.target.value)}
                className="w-full min-w-0 min-h-11 px-3 py-2 rounded-xl border border-[var(--color-border)] text-sm bg-[var(--color-bg)] text-[var(--color-ink)]"
              >
                {!PKS_AREA_OPTIONS.some(({ value }) => value === profile.area) && profile.area && (
                  <option value={profile.area}>{profile.area}</option>
                )}
                {PKS_AREA_OPTIONS.map(({ value }) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={locateExactPosition}
                disabled={locationStatus === 'locating'}
                className="mt-2 inline-flex min-h-11 w-full min-w-0 items-center justify-center gap-2 rounded-xl border border-[var(--color-accent)] bg-[var(--color-surface)] px-4 py-2 text-xs font-bold text-[var(--color-ink)] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {locationStatus === 'locating' ? (
                  <Navigation aria-hidden="true" size={20} strokeWidth={2} />
                ) : (
                  <LocateFixed aria-hidden="true" size={20} strokeWidth={2} />
                )}
                {locationStatus === 'locating'
                  ? 'Haetaan omaa sijaintia…'
                  : 'Paikanna oma tarkka sijainti'}
              </button>
              <div aria-live="polite" className="mt-2 space-y-2">
                <div className="rounded-xl border border-[#2F5D50]/40 bg-[#2F5D50]/10 p-2.5 text-[11px] text-[var(--color-ink)]">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div>
                      <button
                        type="button"
                        onClick={openExactCoordsEditor}
                        aria-expanded={editingExactCoords}
                        aria-controls="profile-exact-coords-editor"
                        className="font-bold text-[#1A3C34] underline decoration-[#2F5D50] underline-offset-2 hover:text-[#9E4B16] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9E4B16]"
                      >
                        Tarkka kotikoordinaatti
                      </button>
                      {savedExactCoords ? (
                        <>
                          {' '}
                          tallennettu:{' '}
                          {resolvedAddress ? (
                            <>
                              <strong className="text-[#1A3C34]">{resolvedAddress}</strong>{' '}
                              <span className="font-mono text-[10px] text-[var(--color-ink-muted)]">
                                ({savedExactCoords[0].toFixed(5)}, {savedExactCoords[1].toFixed(5)})
                              </span>
                            </>
                          ) : (
                            <span className="font-mono font-semibold text-[#1A3C34]">
                              {savedExactCoords[0].toFixed(5)}, {savedExactCoords[1].toFixed(5)}
                              {loadingReverseAddress ? ' (haetaan katuosoitetta…)' : ''}
                            </span>
                          )}
                        </>
                      ) : (
                        <>
                          : ei asetettu (alueen keskipiste{' '}
                          <span className="font-mono">
                            {profile.homeCoords[0].toFixed(5)}, {profile.homeCoords[1].toFixed(5)}
                          </span>
                          )
                        </>
                      )}
                    </div>
                  </div>
                  <p className="mt-1 text-[11px] text-[var(--color-ink-muted)]">
                    {savedExactCoords
                      ? 'Sijaintia ei näytetä muille perheille ilman mätsin jälkeistä erillistä lupaa. Paina tekstiä "Tarkka kotikoordinaatti" tarkentaaksesi osoitetta tai koordinaattia.'
                      : 'Paina tekstiä "Tarkka kotikoordinaatti" hakeaksesi katuosoitteen tai syöttääksesi koordinaatit käsin.'}
                  </p>

                  {editingExactCoords && (
                    <div
                      id="profile-exact-coords-editor"
                      className="mt-2.5 space-y-2.5 rounded-xl border border-[#2F5D50]/40 bg-white p-3"
                    >
                      <div>
                        <label
                          htmlFor="profile-exact-address-search"
                          className="mb-1 block text-[11px] font-semibold text-[var(--color-ink)]"
                        >
                          Hae oma katuosoite (Digitransit-osoitekanta)
                        </label>
                        <div className="relative">
                          <Search
                            aria-hidden="true"
                            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                            strokeWidth={2}
                          />
                          <input
                            id="profile-exact-address-search"
                            type="text"
                            autoComplete="street-address"
                            placeholder="Kirjoita esim. Annankatu 30, Helsinki…"
                            value={addressQuery}
                            onChange={(e) => setAddressQuery(e.target.value)}
                            className="min-h-10 w-full rounded-lg border border-slate-300 py-1.5 pl-8 pr-2.5 text-xs text-[var(--color-ink)]"
                          />
                        </div>
                        {searchingAddress && (
                          <p className="mt-1 text-[10px] text-[var(--color-ink-muted)]">
                            Haetaan osoite-ehdotuksia…
                          </p>
                        )}
                        {addressSearchError && (
                          <p role="alert" className="mt-1 text-[10px] font-semibold text-[var(--color-carmine)]">
                            {addressSearchError}
                          </p>
                        )}
                        {addressConfigured === false && (
                          <p className="mt-1 text-[10px] text-amber-800">
                            Osoitehaku ei ole käytössä (DIGITRANSIT_API_KEY puuttuu) — voit syöttää koordinaatit käsin alle.
                          </p>
                        )}
                        {addressSuggestions.length > 0 && (
                          <ul
                            role="listbox"
                            aria-label="Osoite-ehdotukset"
                            className="mt-1.5 max-h-44 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-sm"
                          >
                            {addressSuggestions.map((item) => (
                              <li key={`${item.label}-${item.lat}-${item.lon}`} role="option" aria-selected={false}>
                                <button
                                  type="button"
                                  onClick={() => selectAddressSuggestion(item)}
                                  className="flex min-h-10 w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-xs text-[var(--color-ink)] transition hover:bg-[#E7F1EF]"
                                >
                                  <span className="inline-flex min-w-0 items-center gap-1.5">
                                    <MapPin
                                      aria-hidden="true"
                                      className="h-3.5 w-3.5 shrink-0 text-[#2F5D50]"
                                      strokeWidth={2}
                                    />
                                    <span className="truncate font-medium">{item.label}</span>
                                  </span>
                                  <span className="shrink-0 font-mono text-[10px] text-[var(--color-ink-muted)]">
                                    {item.lat.toFixed(4)}, {item.lon.toFixed(4)}
                                  </span>
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label
                            htmlFor="profile-exact-lat"
                            className="mb-1 block text-[11px] font-semibold text-[var(--color-ink)]"
                          >
                            Leveysaste (lat)
                          </label>
                          <input
                            id="profile-exact-lat"
                            type="text"
                            inputMode="decimal"
                            value={exactLatInput}
                            onChange={(e) => setExactLatInput(e.target.value)}
                            className="min-h-10 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs text-[var(--color-ink)]"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="profile-exact-lng"
                            className="mb-1 block text-[11px] font-semibold text-[var(--color-ink)]"
                          >
                            Pituusaste (lng)
                          </label>
                          <input
                            id="profile-exact-lng"
                            type="text"
                            inputMode="decimal"
                            value={exactLngInput}
                            onChange={(e) => setExactLngInput(e.target.value)}
                            className="min-h-10 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs text-[var(--color-ink)]"
                          />
                        </div>
                      </div>

                      {exactCoordError && (
                        <p role="alert" className="text-[11px] font-semibold text-[var(--color-carmine)]">
                          {exactCoordError}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={saveExactCoords}
                          className="min-h-10 rounded-lg bg-[#2F5D50] px-3 py-1.5 text-xs font-bold text-white hover:brightness-110"
                        >
                          Tallenna sijainti
                        </button>
                        <button
                          type="button"
                          onClick={() => void fetchAddressFromInputs()}
                          disabled={loadingReverseAddress}
                          className="min-h-10 rounded-lg border border-[#2F5D50]/50 bg-[#E7F1EF] px-3 py-1.5 text-xs font-semibold text-[#1A3C34] hover:brightness-95 disabled:opacity-60"
                        >
                          {loadingReverseAddress ? 'Haetaan osoitetta…' : 'Hae osoite koordinaateista'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingExactCoords(false)
                            setExactCoordError('')
                          }}
                          className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-[var(--color-ink)] hover:bg-slate-50"
                        >
                          Peruuta
                        </button>
                        {savedExactCoords && (
                          <button
                            type="button"
                            onClick={clearExactCoords}
                            className="min-h-10 rounded-lg border border-[var(--color-carmine)]/40 bg-white px-3 py-1.5 text-xs font-semibold text-[var(--color-carmine)] hover:bg-rose-50"
                          >
                            Poista tarkka sijainti
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
                {locationError && (
                  <p role="alert" className="rounded-xl border border-[var(--color-carmine)]/40 bg-white p-2.5 text-[11px] text-[var(--color-ink)]">
                    {locationError}
                  </p>
                )}
              </div>
            </div>

            <div className="p-3 rounded-3xl bg-[var(--color-bg)] border border-[var(--color-border)] flex items-center justify-between gap-3">
              <div className="text-xs space-y-0.5">
                <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-bold text-slate-900">
                  <span className="inline-flex items-center gap-1">
                    <Users aria-hidden="true" className="h-3.5 w-3.5 text-[#2F5D50]" strokeWidth={2} />
                    Vanhemmat ({totalParentsCount})
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Baby aria-hidden="true" className="h-3.5 w-3.5 text-[#9E4B16]" strokeWidth={2} />
                    Lapset ({profile.children.length})
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <HeartHandshake aria-hidden="true" className="h-3.5 w-3.5 text-[#2F5D50]" strokeWidth={2} />
                    Läheiset ({profile.closeRelatives.length})
                  </span>
                </p>
                <p className="text-[11px] text-slate-500">
                  {profile.children.length > 0
                    ? `Lapset: ${profile.children.map((c) => `${c.ageLabel} (${c.group})`).join(', ')}`
                    : 'Ei vielä lisättyjä lapsia'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onLogSelection('OPEN_MEMBERS_VIEW', `${profile.children.length} children`)
                  onOpenMembers()
                }}
                className="min-h-11 px-3 py-2 rounded-xl bg-[var(--color-accent)] text-white text-xs font-bold shrink-0 hover:brightness-95"
              >
                Muokkaa →
              </button>
            </div>
          </section>

          <section className="bg-white rounded-3xl p-4 border border-[var(--color-border)] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                Oletusrajaukset &amp; suodattimet
              </h2>
              <button
                type="button"
                onClick={applyInferredChildrenAges}
                className="inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap px-1 py-1 text-xs font-bold text-[#2F5D50] underline-offset-2 transition-colors hover:text-[#9E4B16] hover:underline"
              >
                <RefreshCw aria-hidden="true" className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                Päättele lasten iästä
              </button>
            </div>

            <label className="flex items-center justify-between py-1 text-xs text-[var(--color-ink)] cursor-pointer">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <SlidersHorizontal
                  aria-hidden="true"
                  className="h-3.5 w-3.5 shrink-0 text-[#2F5D50]"
                  strokeWidth={2}
                />
                Oletusrajaus tapahtumille
              </span>
              <input
                type="checkbox"
                checked={profile.defaultPreset.enabled}
                onChange={(e) =>
                  onChangeProfile((prev) => ({
                    ...prev,
                    defaultPreset: { ...prev.defaultPreset, enabled: e.target.checked },
                  }))
                }
                className="accent-[var(--color-accent)] w-4 h-4"
              />
            </label>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="profile-max-distance-km" className="text-slate-600">
                  Max etäisyys kotoa (oletus 15 km)
                </label>
                <span className="font-bold text-[#2F5D50]">{profile.filters.maxDistanceKm} km</span>
              </div>
              <input
                id="profile-max-distance-km"
                type="range"
                min={2}
                max={30}
                value={profile.filters.maxDistanceKm}
                onChange={(e) =>
                  onChangeProfile((prev) => ({
                    ...prev,
                    filters: { ...prev.filters, maxDistanceKm: Number(e.target.value) },
                  }))
                }
                className="w-full accent-[var(--color-accent)]"
              />
            </div>

            <div ref={cityDropdownRef} className="relative">
              <span
                id="profile-target-city-label"
                className="text-xs text-slate-500 block mb-1"
              >
                Aluerajaus tapahtumat ja perheet
              </span>
              <button
                type="button"
                id="profile-target-city"
                aria-labelledby="profile-target-city-label profile-target-city"
                aria-haspopup="listbox"
                aria-expanded={cityDropdownOpen}
                aria-controls="profile-target-city-menu"
                onClick={() => setCityDropdownOpen((open) => !open)}
                className="flex min-h-11 w-full min-w-0 items-center justify-between gap-2 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2 text-left text-sm text-[var(--color-ink)] transition-colors hover:border-[#2F5D50]"
              >
                <span className="truncate font-medium">
                  {formatTargetCitiesLabel(profile.filters.targetCity)}
                </span>
                <ChevronDown
                  aria-hidden="true"
                  className={`h-4 w-4 shrink-0 text-[var(--color-ink-muted)] transition-transform ${
                    cityDropdownOpen ? 'rotate-180' : ''
                  }`}
                  strokeWidth={2}
                />
              </button>
              {cityDropdownOpen && (
                <div
                  id="profile-target-city-menu"
                  role="group"
                  aria-labelledby="profile-target-city-label"
                  className="mt-1.5 space-y-0.5 rounded-xl border border-[var(--color-border)] bg-white p-2 shadow-md"
                >
                  <label className="flex min-h-9 items-center justify-between rounded-lg px-2 py-1 text-xs font-semibold text-[var(--color-ink)] hover:bg-[var(--color-bg)] cursor-pointer">
                    <span>Pääkaupunkiseutu</span>
                    <input
                      type="checkbox"
                      checked={selectedTargetCities.length === 0}
                      onChange={() =>
                        onChangeProfile((prev) => ({
                          ...prev,
                          filters: { ...prev.filters, targetCity: PKS_ALL_CITIES },
                        }))
                      }
                      className="accent-[var(--color-accent)] h-4 w-4"
                    />
                  </label>
                  <div className="my-1 border-t border-[var(--color-border)]/30" />
                  {PKS_CITIES.map((city) => {
                    const checked = selectedTargetCities.includes(city)
                    return (
                      <label
                        key={city}
                        className="flex min-h-9 items-center justify-between rounded-lg px-2 py-1 text-xs text-[var(--color-ink)] hover:bg-[var(--color-bg)] cursor-pointer"
                      >
                        <span>{city}</span>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleTargetCity(city)}
                          className="accent-[var(--color-accent)] h-4 w-4"
                        />
                      </label>
                    )
                  })}
                </div>
              )}
            </div>

            <div>
              <span className="text-xs text-slate-500 block mb-1.5">
                Kohdeikäryhmät ({inferredAges.length > 0 ? `lapsista: ${inferredAges.join(', ')}` : 'valitse'})
              </span>
              <div className="flex flex-wrap gap-1.5">
                {AGE_GROUP_OPTIONS.map((g) => {
                  const active = profile.filters.targetAgeGroups.includes(g)
                  return (
                    <button
                      key={g}
                      type="button"
                      onClick={() => toggleAgeGroup(g)}
                      className={`min-h-11 px-3 py-1.5 rounded-full text-xs font-bold border ${
                        active
                          ? 'bg-[var(--color-accent-soft)] text-[var(--color-ink)] border-[#2F5D50]'
                          : 'bg-[var(--color-bg)] text-[var(--color-ink-muted)] border-[var(--color-border)]'
                      }`}
                    >
                      {g === '13+v' ? '13–18v' : g}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="divide-y divide-[var(--color-border)]/25 pt-0.5 text-xs">
              <label className="flex items-center justify-between py-1.5 cursor-pointer">
                <span>Vain maksuttomat</span>
                <input
                  type="checkbox"
                  checked={profile.defaultPreset.onlyFreeEvents}
                  onChange={(e) =>
                    onChangeProfile((prev) => ({
                      ...prev,
                      defaultPreset: { ...prev.defaultPreset, onlyFreeEvents: e.target.checked },
                    }))
                  }
                  className="accent-[var(--color-accent)] w-4 h-4"
                />
              </label>
              <label className="flex items-center justify-between py-1.5 cursor-pointer">
                <span>Illat &amp; viikonloput</span>
                <input
                  type="checkbox"
                  checked={profile.defaultPreset.weekendOrEveningFocus}
                  onChange={(e) =>
                    onChangeProfile((prev) => ({
                      ...prev,
                      defaultPreset: {
                        ...prev.defaultPreset,
                        weekendOrEveningFocus: e.target.checked,
                      },
                    }))
                  }
                  className="accent-[var(--color-accent)] w-4 h-4"
                />
              </label>
            </div>
          </section>
        </div>

        <div className="space-y-4">
          <section className="bg-white rounded-3xl p-4 border border-[var(--color-border)] space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                Mieliaktiviteetit (14 teemaa)
              </h2>
              <span className="text-[11px] font-bold text-[#2F5D50]">
                {profile.defaultPreset.favoriteActivities.length}/5 valittu
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              Valitse enintään 5 mieliaktiviteettia, joilla tapahtumia ja perhemätsejä painotetaan oletuksena.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {DEFAULT_ACTIVITY_TAGS.map((tag) => {
                const selected = profile.defaultPreset.favoriteActivities.includes(tag)
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleFavoriteActivity(tag)}
                    className={`min-h-11 px-3 py-1.5 rounded-full text-xs font-semibold ${
                      selected
                        ? 'bg-[var(--color-accent-soft)] text-[var(--color-ink)] border border-[#2F5D50]'
                        : 'bg-[var(--color-bg)] text-[var(--color-ink-muted)] border border-[var(--color-border)] hover:brightness-95'
                    }`}
                  >
                    {selected ? `✓ ${tag}` : `+ ${tag}`}
                  </button>
                )
              })}
            </div>
          </section>

          <section className="bg-white rounded-3xl p-4 border border-[var(--color-border)] space-y-2.5 text-xs">
            <h2 className="font-bold text-slate-800 uppercase tracking-wide">
              Tietosuoja & näkyvyys
            </h2>
            <label className="flex items-center justify-between py-1">
              <span>Näy muiden perheiden haussa</span>
              <input
                type="checkbox"
                checked={profile.privacy.discoverable}
                onChange={(e) =>
                  onChangeProfile({
                    ...profile,
                    privacy: { ...profile.privacy, discoverable: e.target.checked },
                  })
                }
                className="accent-[var(--color-accent)] w-4 h-4"
              />
            </label>
            <label className="flex items-center justify-between py-1">
              <span>Jaa omat tapahtumamerkinnät osumille</span>
              <input
                type="checkbox"
                checked={profile.privacy.shareEventsWithMatches}
                onChange={(e) =>
                  onChangeProfile({
                    ...profile,
                    privacy: { ...profile.privacy, shareEventsWithMatches: e.target.checked },
                  })
                }
                className="accent-[var(--color-accent)] w-4 h-4"
              />
            </label>
            <label className="flex min-h-11 items-center justify-between gap-3 py-2">
              <span className="min-w-0">
                Näytä läheiset perhemätsit-näkymässä
                <span className="block text-[11px] font-normal text-[var(--color-ink-muted)]">
                  Sallii mätsättyjen perheiden nähdä profiiliisi lisättyjen läheisten roolit
                  (esim. isovanhempi, kummi) osumakortissa ja kartalla.
                </span>
              </span>
              <input
                type="checkbox"
                checked={profile.privacy.showCloseRelativesInMatches}
                onChange={(e) =>
                  onChangeProfile({
                    ...profile,
                    privacy: {
                      ...profile.privacy,
                      showCloseRelativesInMatches: e.target.checked,
                    },
                  })
                }
                className="accent-[var(--color-accent)] h-4 w-4 shrink-0"
              />
            </label>
            <label className="flex min-h-11 items-center justify-between gap-3 py-2">
              <span className="min-w-0">
                Jaa tarkka kotisijainti vasta mätsin jälkeen
                <span className="block text-[11px] font-normal text-[var(--color-ink-muted)]">
                  Tarkka kotisijainti jaetaan erikseen per perhemätsi Yhteisön osumachatissa
                  (nyt jaettu {(profile.privacy.sharedExactLocationFamilyIds ?? []).length}{' '}
                  perheelle). Ennen lupaa muille näkyy vain karkea alue.
                </span>
              </span>
              <input
                type="checkbox"
                checked={profile.privacy.shareExactLocationAfterMatch}
                onChange={(e) =>
                  onChangeProfile({
                    ...profile,
                    privacy: {
                      ...profile.privacy,
                      shareExactLocationAfterMatch: e.target.checked,
                    },
                  })
                }
                className="accent-[var(--color-accent)] h-4 w-4 shrink-0"
              />
            </label>
            <div className="flex flex-wrap items-center gap-2 border-t border-[var(--color-border)]/40 pt-3">
              <a
                href="/api/akocoreproto-antigravity/gdpr/export"
                download
                onClick={() => onLogSelection('GDPR_EXPORT', 'download json')}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[#2F5D50]/50 bg-[#E7F1EF] px-3 py-1.5 text-xs font-semibold text-[#1A3C34] transition-colors hover:brightness-95"
              >
                <Download aria-hidden="true" size={14} strokeWidth={2} />
                Lataa omat tietoni (GDPR)
              </a>
              <button
                type="button"
                aria-expanded={gdprDeleteOpen}
                aria-controls="profile-gdpr-delete-panel"
                onClick={() => {
                  setGdprDeleteOpen((open) => !open)
                  setGdprConfirmText('')
                  setGdprDeleteError('')
                }}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--color-carmine)]/50 bg-white px-3 py-1.5 text-xs font-semibold text-[var(--color-carmine)] transition-colors hover:bg-rose-50"
              >
                <Trash2 aria-hidden="true" size={14} strokeWidth={2} />
                Poista profiilini
              </button>
              <button
                type="button"
                onClick={() =>
                  window.dispatchEvent(new CustomEvent('perhepiiri:open-cookie-settings'))
                }
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--color-ink)] transition-colors hover:bg-[var(--color-surface)]"
              >
                <Cookie aria-hidden="true" size={14} strokeWidth={2} />
                Evästeasetukset
              </button>
              <Link
                href="/tietosuoja"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--color-ink)] transition-colors hover:bg-[var(--color-surface)]"
              >
                <Shield aria-hidden="true" size={14} strokeWidth={2} />
                Tietosuojaseloste
              </Link>
              <Link
                href="/saavutettavuus"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--color-ink)] transition-colors hover:bg-[var(--color-surface)]"
              >
                <Accessibility aria-hidden="true" size={14} strokeWidth={2} />
                Saavutettavuusseloste
              </Link>
              <button
                type="button"
                disabled={aiConsentStatus !== 'declined'}
                onClick={handleResetAiConsentBlock}
                className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  aiConsentStatus === 'declined'
                    ? 'border-[#2F5D50] bg-[#E7F1EF] text-[#1A3C34] hover:brightness-95'
                    : 'border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-ink-muted)] opacity-60 cursor-not-allowed'
                }`}
              >
                <Sparkles aria-hidden="true" size={14} strokeWidth={2} />
                Nollaa AI-apurin käyttökielto
              </button>
            </div>
            {aiConsentResetNotice && (
              <p
                role="status"
                className="mt-2 rounded-xl border border-[#2F5D50]/40 bg-[#E7F1EF] px-3 py-2 text-[11px] font-semibold text-[#1A3C34]"
              >
                AI-apurin käyttökielto on nollattu. Ota AI-apuri käyttöön hyväksymällä tietojen
                välitys <strong>Yhteisö → Tralalero Taapero</strong> -sivulla.
              </p>
            )}
            {aiConsentStatus === 'declined' && !aiConsentResetNotice && (
              <p className="mt-2 text-[11px] text-[var(--color-ink-muted)]">
                AI-apuri on tällä hetkellä estetty. Nollaamalla käyttökiellon voit ottaa sen
                halutessasi uudelleen käyttöön Yhteisö-sivulta.
              </p>
            )}
            {gdprDeleteOpen && (
              <div
                id="profile-gdpr-delete-panel"
                className="mt-2 space-y-2.5 rounded-2xl border border-[var(--color-carmine)]/40 bg-rose-50/70 p-3 text-xs text-[var(--color-ink)]"
              >
                <p className="font-bold text-[var(--color-carmine)]">
                  Pysyvä profiilin ja henkilötietojen poisto (GDPR 17 art.)
                </p>
                <ul className="list-disc space-y-1 pl-4 text-[11px] text-[var(--color-ink-muted)]">
                  <li>
                    <strong>Poistetaan pysyvästi:</strong> perheprofiilisi, kaikki mätsit ja
                    tykkäykset molempiin suuntiin, kahdenväliset perhemätsien keskustelut,
                    tapahtumailmoittautumiset ja käyttölokit.
                  </li>
                  <li>
                    <strong>Säilytetään anonymisoituna:</strong> tapahtuma- ja yhteisöhuoneiden
                    kommentit jäävät keskusteluihin, mutta sähköpostisi poistetaan ja nimellä
                    kirjoitettujen viestien lähettäjäksi vaihtuu{' '}
                    <strong>Poistunut käyttäjä</strong>.
                  </li>
                </ul>
                <div>
                  <label
                    htmlFor="profile-gdpr-confirm"
                    className="mb-1 block text-[11px] font-semibold text-[var(--color-ink)]"
                  >
                    Kirjoita <code>POISTA</code> vahvistaaksesi
                  </label>
                  <input
                    id="profile-gdpr-confirm"
                    type="text"
                    value={gdprConfirmText}
                    onChange={(e) => setGdprConfirmText(e.target.value)}
                    placeholder="POISTA"
                    className="min-h-10 w-full rounded-lg border border-rose-300 bg-white px-2.5 py-1.5 font-mono text-xs text-[var(--color-ink)]"
                  />
                </div>
                {gdprDeleteError && (
                  <p role="alert" className="text-[11px] font-semibold text-[var(--color-carmine)]">
                    {gdprDeleteError}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={gdprDeleting || gdprConfirmText.trim().toUpperCase() !== 'POISTA'}
                    onClick={() => void handleGdprDeleteAccount()}
                    className="min-h-10 rounded-lg bg-[var(--color-carmine)] px-3.5 py-1.5 text-xs font-bold text-white transition hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {gdprDeleting ? 'Poistetaan tietoja…' : 'Vahvista pysyvä poisto'}
                  </button>
                  <button
                    type="button"
                    disabled={gdprDeleting}
                    onClick={() => {
                      setGdprDeleteOpen(false)
                      setGdprConfirmText('')
                      setGdprDeleteError('')
                    }}
                    className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-[var(--color-ink)] hover:bg-slate-50"
                  >
                    Peruuta
                  </button>
                </div>
              </div>
            )}
          </section>

          <section className="bg-[var(--color-bg)] rounded-3xl p-4 border border-[var(--color-border)] space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold text-slate-700 uppercase tracking-wide">
                Tallennus & sessio
              </h2>
              <span className="text-[10px] font-semibold text-white bg-[#2F5D50] px-2 py-0.5 rounded-full">
                Oma profiili tallessa
              </span>
            </div>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              Perheprofiili ja oletusfiltterit tallentuvat automaattisesti{' '}
              <code className="text-[10px]">family-{currentUser.id}</code>-tietueeseen.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onSaveProfile}
                className="min-h-11 w-full py-2.5 rounded-xl bg-[var(--color-accent)] hover:brightness-95 text-white text-xs font-bold transition-colors"
              >
                {profileSavedToast ? '✓ Tallennettu kantaan!' : 'Tallenna profiili nyt'}
              </button>
              <button
                type="button"
                onClick={onResetTransientData}
                className="min-h-11 w-full py-2.5 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] hover:bg-[var(--color-bg)] text-[var(--color-ink)] text-xs font-bold transition-colors"
              >
                {transientResetToast ? '✓ Selaussessio nollattu!' : 'Nollaa selaussessio'}
              </button>
            </div>
            <div className={`grid grid-cols-1 gap-2 ${debugEnabled ? 'md:grid-cols-2' : ''}`}>
              {debugEnabled && (
                <button
                  type="button"
                  onClick={() => {
                    onLogSelection('OPEN_STORE_INSPECTOR', `entries=${dbFeedCount}`)
                    onOpenStoreInspector()
                  }}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-violet-500/60 bg-violet-950 px-3 py-2 text-xs font-mono font-bold text-violet-100 transition-colors hover:bg-violet-900"
                >
                  <Database aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
                  Avaa kanta- ja feedinäkymä ({dbFeedCount}) →
                </button>
              )}
              <button
                type="button"
                disabled={authRedirecting}
                onClick={onSignOut}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-xs font-bold text-[var(--color-ink)] transition-colors hover:bg-[var(--color-bg)] disabled:opacity-50"
              >
                <LogOut aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
                Kirjaudu ulos Google-tililtä
              </button>
            </div>
            <p className="text-[11px] text-slate-500">
              Suodatetut perheet: {filteredDeckCount} • Kotiseutu: {profile.area}
            </p>
          </section>
        </div>
      </div>
    </div>
  )
}