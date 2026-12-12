'use client'
import { useState, useTransition } from 'react'
import { toggleTask } from './actions'

// The tick box on each task row.
export default function TaskCheck({ id, done }: { id: number; done: boolean }) {
  const [isDone, setDone] = useState(done)
  const [pending, start] = useTransition()
  return (
    <button
      type="button"
      className={`tick${isDone ? ' on' : ''}`}
      disabled={pending}
      aria-label={isDone ? 'Mark as not done' : 'Mark as done'}
      onClick={() => start(async () => { const r = await toggleTask(id); if (r.ok) setDone(r.status === 'done'); else alert(r.message) })}
    >
      {isDone ? '✓' : ''}
    </button>
  )
}
