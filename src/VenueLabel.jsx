import { Fragment } from 'react'
import { conferenceLabel } from './venues'

export function VenueLabel({ venue, caption = conferenceLabel(venue), fallback }) {
  if (!caption) return fallback ? <span>{fallback}</span> : null
  return (
    <span className="venue-caption" title={venue}>
      {caption.split(' · ').map((part, i) => (
        <Fragment key={part}>
          {i > 0 && ' · '}
          <span>{part}</span>
        </Fragment>
      ))}
    </span>
  )
}
