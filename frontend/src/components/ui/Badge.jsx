export function Badge({ variant = 'neutral', className = '', children, ...props }) {
  return (
    <span className={`oc-badge oc-badge--${variant} ${className}`} {...props}>
      {children}
    </span>
  )
}
