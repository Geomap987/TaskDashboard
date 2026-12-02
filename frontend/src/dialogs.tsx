import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react'
import { ArrowRight, CirclePlus, Laptop, Pencil, Trash2, X } from 'lucide-react'
import {
  ApiError,
  listDeviceSessions,
  revokeDeviceSession,
  signOutOtherDevices,
  type DeviceSession,
} from './api'
import {
  TASK_DETAILS_MAX_LENGTH,
  TASK_TITLE_MAX_LENGTH,
  canonicalText,
  countCodePoints,
  formatLastActive,
  type BoardColumn,
  type BoardTask,
} from './board'

export type TaskDialogState =
  | { mode: 'add'; columnId: string }
  | { mode: 'edit'; columnId: string; task: BoardTask }

/**
 * Wraps the native dialog element, which supplies the focus trap, Escape
 * dismissal, and background inertness that a plain div cannot. React owns
 * whether the dialog is mounted, so Escape is turned into an onClose call
 * rather than letting the browser close the element behind React's back.
 */
function ModalDialog({
  className,
  role,
  labelledBy,
  describedBy,
  canClose,
  onClose,
  children,
}: {
  className: string
  role?: 'alertdialog'
  labelledBy: string
  describedBy?: string
  canClose: boolean
  onClose: () => void
  children: ReactNode
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  // Read through a ref so the unmount cleanup never captures a stale callback.
  const canCloseRef = useRef(canClose)
  canCloseRef.current = canClose

  useEffect(() => {
    const dialog = dialogRef.current
    if (dialog === null) return

    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    if (!dialog.open) dialog.showModal()

    return () => {
      if (dialog.open) dialog.close()
      // The trigger may have been removed by the change the dialog just made,
      // in which case focus falls back to the document as it did before.
      previouslyFocused?.focus()
    }
  }, [])

  return (
    <dialog
      ref={dialogRef}
      className={className}
      role={role}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      onCancel={(event) => {
        event.preventDefault()
        if (canCloseRef.current) onClose()
      }}
      onMouseDown={(event) => {
        const dialog = dialogRef.current
        if (dialog === null || event.target !== dialog || !canCloseRef.current) {
          return
        }
        // A click on the dialog element itself is either the backdrop or the
        // card's own padding; only the backdrop lies outside its box.
        const bounds = dialog.getBoundingClientRect()
        const outside =
          event.clientX < bounds.left ||
          event.clientX > bounds.right ||
          event.clientY < bounds.top ||
          event.clientY > bounds.bottom
        if (outside) onClose()
      }}
    >
      {children}
    </dialog>
  )
}

export function TaskDialog({
  state,
  onClose,
  onSave,
}: {
  state: TaskDialogState
  onClose: () => void
  onSave: (title: string, details: string) => Promise<string | undefined>
}) {
  const [title, setTitle] = useState(state.mode === 'edit' ? state.task.title : '')
  const [details, setDetails] = useState(
    state.mode === 'edit' ? state.task.details : '',
  )
  const [titleError, setTitleError] = useState('')
  const [detailsError, setDetailsError] = useState('')
  const [requestError, setRequestError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    const nextTitle = canonicalText(title)
    const nextDetails = canonicalText(details)
    if (!nextTitle) {
      setTitleError('A title is required.')
      return
    }
    if (countCodePoints(nextTitle) > TASK_TITLE_MAX_LENGTH) {
      setTitleError(`Titles can contain up to ${TASK_TITLE_MAX_LENGTH} characters.`)
      return
    }
    if (countCodePoints(nextDetails) > TASK_DETAILS_MAX_LENGTH) {
      setDetailsError(
        `Details can contain up to ${TASK_DETAILS_MAX_LENGTH} characters.`,
      )
      return
    }

    setIsSubmitting(true)
    setRequestError('')
    const saveError = await onSave(nextTitle, nextDetails)
    if (saveError !== undefined) setRequestError(saveError)
    setIsSubmitting(false)
  }

  return (
    <ModalDialog
      className="dialog"
      labelledBy="task-dialog-title"
      canClose={!isSubmitting}
      onClose={onClose}
    >
      <div className="dialog-header">
        <div>
          <span className="dialog-icon" aria-hidden="true">
            {state.mode === 'add' ? <CirclePlus size={20} /> : <Pencil size={19} />}
          </span>
          <div>
            <p className="eyebrow">Task details</p>
            <h2 id="task-dialog-title">
              {state.mode === 'add' ? 'Add a task' : 'Edit task'}
            </h2>
          </div>
        </div>
        <button className="icon-button" type="button" onClick={onClose} aria-label="Close" disabled={isSubmitting}>
          <X size={20} />
        </button>
      </div>

      <form onSubmit={(event) => void submit(event)} noValidate>
        {requestError ? <p className="form-error" role="alert">{requestError}</p> : null}
        <label htmlFor="task-title">What needs doing?</label>
        <input
          id="task-title"
          autoFocus
          value={title}
          disabled={isSubmitting}
          aria-invalid={Boolean(titleError)}
          aria-describedby={titleError ? 'task-title-error' : 'task-title-hint'}
          onChange={(event) => {
            setTitle(event.target.value)
            setTitleError('')
            setRequestError('')
          }}
        />
        <div className="field-meta">
          {titleError ? (
            <span className="field-error" id="task-title-error" role="alert">
              {titleError}
            </span>
          ) : (
            <span id="task-title-hint">Required</span>
          )}
          <span>{countCodePoints(title)}/{TASK_TITLE_MAX_LENGTH}</span>
        </div>

        <label htmlFor="task-details">Helpful details</label>
        <textarea
          id="task-details"
          rows={5}
          value={details}
          disabled={isSubmitting}
          aria-invalid={Boolean(detailsError)}
          aria-describedby={detailsError ? 'task-details-error' : undefined}
          placeholder="Add a helpful reminder or a few simple steps"
          onChange={(event) => {
            setDetails(event.target.value)
            setDetailsError('')
            setRequestError('')
          }}
        />
        <div className="field-meta details-meta">
          {detailsError ? (
            <span className="field-error" id="task-details-error" role="alert">
              {detailsError}
            </span>
          ) : (
            <span>Optional</span>
          )}
          <span>{countCodePoints(details)}/{TASK_DETAILS_MAX_LENGTH}</span>
        </div>

        <div className="dialog-actions">
          <button className="secondary-button" type="button" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </button>
          <button className="primary-button" type="submit" disabled={isSubmitting}>
            {isSubmitting
              ? 'Saving'
              : state.mode === 'add'
                ? 'Add task'
                : 'Save changes'}
          </button>
        </div>
      </form>
    </ModalDialog>
  )
}

export function MoveTaskDialog({
  currentColumnId,
  task,
  columns,
  onClose,
  onMove,
}: {
  currentColumnId: string
  task: BoardTask
  columns: BoardColumn[]
  onClose: () => void
  onMove: (columnId: string) => Promise<string | undefined>
}) {
  const availableColumns = columns.filter((column) => column.id !== currentColumnId)
  const [targetColumnId, setTargetColumnId] = useState(availableColumns[0]?.id ?? '')
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!targetColumnId) return
    setIsSubmitting(true)
    setError('')
    const moveError = await onMove(targetColumnId)
    if (moveError !== undefined) setError(moveError)
    setIsSubmitting(false)
  }

  return (
    <ModalDialog
      className="dialog move-task-dialog"
      labelledBy="move-task-dialog-title"
      canClose={!isSubmitting}
      onClose={onClose}
    >
      <div className="dialog-header">
        <div>
          <span className="dialog-icon" aria-hidden="true">
            <ArrowRight size={20} />
          </span>
          <div>
            <p className="eyebrow">Choose a new place</p>
            <h2 id="move-task-dialog-title">Move task</h2>
          </div>
        </div>
        <button className="icon-button" type="button" onClick={onClose} aria-label="Close" disabled={isSubmitting}>
          <X size={20} />
        </button>
      </div>

      <p className="move-task-name">Where should <strong>{task.title}</strong> go?</p>
      <form onSubmit={(event) => void submit(event)}>
        {error ? <p className="form-error" role="alert">{error}</p> : null}
        <label htmlFor="target-column">New column</label>
        <select
          id="target-column"
          value={targetColumnId}
          disabled={isSubmitting}
          onChange={(event) => setTargetColumnId(event.target.value)}
        >
          {availableColumns.map((column) => (
            <option key={column.id} value={column.id}>
              {column.name}
            </option>
          ))}
        </select>
        <div className="dialog-actions">
          <button className="secondary-button" type="button" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </button>
          <button className="primary-button" type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Moving' : 'Move task'}
          </button>
        </div>
      </form>
    </ModalDialog>
  )
}

