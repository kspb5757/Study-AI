export function Table({ className = '', children, ...props }) {
  return (
    <div className={`oc-table-wrap ${className}`}>
      <table className="oc-table" {...props}>
        {children}
      </table>
    </div>
  )
}
