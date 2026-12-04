import { useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import './TopbarNavSearch.css'

/**
 * Shared topbar navigation search input with keyboard-accessible quick-jump dropdown.
 */
function TopbarNavSearch({
  items = [],
  activeLabel = '',
  placeholder = 'Search modules...',
  formClassName = 'branch-admin-top-search',
  iconClassName = 'branch-admin-icon',
  dropdownClassName = 'branch-admin-search-results',
}) {
  const navigate = useNavigate()
  const location = useLocation()
  const [query, setQuery] = useState('')
  const [showResults, setShowResults] = useState(false)
  const [highlightedIndex, setHighlightedIndex] = useState(0)

  const results = useMemo(() => {
    const value = query.trim().toLowerCase()
    if (!value) return items
    return items.filter((item) => item.label.toLowerCase().includes(value))
  }, [query, items])

  const displayedResults = useMemo(() => results.slice(0, 7), [results])

  function goTo(path) {
    setQuery('')
    setShowResults(false)
    setHighlightedIndex(0)
    navigate(path)
  }

  function submitSearch(event) {
    event.preventDefault()
    const target = displayedResults[highlightedIndex] || displayedResults[0]
    if (target) goTo(target.path)
  }

  function handleKeyDown(event) {
    if (!showResults && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      setShowResults(true)
      setHighlightedIndex(0)
      return
    }
    if (!displayedResults.length) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setHighlightedIndex((prev) => (prev + 1) % displayedResults.length)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setHighlightedIndex((prev) => (prev - 1 + displayedResults.length) % displayedResults.length)
    } else if (event.key === 'Escape') {
      setShowResults(false)
      event.currentTarget.blur()
    }
  }

  return (
    <form
      className={formClassName}
      onSubmit={submitSearch}
      onBlur={() => window.setTimeout(() => setShowResults(false), 120)}
    >
      <svg className={iconClassName} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="11" cy="11" r="6" />
        <path d="m16 16 4 4" />
      </svg>
      <input
        value={query}
        onChange={(event) => {
          setQuery(event.target.value)
          setHighlightedIndex(0)
          setShowResults(true)
        }}
        onFocus={() => {
          setHighlightedIndex(0)
          setShowResults(true)
        }}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        aria-label="Search navigation modules"
      />
      {showResults ? (
        <div
          className={`pms-nav-search-results ${dropdownClassName}`}
          role="listbox"
          aria-label="Navigation results"
        >
          <div className="search-results-header">
            {query.trim() ? `Matches (${results.length})` : 'Quick Navigation'}
          </div>
          {displayedResults.length ? displayedResults.map((item, index) => {
            const isActive = index === highlightedIndex
            const isCurrent = activeLabel ? item.label === activeLabel : location.pathname === item.path
            return (
              <button
                type="button"
                key={item.path}
                role="option"
                aria-selected={isActive}
                className={`search-result-item${isActive ? ' is-active' : ''}${isCurrent ? ' is-current' : ''}`}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setHighlightedIndex(index)}
                onClick={() => goTo(item.path)}
              >
                <span className="search-result-main">
                  <span className="search-result-icon" aria-hidden="true">{item.icon}</span>
                  <span className="search-result-label">{item.label}</span>
                </span>
                {isCurrent ? (
                  <span className="search-result-badge">Current</span>
                ) : isActive ? (
                  <span className="search-result-hint">↵ Enter</span>
                ) : null}
              </button>
            )
          }) : <span className="search-results-empty">No matching module</span>}
        </div>
      ) : null}
    </form>
  )
}

export default TopbarNavSearch
