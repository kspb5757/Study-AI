export function Card({
  variant = 'default',
  padding = 'md',
  className = '',
  children,
  as: Component = 'div',
  ...props
}) {
  return (
    <Component
      className={`oc-card oc-card--${variant} oc-card--pad-${padding} ${className}`}
      {...props}
    >
      {children}
    </Component>
  )
}

export function CardHeader({ title, subtitle, action, className = '' }) {
  return (
    <div className={`oc-card-header ${className}`}>
      <div>
        {title && <h2 className="oc-card-title">{title}</h2>}
        {subtitle && <p className="oc-card-subtitle">{subtitle}</p>}
      </div>
      {action && <div className="oc-card-action">{action}</div>}
    </div>
  )
}
