export function Tabs({ items, active, onChange, label = 'Tabs', idPrefix = 'tab', className = '' }) {
  function handleKeyDown(event, index) {
    let nextIndex = index
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % items.length
    else if (event.key === 'ArrowLeft') nextIndex = (index + items.length - 1) % items.length
    else if (event.key === 'Home') nextIndex = 0
    else if (event.key === 'End') nextIndex = items.length - 1
    else return

    event.preventDefault()
    const nextItem = items[nextIndex]
    const nextValue = typeof nextItem === 'string' ? nextItem : nextItem.value
    onChange(nextValue)
    document.getElementById(`${idPrefix}-${nextValue.toLowerCase()}`)?.focus()
  }

  return (
    <div className={`oc-tabs ${className}`} role="tablist" aria-label={label}>
      {items.map((item, index) => {
        const value = typeof item === 'string' ? item : item.value
        const text = typeof item === 'string' ? item : item.label
        const selected = active === value
        return (
          <button
            key={value}
            type="button"
            role="tab"
            id={`${idPrefix}-${value.toLowerCase()}`}
            aria-selected={selected}
            aria-controls={`panel-${value.toLowerCase()}`}
            tabIndex={selected ? 0 : -1}
            className={`oc-tab ${selected ? 'is-active' : ''}`}
            onKeyDown={(event) => handleKeyDown(event, index)}
            onClick={() => onChange(value)}
          >
            {text}
          </button>
        )
      })}
    </div>
  )
}
