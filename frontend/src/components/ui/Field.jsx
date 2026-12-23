import { forwardRef, useId } from 'react'

export function Field({ label, hint, error, id, className = '', children }) {
  const autoId = useId()
  const fieldId = id || autoId
  return (
    <div className={`oc-field ${error ? 'has-error' : ''} ${className}`}>
      {label && (
        <label className="oc-field-label" htmlFor={fieldId}>
          {label}
        </label>
      )}
      {children({ id: fieldId, 'aria-invalid': Boolean(error) || undefined })}
      {hint && !error && <p className="oc-field-hint">{hint}</p>}
      {error && (
        <p className="oc-field-error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

export const Input = forwardRef(function Input({ className = '', ...props }, ref) {
  return <input ref={ref} className={`oc-input ${className}`} {...props} />
})

export const Select = forwardRef(function Select({ className = '', children, ...props }, ref) {
  return (
    <select ref={ref} className={`oc-select ${className}`} {...props}>
      {children}
    </select>
  )
})

export const Textarea = forwardRef(function Textarea({ className = '', ...props }, ref) {
  return <textarea ref={ref} className={`oc-textarea ${className}`} {...props} />
})

export function Checkbox({ label, className = '', ...props }) {
  return (
    <label className={`oc-checkbox ${className}`}>
      <input type="checkbox" {...props} />
      <span>{label}</span>
    </label>
  )
}
