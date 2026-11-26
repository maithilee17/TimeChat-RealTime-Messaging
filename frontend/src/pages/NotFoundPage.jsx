import { Link } from 'react-router-dom'
import { Clock3 } from 'lucide-react'
export function NotFoundPage() {
  return (
    <div className="center-screen">
      <Clock3 className="large-icon" />
      <p className="eyebrow">404 · WRONG TIME, WRONG PLACE</p>
      <h1>That page isn’t here.</h1>
      <Link className="button primary" to="/chat">
        Return to TimeChat
      </Link>
    </div>
  )
}