export function ConfirmDialog({
  taskTitle,
  onCancel,
  onConfirm,
}: {
  taskTitle: string
  onCancel: () => void
  onConfirm: () => Promise<string | undefined>
}) {
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  async function confirm() {
    setIsSubmitting(true)
    setError('')
    const deleteError = await onConfirm()
    if (deleteError !== undefined) setError(deleteError)
    setIsSubmitting(false)
  }

  return (
    <ModalDialog
      className="dialog confirm-dialog"
      role="alertdialog"
      labelledBy="confirm-dialog-title"
      describedBy="confirm-dialog-description"
      canClose={!isSubmitting}
      onClose={onCancel}
    >
      <span className="danger-icon" aria-hidden="true">
        <Trash2 size={22} />
      </span>
      <h2 id="confirm-dialog-title">Delete this task?</h2>
      <p id="confirm-dialog-description">
        <strong>{taskTitle}</strong> will be removed from the family board. This cannot be undone.
      </p>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      <div className="dialog-actions">
        <button className="secondary-button" type="button" onClick={onCancel} autoFocus disabled={isSubmitting}>
          Keep task
        </button>
        <button className="danger-button" type="button" onClick={() => void confirm()} disabled={isSubmitting}>
          {isSubmitting ? 'Deleting' : 'Delete task'}
        </button>
      </div>
    </ModalDialog>
  )
}

