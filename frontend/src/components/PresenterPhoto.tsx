import { colorFor, initials } from '../lib/color'
import type { DemoDayPresenter } from '../lib/types'
import './PresenterPhoto.css'

interface PresenterPhotoProps {
  presenter: DemoDayPresenter
  // Number = fixed pixel circle (lists). 'fill' = fills its container (board cards).
  size?: number | 'fill'
}

// Board photo, falling back to the first student's initials on their profile colour.
export function PresenterPhoto({ presenter, size = 48 }: PresenterPhotoProps) {
  const name = presenter.students[0]?.name ?? presenter.project.title
  const colorKey = presenter.students[0]?.id ?? presenter.id
  const fill = size === 'fill'
  const className = `presenter-photo ${fill ? 'presenter-photo--fill' : 'presenter-photo--circle'}`
  const style = fill ? undefined : { width: size, height: size, fontSize: size * 0.36 }

  if (presenter.photoUrl) {
    return <img className={className} src={presenter.photoUrl} alt="" style={style} loading="lazy" />
  }
  return (
    <span className={`${className} presenter-photo--initials`} style={{ ...style, background: colorFor(colorKey) }} aria-hidden="true">
      {initials(name)}
    </span>
  )
}
