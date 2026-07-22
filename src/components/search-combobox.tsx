import { useEffect, useId, useRef, useState } from 'react'

export type SearchOption<T> = {
  key: string
  label: string
  description?: string
  value: T
}

export function SearchCombobox<T>({
  query,
  onQueryChange,
  onSelect,
  search,
  placeholder,
  selectedKey,
  name,
}: {
  query: string
  onQueryChange: (value: string) => void
  onSelect: (option: SearchOption<T>) => void
  search: (query: string, signal: AbortSignal) => Promise<SearchOption<T>[]>
  placeholder: string
  selectedKey?: string
  name?: string
}) {
  const listboxId = useId()
  const [options, setOptions] = useState<SearchOption<T>[]>([])
  const [isOpen, setIsOpen] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [message, setMessage] = useState<string>()
  const [activeIndex, setActiveIndex] = useState(0)
  const blurTimerRef = useRef<ReturnType<typeof setTimeout>>()

  useEffect(() => {
    if (selectedKey || query.trim().length < 2) {
      setOptions([])
      setIsOpen(false)
      setMessage(undefined)
      return
    }
    const controller = new AbortController()
    const timer = setTimeout(() => {
      setIsLoading(true)
      setMessage(undefined)
      void search(query.trim(), controller.signal)
        .then((results) => {
          setOptions(results)
          setActiveIndex(0)
          setIsOpen(true)
          setMessage(results.length === 0 ? 'No matching places found.' : undefined)
        })
        .catch((error) => {
          if (controller.signal.aborted) return
          setOptions([])
          setIsOpen(true)
          setMessage(error instanceof Error ? error.message : 'Search failed.')
        })
        .finally(() => {
          if (!controller.signal.aborted) setIsLoading(false)
        })
    }, 350)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [query, search, selectedKey])

  const choose = (option: SearchOption<T>) => {
    setIsOpen(false)
    setOptions([])
    onSelect(option)
  }

  return (
    <div className="search-combobox">
      <input
        name={name}
        value={query}
        placeholder={placeholder}
        autoComplete="off"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={isOpen}
        aria-controls={listboxId}
        aria-activedescendant={isOpen && options[activeIndex]
          ? `${listboxId}-${options[activeIndex].key}`
          : undefined}
        onChange={(event) => {
          onQueryChange(event.target.value)
          setIsOpen(true)
        }}
        onFocus={(event) => {
          if (blurTimerRef.current) clearTimeout(blurTimerRef.current)
          if (selectedKey) event.currentTarget.select()
          if (options.length > 0 || message) setIsOpen(true)
        }}
        onBlur={() => {
          blurTimerRef.current = setTimeout(() => setIsOpen(false), 120)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            setIsOpen(false)
          } else if (event.key === 'ArrowDown' && options.length > 0) {
            event.preventDefault()
            setIsOpen(true)
            setActiveIndex((index) => (index + 1) % options.length)
          } else if (event.key === 'ArrowUp' && options.length > 0) {
            event.preventDefault()
            setIsOpen(true)
            setActiveIndex((index) => (index - 1 + options.length) % options.length)
          } else if (event.key === 'Enter' && isOpen && options[activeIndex]) {
            event.preventDefault()
            choose(options[activeIndex])
          }
        }}
      />
      {isLoading && <span className="combobox-loading">Searching…</span>}
      {isOpen && (options.length > 0 || message) && (
        <div className="combobox-menu" id={listboxId} role="listbox">
          {options.map((option, index) => (
            <button
              className={index === activeIndex ? 'active' : ''}
              id={`${listboxId}-${option.key}`}
              key={option.key}
              type="button"
              role="option"
              aria-selected={index === activeIndex}
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setActiveIndex(index)}
              onClick={() => choose(option)}
            >
              <strong>{option.label}</strong>
              {option.description && <span>{option.description}</span>}
            </button>
          ))}
          {message && <p>{message}</p>}
        </div>
      )}
    </div>
  )
}
