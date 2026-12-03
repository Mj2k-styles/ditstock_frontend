import { useEffect, useId, useRef } from 'react'

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export default function Modal({ title, onClose, children, wide = false }) {
  const titleId = useId()
  const dialogRef = useRef(null)
  // onClose change à chaque rendu du parent : on le garde dans une ref pour ne pas
  // rattacher l'écouteur (ni déplacer le focus) à chaque frappe dans un formulaire.
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  })

  useEffect(() => {
    const dialog = dialogRef.current
    const previouslyFocused = document.activeElement

    // Le focus entre dans la fenêtre : premier champ du formulaire, sinon le bouton « Fermer »
    const focusables = () => [...dialog.querySelectorAll(FOCUSABLE)]
    const first = dialog.querySelector('input, select, textarea') ?? focusables()[0]
    first?.focus()

    const onKey = (e) => {
      if (e.key === 'Escape') return onCloseRef.current()
      if (e.key !== 'Tab') return
      // Piège à focus : Tab et Maj+Tab restent dans la fenêtre
      const items = focusables()
      if (items.length === 0) return
      const [head, tail] = [items[0], items[items.length - 1]]
      if (e.shiftKey && document.activeElement === head) {
        e.preventDefault()
        tail.focus()
      } else if (!e.shiftKey && document.activeElement === tail) {
        e.preventDefault()
        head.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      // À la fermeture, le focus revient sur le bouton qui avait ouvert la fenêtre
      if (previouslyFocused instanceof HTMLElement) previouslyFocused.focus()
    }
  }, [])

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/50 p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`my-8 w-full rounded-lg bg-white shadow-lg ${wide ? 'max-w-2xl' : 'max-w-lg'}`}
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <h2 id={titleId} className="font-semibold">
            {title}
          </h2>
          <button onClick={onClose} aria-label="Fermer" className="px-2 text-muted hover:text-ink">
            ✕
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  )
}
