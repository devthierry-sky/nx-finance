import { createContext, useContext } from 'react'

export const ValueVisibilityContext = createContext(null)

export function useValueVisibility() {
  const context = useContext(ValueVisibilityContext)
  if (!context) {
    throw new Error('useValueVisibility deve ser usado dentro de ValueVisibilityProvider')
  }
  return context
}

/**
 * Helper to format values conditionally based on hideValues state
 * @param {string} formattedValue - Already formatted currency string (e.g., "R$ 1.234,56")
 * @param {boolean} hideValues - Whether to hide values
 * @returns {string} Hidden or visible value
 */
export function maskValue(formattedValue, hideValues) {
  if (!hideValues) return formattedValue

  // Preserve the currency symbol and format, replace digits with bullets
  return formattedValue.replace(/[\d.,]/g, '•')
}

/**
 * Hook to get masked value for a numeric amount
 * @param {number} amount - Raw amount
 * @param {Function} formatter - Formatting function (e.g., formatCurrency)
 * @returns {string} Formatted and potentially masked value
 */
export function useMaskedValue(amount, formatter) {
  const { hideValues } = useValueVisibility()
  const formatted = formatter(amount)
  return maskValue(formatted, hideValues)
}
