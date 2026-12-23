import { Breadcrumbs } from './Breadcrumbs.jsx'

export function PageHeader({ eyebrow, title, description, breadcrumbs, actions, meta, className = '' }) {
  return (
    <header className={`oc-page-header ${className}`}>
      {breadcrumbs?.length > 0 && <Breadcrumbs items={breadcrumbs} />}
      <div className="oc-page-header-row">
        <div className="oc-page-header-copy">
          {eyebrow && (
            <p className="oc-eyebrow">
              <span className="oc-eyebrow-rule" aria-hidden="true" />
              {eyebrow}
            </p>
          )}
          <h1>{title}</h1>
          {description && <p className="oc-page-lede">{description}</p>}
        </div>
        {(actions || meta) && (
          <div className="oc-page-header-aside">
            {meta}
            {actions}
          </div>
        )}
      </div>
    </header>
  )
}
