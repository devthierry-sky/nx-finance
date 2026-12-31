import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Carrega dados assíncronos com AbortController: respostas antigas são
 * canceladas quando as dependências mudam ou o componente desmonta.
 */
export function useAsyncData(loader, deps = [], options = {}) {
  // Aceita um único valor de dependência sem tentar espalhá-lo como iterável.
  // Isso evita `number is not iterable` caso um chamador passe, por exemplo, um ID.
  const normalizedDeps = Array.isArray(deps) ? deps : [deps]
  const loaderRef = useRef(loader)
  const resetOnLoad = options.resetOnLoad
  const [state, setState] = useState({ data: null, loading: true, error: null })
  const [version, setVersion] = useState(0)

  const reload = useCallback(() => setVersion(value => value + 1), [])

  useEffect(() => {
    loaderRef.current = loader
    const controller = new AbortController()
    let active = true

    Promise.resolve().then(() => {
      if (!active) return
      setState(prev => ({
        data: resetOnLoad ? null : prev.data,
        loading: true,
        error: null
      }))
    })

    Promise.resolve()
      .then(() => loaderRef.current({ signal: controller.signal }))
      .then(data => {
        if (active) setState({ data, loading: false, error: null })
      })
      .catch(error => {
        if (!active || error?.name === 'AbortError') return
        setState(prev => ({ data: prev.data, loading: false, error }))
      })

    return () => {
      active = false
      controller.abort()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...normalizedDeps, version, resetOnLoad])

  return {
    ...state,
    reload,
    setData: data => setState(prev => ({ ...prev, data }))
  }
}

export default useAsyncData
