import { useCallback, useEffect, useState } from 'react'

export function useCharityList<T>(load: () => Promise<T[]>) {
  const [rows, setRows] = useState<T[]>([])
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    try {
      setRows(await load())
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }, [load])

  useEffect(() => {
    void reload()
  }, [reload])

  return { rows, error, reload }
}
