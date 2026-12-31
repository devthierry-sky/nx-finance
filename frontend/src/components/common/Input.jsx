import { useEffect, useId, useRef, useState } from 'react'

export function Input({
  label,
  type = 'text',
  value,
  onChange,
  onBlur,
  error,
  disabled = false,
  required = false,
  placeholder,
  id,
  name,
  className = '',
  ...props
}) {
  const generatedId = useId()
  const inputId = id || name || generatedId

  // Datas são não-controladas durante a edição: digitar um segmento (ex.: o
  // ano) dispara eventos intermediários e, se o React regravar o valor a cada
  // tecla, o acumulador de dígitos do navegador embaralha a data. O valor só
  // é propagado ao pai no commit (evento nativo `change`, ex.: pegar no
  // calendário) ou no blur, quando a digitação terminou.
  const isDate = type === 'date'
  const inputRef = useRef(null)
  const lastForwardedRef = useRef(null)
  const lastValueRef = useRef(value)
  const [resetKey, setResetKey] = useState(0)

  // Mudança externa do valor (ex.: pai resetou o formulário) remonta o campo
  // não-controlado — mas nunca enquanto ele está focado/editando.
  useEffect(() => {
    if (!isDate || lastValueRef.current === value) return
    lastValueRef.current = value
    lastForwardedRef.current = null
    if (document.activeElement !== inputRef.current) setResetKey(key => key + 1)
  }, [isDate, value])

  // Só propagar datas completas e plausíveis: os intermediários da digitação
  // do ano (“0002-…”, “3012-…”, anos com 5+ dígitos) nunca chegam ao pai.
  const isPlausibleDate = valueToCheck =>
    /^\d{4}-\d{2}-\d{2}$/.test(valueToCheck) &&
    Number(valueToCheck.slice(0, 4)) >= 1000 &&
    Number(valueToCheck.slice(0, 4)) <= 2999

  // Nada é propagado durante a digitação: qualquer re-render do pai no meio
  // dela quebra o avanço automático do Chrome entre os segmentos
  // (dia → mês → ano). A sincronização acontece só no blur (handleBlur).

  const handleBlur = event => {
    if (isDate && inputRef.current) {
      const element = inputRef.current
      if (element.value === '' || isPlausibleDate(element.value)) {
        if (lastForwardedRef.current !== element.value) {
          lastForwardedRef.current = element.value
          onChange?.({ target: element, currentTarget: element })
        }
      } else {
        // Valor embaralhado pela digitação: volta ao último valor válido.
        setResetKey(key => key + 1)
      }
    }
    onBlur?.(event)
  }

  return (
    <div className={`form-group ${className}`.trim()}>
      {label && (
        <label htmlFor={inputId} className="form-label">
          {label}
          {required && <span className="required" aria-hidden="true">*</span>}
        </label>
      )}
      <input
        ref={inputRef}
        key={isDate ? resetKey : undefined}
        type={type}
        id={inputId}
        name={name}
        value={isDate ? undefined : value}
        defaultValue={isDate ? (value || '') : undefined}
        onChange={isDate ? () => {} : onChange}
        onFocus={() => { lastForwardedRef.current = null }}
        onBlur={handleBlur}
        disabled={disabled}
        required={required}
        placeholder={placeholder}
        className={`form-input ${error ? 'form-input-error' : ''}`.trim()}
        aria-invalid={error ? 'true' : 'false'}
        aria-describedby={error ? `${inputId}-error` : undefined}
        {...props}
      />
      {error && (
        <span id={`${inputId}-error`} className="form-error" role="alert">
          {error}
        </span>
      )}
    </div>
  )
}

export function Textarea({
  label,
  value,
  onChange,
  onBlur,
  error,
  disabled = false,
  required = false,
  placeholder,
  rows = 4,
  id,
  name,
  className = '',
  ...props
}) {
  const generatedId = useId()
  const textareaId = id || name || generatedId

  return (
    <div className={`form-group ${className}`.trim()}>
      {label && (
        <label htmlFor={textareaId} className="form-label">
          {label}
          {required && <span className="required" aria-hidden="true">*</span>}
        </label>
      )}
      <textarea
        id={textareaId}
        name={name}
        value={value}
        onChange={onChange}
        onBlur={onBlur}
        disabled={disabled}
        required={required}
        placeholder={placeholder}
        rows={rows}
        className={`form-textarea ${error ? 'form-input-error' : ''}`.trim()}
        aria-invalid={error ? 'true' : 'false'}
        aria-describedby={error ? `${textareaId}-error` : undefined}
        {...props}
      />
      {error && (
        <span id={`${textareaId}-error`} className="form-error" role="alert">
          {error}
        </span>
      )}
    </div>
  )
}

export function Select({
  label,
  value,
  onChange,
  onBlur,
  error,
  disabled = false,
  required = false,
  placeholder,
  options = [],
  id,
  name,
  className = '',
  ...props
}) {
  const generatedId = useId()
  const selectId = id || name || generatedId

  return (
    <div className={`form-group ${className}`.trim()}>
      {label && (
        <label htmlFor={selectId} className="form-label">
          {label}
          {required && <span className="required" aria-hidden="true">*</span>}
        </label>
      )}
      <select
        id={selectId}
        name={name}
        value={value}
        onChange={onChange}
        onBlur={onBlur}
        disabled={disabled}
        required={required}
        className={`form-select ${error ? 'form-input-error' : ''}`.trim()}
        aria-invalid={error ? 'true' : 'false'}
        aria-describedby={error ? `${selectId}-error` : undefined}
        {...props}
      >
        {placeholder && (
          // Em campo opcional, "voltar ao vazio" (ex.: "Não é no cartão") é uma
          // escolha válida; em campo obrigatório, o vazio fica desabilitado.
          <option value="" disabled={required}>
            {placeholder}
          </option>
        )}
        {options.map(option => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {error && (
        <span id={`${selectId}-error`} className="form-error" role="alert">
          {error}
        </span>
      )}
    </div>
  )
}