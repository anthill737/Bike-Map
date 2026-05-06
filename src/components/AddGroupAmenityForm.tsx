import { useState } from 'react'
import type { AmenityType } from '../lib/overpass'

interface AddGroupAmenityFormProps {
  lat: number
  lng: number
  isSubmitting: boolean
  submitError: string | null
  onUseGPS: () => void
  onClose: () => void
  onSubmit: (type: AmenityType, name: string, photo: File | null) => void
}

export default function AddGroupAmenityForm({
  lat,
  lng,
  isSubmitting,
  submitError,
  onUseGPS,
  onClose,
  onSubmit,
}: AddGroupAmenityFormProps) {
  const [type, setType] = useState<AmenityType | ''>('')
  const [name, setName] = useState('')
  const [photo, setPhoto] = useState<File | null>(null)
  const [validationError, setValidationError] = useState<string | null>(null)

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!type) {
      setValidationError('Please select an amenity type.')
      return
    }
    setValidationError(null)
    onSubmit(type, name, photo)
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    setPhoto(e.target.files?.[0] ?? null)
  }

  const displayError = validationError ?? submitError

  return (
    <div className="add-amenity-panel" data-testid="add-amenity-panel">
      <div className="add-amenity-header">
        <h3 className="add-amenity-title">Add Amenity</h3>
        <button
          className="add-amenity-close"
          onClick={onClose}
          disabled={isSubmitting}
          aria-label="Close"
          data-testid="add-amenity-close"
        >
          ×
        </button>
      </div>

      <form className="add-amenity-form" onSubmit={handleSubmit}>
        <fieldset className="add-amenity-fieldset">
          <legend className="add-amenity-legend">
            Type <span className="required-star" aria-hidden="true">*</span>
          </legend>
          <label className="add-amenity-radio-label">
            <input
              type="radio"
              name="amenity-type"
              value="bathroom"
              checked={type === 'bathroom'}
              onChange={() => setType('bathroom')}
              data-testid="type-bathroom"
            />
            Bathroom
          </label>
          <label className="add-amenity-radio-label">
            <input
              type="radio"
              name="amenity-type"
              value="water"
              checked={type === 'water'}
              onChange={() => setType('water')}
              data-testid="type-water"
            />
            Water Station
          </label>
          <label className="add-amenity-radio-label">
            <input
              type="radio"
              name="amenity-type"
              value="both"
              checked={type === 'both'}
              onChange={() => setType('both')}
              data-testid="type-both"
            />
            Combined (both)
          </label>
        </fieldset>

        <div className="add-amenity-coords-section">
          <span className="add-amenity-coords-label">Pin location</span>
          <span className="add-amenity-coords-value" data-testid="add-amenity-coords">
            {lat.toFixed(5)}, {lng.toFixed(5)}
          </span>
          <button
            type="button"
            className="add-amenity-gps-btn"
            onClick={onUseGPS}
            disabled={isSubmitting}
            data-testid="add-amenity-gps"
          >
            📍 Use GPS
          </button>
          <p className="add-amenity-coords-hint">Drag the pin on the map to adjust location.</p>
        </div>

        <div className="add-amenity-field">
          <label className="add-amenity-label" htmlFor="amenity-name">
            Name <span className="optional-label">(optional, ≤100 chars)</span>
          </label>
          <input
            id="amenity-name"
            className="add-amenity-input"
            type="text"
            value={name}
            onChange={e => setName(e.target.value)}
            maxLength={100}
            placeholder="e.g. Millennium Park Restroom"
            disabled={isSubmitting}
            data-testid="amenity-name-input"
          />
        </div>

        <div className="add-amenity-field">
          <label className="add-amenity-label" htmlFor="amenity-photo">
            Photo <span className="optional-label">(optional, resized if &gt;2 MB)</span>
          </label>
          <input
            id="amenity-photo"
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            disabled={isSubmitting}
            data-testid="amenity-photo-input"
            className="add-amenity-file-input"
          />
          {photo && (
            <p className="add-amenity-photo-name">
              {photo.name} ({(photo.size / 1024 / 1024).toFixed(1)} MB)
            </p>
          )}
        </div>

        {displayError && (
          <p className="add-amenity-error" role="alert" data-testid="add-amenity-error">
            {displayError}
          </p>
        )}

        <div className="add-amenity-actions">
          <button
            type="button"
            className="add-amenity-cancel"
            onClick={onClose}
            disabled={isSubmitting}
            data-testid="add-amenity-cancel"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="add-amenity-submit"
            disabled={isSubmitting}
            data-testid="add-amenity-submit"
          >
            {isSubmitting ? 'Saving…' : 'Add Amenity'}
          </button>
        </div>
      </form>
    </div>
  )
}
