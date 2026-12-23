import { AlertCircle, CheckCircle2, Inbox, RefreshCw } from 'lucide-react'
import { Button } from './Button.jsx'

export function Skeleton({ lines = 3, className = '', label = 'Loading content' }) {
  return (
    <div className={`oc-skeleton ${className}`} role="status" aria-label={label}>
      {Array.from({ length: lines }, (_, index) => (
        <span
          key={index}
          className="oc-skeleton-line"
          style={{ width: index === lines - 1 && lines > 1 ? '68%' : '100%' }}
        />
      ))}
    </div>
  )
}

export function EmptyState({ icon: Icon = Inbox, title, description, action, className = '' }) {
  return (
    <div className={`oc-empty ${className}`}>
      <div className="oc-empty-icon" aria-hidden="true">
        <Icon size={22} />
      </div>
      {title && <h3 className="oc-empty-title">{title}</h3>}
      {description && <p className="oc-empty-desc">{description}</p>}
      {action && <div className="oc-empty-action">{action}</div>}
    </div>
  )
}

export function ErrorBanner({ title, message, onRetry, retryLabel = 'Try again', className = '' }) {
  return (
    <div className={`oc-error ${className}`} role="alert">
      <AlertCircle className="oc-error-icon" size={18} aria-hidden="true" />
      <div className="oc-error-body">
        {title && <h3 className="oc-error-title">{title}</h3>}
        <p className="oc-error-message">{message}</p>
      </div>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          <RefreshCw size={14} aria-hidden="true" />
          {retryLabel}
        </Button>
      )}
    </div>
  )
}

export function SuccessBanner({ message, action, onDismiss, className = '' }) {
  return (
    <div className={`oc-success ${className}`} role="status">
      <CheckCircle2 className="oc-success-icon" size={18} aria-hidden="true" />
      <span className="oc-success-message">{message}</span>
      {action && <div className="oc-success-action">{action}</div>}
      {onDismiss && (
        <button type="button" className="oc-success-dismiss" onClick={onDismiss} aria-label="Dismiss">
          ×
        </button>
      )}
    </div>
  )
}

export function ConfirmDialog({ title, description, children, className = '' }) {
  return (
    <div className={`oc-confirm ${className}`} role="group" aria-live="polite">
      <div className="oc-confirm-copy">
        {title && <h3 className="oc-confirm-title">{title}</h3>}
        {description && <p className="oc-confirm-desc">{description}</p>}
      </div>
      <div className="oc-confirm-actions">{children}</div>
    </div>
  )
}
