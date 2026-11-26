import { createContext, useCallback, useContext, useState } from 'react'
import { CheckCircle2, XCircle, X } from 'lucide-react'
const Context = createContext(null)
export function ToastProvider({ children }) {
  const [items, setItems] = useState([])
  const notify = useCallback((message, type = 'success') => {
    const id = crypto.randomUUID()
    setItems(x => [...x, { id, message, type }])
    setTimeout(() => setItems(x => x.filter(t => t.id !== id)), 4200)
  }, [])
  return (
    <Context.Provider value={notify}>
      {children}
      <div className="toast-stack" aria-live="polite">
        {items.map(t => (
          <div className={`toast ${t.type}`} key={t.id}>
            {t.type === 'error' ? <XCircle /> : <CheckCircle2 />}
            <span>{t.message}</span>
            <button
              aria-label="Dismiss"
              onClick={() => setItems(x => x.filter(i => i.id !== t.id))}
            >
              <X />
            </button>
          </div>
        ))}
      </div>
    </Context.Provider>
  )
}
export const useToast = () => useContext(Context)
