import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { Button } from './Button'
import { uploadImage } from '../lib/api'
import { useAuth } from '../lib/auth'
import { plural } from '../lib/format'
import { ACCEPTED_IMAGE_TYPES, MAX_UPLOAD_BYTES, resizeImage } from '../lib/image'
import './ImageUploadField.css'

interface ImageUploadFieldProps {
  value: string[]
  onChange: (urls: string[]) => void
  max: number
  label?: string
  firstImageIsPreview?: boolean
  onBusyChange?: (busy: boolean) => void
}

export function ImageUploadField({ value, onChange, max, label = 'Скриншоты', firstImageIsPreview = false, onBusyChange }: ImageUploadFieldProps) {
  const { token } = useAuth()
  const fileInput = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const remaining = max - value.length - uploading

  useEffect(() => {
    onBusyChange?.(uploading > 0)
  }, [uploading, onBusyChange])

  function setBusy(delta: number) {
    setUploading((n) => n + delta)
  }

  async function handleFiles(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? [])
    e.target.value = ''
    setError(null)
    if (files.length > remaining) {
      setError(`Можно добавить ещё ${remaining} ${plural(remaining, ['изображение', 'изображения', 'изображений'])} (максимум ${max}).`)
      return
    }
    const bad = files.find((f) => !ACCEPTED_IMAGE_TYPES.includes(f.type))
    if (bad) {
      setError(`«${bad.name}» — не изображение JPEG, PNG или WebP.`)
      return
    }

    const uploaded: string[] = []
    setBusy(files.length)
    for (const file of files) {
      try {
        const blob = await resizeImage(file)
        if (blob.size > MAX_UPLOAD_BYTES) throw new Error(`«${file.name}» больше 5 МБ даже после уменьшения.`)
        const { url } = await uploadImage(blob, token)
        uploaded.push(url)
      } catch (err) {
        setError((err as Error).message)
      } finally {
        setBusy(-1)
      }
    }
    if (uploaded.length) onChange([...value, ...uploaded])
  }

  return (
    <div className="image-upload">
      <span className="image-upload__label">
        {label} ({value.length}/{max})
      </span>
      {firstImageIsPreview && (
        <p className="image-upload__hint">Первое загруженное изображение станет обложкой проекта на главной. Если удалить его, обложкой станет следующее.</p>
      )}
      {(value.length > 0 || uploading > 0) && (
        <ul className="image-upload__grid">
          {value.map((url, i) => (
            <li key={url} className="image-upload__item">
              <img src={url} alt={`${label} ${i + 1}`} />
              {firstImageIsPreview && i === 0 && <span className="image-upload__preview">Обложка</span>}
              <button type="button" disabled={uploading > 0} className="image-upload__remove" aria-label={`Удалить: ${label.toLowerCase()} ${i + 1}`} onClick={() => onChange(value.filter((u) => u !== url))}>
                ×
              </button>
            </li>
          ))}
          {Array.from({ length: uploading }, (_, i) => (
            <li key={`pending-${i}`} className="image-upload__item image-upload__item--pending">
              Загрузка…
            </li>
          ))}
        </ul>
      )}
      <input ref={fileInput} type="file" accept={ACCEPTED_IMAGE_TYPES.join(',')} multiple hidden onChange={handleFiles} />
      <div className="image-upload__actions">
        <Button type="button" variant="tinted" size="small" disabled={remaining <= 0 || uploading > 0} onClick={() => fileInput.current?.click()}>
          Загрузить изображения
        </Button>
      </div>
      <p className="image-upload__hint">JPEG, PNG или WebP, до 5 МБ. Изображения уменьшаются до 1600 px.</p>
      {error && <p className="image-upload__error">{error}</p>}
    </div>
  )
}
