import { useEffect, useRef, useState } from 'react'
import { api } from '../api/client'
import type { Overview, WorkflowStatus, WorkflowSummary } from '../types'

export const STATUS_LABEL: Record<WorkflowStatus, string> = {
  broken: 'Bermasalah',
  incomplete: 'Belum lengkap',
  complete: 'Lengkap',
  unneeded: 'Tidak butuh credential'
}
/** Yang paling perlu ditangani lebih dulu. */
export const STATUS_ORDER: WorkflowStatus[] = ['broken', 'incomplete', 'complete', 'unneeded']

export const NO_TEAM = 'Tanpa tim'
export const teamOf = (workflow: WorkflowSummary) => workflow.team ?? NO_TEAM
export const nameOf = (workflow: { workflowName: string | null; workflowId: string }) => workflow.workflowName || workflow.workflowId

export function countByStatus(workflows: WorkflowSummary[]): Record<WorkflowStatus, number> {
  const counts = { broken: 0, incomplete: 0, complete: 0, unneeded: 0 }
  for (const workflow of workflows) counts[workflow.status] += 1
  return counts
}

// Data terakhir disimpan supaya pindah halaman terasa langsung, lalu diperbarui di belakang layar.
let cached: Overview | null = null

export function useOverview() {
  const [data, setData] = useState(cached)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const latest = useRef(0)

  function load(refresh = false) {
    const id = ++latest.current
    setLoading(true)
    setError('')
    api.overview(refresh)
      .then((next) => { cached = next; if (id === latest.current) setData(next) })
      .catch((err) => { if (id === latest.current) setError(err.message) })
      .finally(() => { if (id === latest.current) setLoading(false) })
  }
  useEffect(() => load(), [])

  return { data, error, loading, reload: () => load(true) }
}