export function DevicesDialog({
  onClose,
  onSessionEnded,
}: {
  onClose: () => void
  onSessionEnded: () => void
}) {
  const [sessions, setSessions] = useState<DeviceSession[] | null>(null)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())

  async function load() {
    try {
      setSessions(await listDeviceSessions())
      setNow(Date.now())
      setError('')
    } catch (loadError) {
      if (loadError instanceof ApiError && loadError.status === 401) {
        onSessionEnded()
        return
      }
      setError(
        loadError instanceof ApiError
          ? loadError.message
          : 'The device list could not be loaded.',
      )
    }
  }

  useEffect(() => {
    void load()
    // Load once when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function act(id: string, work: () => Promise<void>) {
    setBusyId(id)
    setError('')
    try {
      await work()
      await load()
    } catch (actionError) {
      if (actionError instanceof ApiError && actionError.status === 401) {
        onSessionEnded()
        return
      }
      setError(
        actionError instanceof ApiError
          ? actionError.message
          : 'That change could not be saved.',
      )
      await load()
    } finally {
      setBusyId(null)
    }
  }

  const otherCount = sessions?.filter((item) => !item.current).length ?? 0

  return (
    <ModalDialog
      className="dialog devices-dialog"
      labelledBy="devices-dialog-title"
      canClose={busyId === null}
      onClose={onClose}
    >
      <div className="dialog-header">
        <div>
          <span className="dialog-icon" aria-hidden="true">
            <Laptop size={20} />
          </span>
          <div>
            <p className="eyebrow">Shared access code</p>
            <h2 id="devices-dialog-title">Signed-in devices</h2>
          </div>
        </div>
        <button className="icon-button" type="button" onClick={onClose} aria-label="Close" disabled={busyId !== null}>
          <X size={20} />
        </button>
      </div>

      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {sessions === null && !error ? (
        <p className="devices-empty" role="status">Loading devices</p>
      ) : null}

      <ul className="device-list">
        {sessions?.map((item) => {
          const activity = formatLastActive(item.lastSeenAt, now).toLowerCase()
          return (
            <li key={item.id} className="device-row">
              <div>
                <p className="device-name">
                  {item.deviceLabel}
                  {item.current ? <span className="device-badge">This device</span> : null}
                </p>
                <p className="device-meta">Active {activity}</p>
              </div>
              {item.current ? null : (
                <button
                  className="secondary-button device-action"
                  type="button"
                  disabled={busyId !== null}
                  aria-label={`Sign out ${item.deviceLabel}, active ${activity}`}
                  onClick={() => void act(item.id, () => revokeDeviceSession(item.id))}
                >
                  {busyId === item.id ? 'Signing out' : 'Sign out'}
                </button>
              )}
            </li>
          )
        })}
      </ul>

      <div className="dialog-actions">
        <button className="secondary-button" type="button" onClick={onClose} disabled={busyId !== null}>
          Done
        </button>
        <button
          className="danger-button"
          type="button"
          disabled={busyId !== null || otherCount === 0}
          onClick={() => void act('others', async () => void (await signOutOtherDevices()))}
        >
          {busyId === 'others' ? 'Signing out' : 'Sign out other devices'}
        </button>
      </div>
    </ModalDialog>
  )
}
