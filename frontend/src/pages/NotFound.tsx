import { useNavigate } from 'react-router-dom'
import { Button } from '../components'
import './NotFound.css'

export function NotFound() {
  const navigate = useNavigate()

  return (
    <div className="not-found">
      <div className="not-found__tile">404</div>
      <h1 className="not-found__title">Страница не найдена</h1>
      <p className="not-found__subtitle">Такой страницы нет или она была перемещена.</p>
      <Button variant="filled" onClick={() => navigate('/')}>
        На главную
      </Button>
    </div>
  )
}
