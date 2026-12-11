import { useState, useEffect } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { CheckCircle, XCircle, MapPin, Loader2 } from 'lucide-react'
import { useAuth } from '../../../contexts/AuthContext'
import { merchantApi } from '../services/merchantApi'
import { MERCHANT_CATEGORIES, type MerchantCategory, isBrandBlocked } from '../types'

export default function MerchantOnboardingPage() {
  const { account, refetchProfile } = useAuth()
  const navigate = useNavigate()

  const [businessName, setBusinessName] = useState('')
  const [category, setCategory] = useState<MerchantCategory>('other')
  const [categoryOther, setCategoryOther] = useState('')
  const [logoUrl, setLogoUrl] = useState('')
  const [mapPin, setMapPin] = useState<{ lat: number; lng: number; address: string } | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)
  const [logoPreview, setLogoPreview] = useState<string | null>(null)

  const isOtherCategory = category === 'other'
  const isFormValid = businessName.trim().length >= 2 && (!isOtherCategory || categoryOther.trim().length >= 2)

  // Validate logo URL
  useEffect(() => {
    if (logoUrl) {
      const img = new Image()
      img.onload = () => setLogoPreview(logoUrl)
      img.onerror = () => setLogoPreview(null)
      img.src = logoUrl
    } else {
      setLogoPreview(null)
    }
  }, [logoUrl])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    if (!account?.token) {
      setError('Not authenticated')
      return
    }

    // Brand check
    if (isBrandBlocked(businessName)) {
      setError('This business name is not allowed.')
      return
    }

    setIsSubmitting(true)
    try {
      await merchantApi.createProfile(account.token, {
        businessName: businessName.trim(),
        category,
        categoryOther: isOtherCategory ? categoryOther.trim() : undefined,
        logoUrl: logoUrl.trim() || undefined,
        mapPin: mapPin || undefined,
      })
      setSuccess(true)
      // Refresh profile to get merchant flag
      await refetchProfile()
      setTimeout(() => navigate('/merchant/dashboard'), 1500)
    } catch (e: any) {
      setError(e?.message || 'Failed to create merchant profile')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen bg-white">
      <div className="max-w-2xl mx-auto px-6 py-12">
        <div className="text-center mb-10">
          <h1 className="text-3xl font-bold text-black mb-2">Become a Merchant</h1>
          <p className="text-gray-500">Set up your business profile to start accepting payments</p>
        </div>

        {success && (
          <div className="mb-6 p-4 rounded-lg bg-green-50 border border-green-100 flex items-center gap-3 text-green-700 animate-slide-in">
            <CheckCircle size={20} strokeWidth={2} />
            <span className="font-medium">Merchant profile created! Redirecting to dashboard…</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="bg-white border border-gray-200 rounded-2xl p-8 space-y-6">
          {/* Business Name */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Business Name *</label>
            <input
              type="text"
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              placeholder="Your business name"
              className="w-full px-4 py-3 rounded-lg border border-gray-200 focus:ring-2 focus:ring-black/10 focus:border-black outline-none"
              maxLength={100}
              required
            />
            <p className="text-xs text-gray-400 mt-1">Cannot use well-known brand names</p>
          </div>

          {/* Category */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Category *</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as MerchantCategory)}
              className="w-full px-4 py-3 rounded-lg border border-gray-200 focus:ring-2 focus:ring-black/10 focus:border-black outline-none bg-white"
            >
              {MERCHANT_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </select>
          </div>

          {/* Other category free text */}
          {isOtherCategory && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Specify Category *</label>
              <input
                type="text"
                value={categoryOther}
                onChange={(e) => setCategoryOther(e.target.value)}
                placeholder="e.g., Pet supplies, Event planning..."
                className="w-full px-4 py-3 rounded-lg border border-gray-200 focus:ring-2 focus:ring-black/10 focus:border-black outline-none"
                maxLength={50}
                required
              />
            </div>
          )}

          {/* Logo URL */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Logo URL (optional)</label>
            <div className="flex gap-3">
              <input
                type="url"
                value={logoUrl}
                onChange={(e) => setLogoUrl(e.target.value)}
                placeholder="https://example.com/logo.png"
                className="flex-1 px-4 py-3 rounded-lg border border-gray-200 focus:ring-2 focus:ring-black/10 focus:border-black outline-none"
              />
              {logoPreview && (
                <button
                  type="button"
                  onClick={() => { setLogoUrl(''); setLogoPreview(null) }}
                  className="w-12 h-12 rounded-lg border border-red-200 bg-red-50 flex items-center justify-center text-red-600 hover:bg-red-100"
                  aria-label="Remove logo"
                >
                  <XCircle size={20} strokeWidth={2} />
                </button>
              )}
            </div>
            {logoPreview && (
              <div className="mt-3">
                <p className="text-xs text-gray-500 mb-1">Preview:</p>
                <img
                  src={logoPreview}
                  alt="Logo preview"
                  className="w-24 h-24 rounded-lg object-cover border border-gray-200"
                  onError={(e) => { e.currentTarget.style.display = 'none'; setLogoPreview(null) }}
                />
              </div>
            )}
          </div>

          {/* Map Pin */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Location (optional)</label>
            <button
              type="button"
              onClick={() => {
                if (navigator.geolocation) {
                  navigator.geolocation.getCurrentPosition(
                    (pos) => {
                      const lat = pos.coords.latitude
                      const lng = pos.coords.longitude
                      // Reverse geocode would go here; for now just store coords
                      setMapPin({ lat, lng, address: `${lat.toFixed(4)}, ${lng.toFixed(4)}` })
                    },
                    () => alert('Could not get location')
                  )
                } else {
                  alert('Geolocation not supported')
                }
              }}
              className="w-full px-4 py-3 rounded-lg border border-gray-200 bg-gray-50 flex items-center gap-3 text-left hover:bg-gray-100"
            >
              <MapPin size={20} className="text-gray-500" />
              <span className={mapPin ? 'text-black' : 'text-gray-400'}>
                {mapPin ? `Pinned: ${mapPin.address}` : 'Use current location'}
              </span>
            </button>
            {mapPin && (
              <button
                type="button"
                onClick={() => setMapPin(null)}
                className="mt-2 text-sm text-red-600 hover:underline"
              >
                Remove pin
              </button>
            )}
          </div>

          {/* Error */}
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-100 flex items-center gap-2 text-red-700">
              <XCircle size={18} strokeWidth={2} />
              <span className="text-sm">{error}</span>
            </div>
          )}

          {/* Submit */}
          <button
            type="submit"
            disabled={!isFormValid || isSubmitting}
            className="w-full py-3 rounded-lg font-medium text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed
              bg-black hover:bg-gray-800"
          >
            {isSubmitting ? (
              <span className="flex items-center justify-center gap-2">
                <Loader2 size={18} strokeWidth={2} className="animate-spin" />
                Creating profile…
              </span>
            ) : (
              'Create Merchant Profile'
            )}
          </button>

          <p className="text-center text-xs text-gray-400">
            <Link to="/settings" className="underline hover:text-black">
              Back to settings
            </Link>
          </p>
        </form>
      </div>
    </div>
  )
}