import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { Button } from './Button'
import { uploadDeck } from '../lib/api'
import { useAuth } from '../lib/auth'
import { MAX_DECK_BYTES, deckCoverUrl } from '../lib/deck'
import './ImageUploadField.css'
import './DeckUploadField.css'

interface DeckUploadFieldProps {
  value: string | null
  onChange: (url: string | null) => void
  onBusyChange?: (busy: boolean) => void
}

export function DeckUploadField({ value, onChange, onBusyChange }: DeckUploadFieldProps) {
  const { token } = useAuth()
  const fileInput = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const cover = value ? deckCoverUrl(value, 240) : null

  useEffect(() => {
    onBusyChange?.(uploading)
  }, [uploading, onBusyChange])

  async function handleFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError(null)
    if (file.type && file.type !== 'application/pdf') {
      setError(`«${file.name}» — не PDF. Сначала экспортируйте слайды в PDF.`)
      return
    }
    if (file.size > MAX_DECK_BYTES) {
      setError(`«${file.name}» больше 10 МБ. Попробуйте экспортировать со сжатием изображений.`)
      return
    }
    setUploading(true)
    try {
      const { url } = await uploadDeck(file, token)
      onChange(url)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className="image-upload">
      <span className="image-upload__label">Питч-презентация (необязательно)</span>
      {value && (
        <div className="deck-upload__current">
          {cover && <img key={cover} className="deck-upload__cover" src={cover} alt="Первый слайд презентации" onError={(e) => (e.currentTarget.style.display = 'none')} />}
          <div className="deck-upload__meta">
            <a href={value} target="_blank" rel="noreferrer">
              Открыть презентацию (PDF)
            </a>
            <button type="button" className="deck-upload__remove" disabled={uploading} onClick={() => onChange(null)}>
              Удалить
            </button>
          </div>
        </div>
      )}
      <input ref={fileInput} type="file" accept="application/pdf,.pdf" hidden onChange={handleFile} />
      <div className="image-upload__actions">
        <Button type="button" variant="tinted" size="small" disabled={uploading} onClick={() => fileInput.current?.click()}>
          {uploading ? 'Загрузка…' : value ? 'Заменить презентацию' : 'Загрузить презентацию'}
        </Button>
      </div>
      <p className="image-upload__hint">PDF, до 10 МБ. Её сможет открыть любой — на странице проекта и на Demo Day.</p>
      {error && <p className="image-upload__error">{error}</p>}
    </div>
  )
}
