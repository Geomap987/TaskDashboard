import { useEffect, useMemo, useRef, useState } from 'react'
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragCancelEvent,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
  ArrowRight,
  Check,
  CircleCheckBig,
  CirclePlus,
  ClipboardList,
  Eye,
  GripVertical,
  House,
  LockKeyhole,
  LogOut,
  Pencil,
  PlayCircle,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react'
import {
  ApiError,
  createTask,
  deleteTask,
  editTask,
  getBoard,
  getSessionStatus,
  moveTask,
  renameColumn,
  signIn,
  signOut,
  subscribeToBoardEvents,
} from './api'
import {
  COLUMN_NAME_MAX_LENGTH,
  TASK_DETAILS_MAX_LENGTH,
  TASK_TITLE_MAX_LENGTH,
  canonicalText,
  countCodePoints,
  getTaskMoveTarget,
  type BoardColumn,
  type BoardTask,
  type FamilyBoard,
} from './board'
import './App.css'

type AuthState = 'checking' | 'signed-out' | 'signed-in'
type TaskDialogState =
  | { mode: 'add'; columnId: string }
  | { mode: 'edit'; columnId: string; task: BoardTask }

interface SelectedTask {
  columnId: string
  task: BoardTask
}

interface Notice {
  kind: 'info' | 'error'
  message: string
}

const columnIcons = [ClipboardList, PlayCircle, Eye, CircleCheckBig]

function errorMessage(error: unknown): string {
  return error instanceof ApiError
    ? error.message
    : 'Something went wrong. Please try again.'
}

function App() {
  const [authState, setAuthState] = useState<AuthState>('checking')
  const [board, setBoard] = useState<FamilyBoard | null>(null)
  const [startupError, setStartupError] = useState('')
  const [boardLoadError, setBoardLoadError] = useState('')
  const [signedOutMessage, setSignedOutMessage] = useState('')
  const [notice, setNotice] = useState<Notice | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [isSigningOut, setIsSigningOut] = useState(false)
  const [bootAttempt, setBootAttempt] = useState(0)
  const [activeTask, setActiveTask] = useState<BoardTask | null>(null)
  const [taskDialog, setTaskDialog] = useState<TaskDialogState | null>(null)
  const [taskToDelete, setTaskToDelete] = useState<SelectedTask | null>(null)
  const [taskToMove, setTaskToMove] = useState<SelectedTask | null>(null)
  const boardVersionRef = useRef<number | null>(null)

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 150, tolerance: 8 },
    }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  function storeBoard(nextBoard: FamilyBoard | null) {
    boardVersionRef.current = nextBoard?.version ?? null
    setBoard(nextBoard)
  }

  useEffect(() => {
    let active = true

    async function start() {
      setAuthState('checking')
      setStartupError('')
      try {
        const authenticated = await getSessionStatus()
        if (!active) return
        if (!authenticated) {
          storeBoard(null)
          setAuthState('signed-out')
          return
        }

        setAuthState('signed-in')
        try {
          const loadedBoard = await getBoard()
          if (active) {
            storeBoard(loadedBoard)
            setBoardLoadError('')
          }
        } catch (error) {
          if (!active) return
          if (error instanceof ApiError && error.status === 401) {
            endSession('Your session ended. Enter the family access code again.')
          } else {
            setBoardLoadError(errorMessage(error))
          }
        }
      } catch (error) {
        if (active) setStartupError(errorMessage(error))
      }
    }

    void start()
    return () => {
      active = false
    }
  }, [bootAttempt])

  const boardReady = board !== null
  useEffect(() => {
    if (authState !== 'signed-in' || !boardReady) return

    let active = true
    let requestedVersion = boardVersionRef.current ?? 0
    let refreshRunning = false
    let checkingSession = false
    let refreshRetryTimer: number | undefined

    function scheduleRefreshRetry() {
      if (refreshRetryTimer !== undefined) return
      refreshRetryTimer = window.setTimeout(() => {
        refreshRetryTimer = undefined
        if (active) void refreshForVersion(requestedVersion)
      }, 1_500)
    }

    async function refreshForVersion(version: number) {
      requestedVersion = Math.max(requestedVersion, version)
      if (version <= (boardVersionRef.current ?? 0) || refreshRunning) return

      refreshRunning = true
      try {
        while (
          active &&
          requestedVersion > (boardVersionRef.current ?? 0)
        ) {
          try {
            const loadedBoard = await getBoard()
            if (!active) return
            storeBoard(loadedBoard)
            setBoardLoadError('')
          } catch (error) {
            if (!active) return
            if (error instanceof ApiError && error.status === 401) {
              endSession(
                'Your session ended. Enter the family access code again.',
              )
            } else if (error instanceof ApiError && error.status === 0) {
              scheduleRefreshRetry()
            } else {
              setNotice({ kind: 'error', message: errorMessage(error) })
            }
            return
          }
        }
      } finally {
        refreshRunning = false
      }
    }

    async function checkSessionAfterStreamError() {
      if (checkingSession) return
      checkingSession = true
      try {
        const authenticated = await getSessionStatus()
        if (active && !authenticated) {
          endSession('Your session ended. Enter the family access code again.')
        }
      } catch {
        // EventSource reconnects automatically after temporary network failures.
      } finally {
        checkingSession = false
      }
    }

    const closeStream = subscribeToBoardEvents({
      onVersion: (version) => void refreshForVersion(version),
      onConnectionError: () => void checkSessionAfterStreamError(),
    })
    return () => {
      active = false
      if (refreshRetryTimer !== undefined) {
        window.clearTimeout(refreshRetryTimer)
      }
      closeStream()
    }
  }, [authState, boardReady])

  const totalTasks = useMemo(
    () =>
      board?.columns.reduce(
        (total, column) => total + column.tasks.length,
        0,
      ) ?? 0,
    [board],
  )

  async function reloadBoard(): Promise<void> {
    setBoardLoadError('')
    try {
      storeBoard(await getBoard())
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        endSession('Your session ended. Enter the family access code again.')
        return
      }
      setBoardLoadError(errorMessage(error))
    }
  }

  function endSession(message: string) {
    storeBoard(null)
    setAuthState('signed-out')
    setSignedOutMessage(message)
    setTaskDialog(null)
    setTaskToDelete(null)
    setTaskToMove(null)
  }

  async function handleSignIn(accessCode: string): Promise<string | undefined> {
    try {
      await signIn(accessCode)
      const loadedBoard = await getBoard()
      storeBoard(loadedBoard)
      setAuthState('signed-in')
      setSignedOutMessage('')
      setBoardLoadError('')
      setNotice(null)
      return undefined
    } catch (error) {
      return errorMessage(error)
    }
  }

  async function handleSignOut() {
    setIsSigningOut(true)
    setNotice(null)
    try {
      await signOut()
      endSession('You have signed out of the family board.')
    } catch (error) {
      setNotice({ kind: 'error', message: errorMessage(error) })
    } finally {
      setIsSigningOut(false)
    }
  }

  async function runMutation(
    operation: (expectedVersion: number) => Promise<FamilyBoard>,
  ): Promise<string | undefined> {
    if (board === null || isSaving) return 'Please wait for the current change.'

    setIsSaving(true)
    setNotice(null)
    try {
      storeBoard(await operation(board.version))
      return undefined
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        const message = 'Your session ended. Enter the family access code again.'
        endSession(message)
        return message
      }
      if (error instanceof ApiError && error.status === 409) {
        try {
          storeBoard(await getBoard())
          const message =
            'The board changed in another browser. It has been refreshed; please try your change again.'
          setNotice({ kind: 'info', message })
          return message
        } catch (reloadError) {
          if (reloadError instanceof ApiError && reloadError.status === 401) {
            const message =
              'Your session ended. Enter the family access code again.'
            endSession(message)
            return message
          }
          const message = errorMessage(reloadError)
          setBoardLoadError(message)
          return message
        }
      }

      const message = errorMessage(error)
      setNotice({ kind: 'error', message })
      return message
    } finally {
      setIsSaving(false)
    }
  }

  function handleDragStart(event: DragStartEvent) {
    const task = board?.columns
      .flatMap((column) => column.tasks)
      .find((item) => item.id === event.active.id)
    setActiveTask(task ?? null)
  }

  async function handleDragEnd(event: DragEndEvent) {
    setActiveTask(null)
    if (!event.over || board === null) return

    const taskId = String(event.active.id)
    const target = getTaskMoveTarget(
      board.columns,
      taskId,
      String(event.over.id),
    )
    if (target === undefined) return

    await runMutation((expectedVersion) =>
      moveTask(taskId, { expectedVersion, ...target }),
    )
  }

  function handleDragCancel(_event: DragCancelEvent) {
    setActiveTask(null)
  }

  async function handleRenameColumn(
    columnId: string,
    name: string,
  ): Promise<string | undefined> {
    return runMutation((expectedVersion) =>
      renameColumn(columnId, { expectedVersion, name }),
    )
  }

  async function handleSaveTask(
    title: string,
    details: string,
  ): Promise<string | undefined> {
    if (taskDialog === null) return 'The task editor is no longer open.'

    const error =
      taskDialog.mode === 'add'
        ? await runMutation((expectedVersion) =>
            createTask({
              expectedVersion,
              columnId: taskDialog.columnId,
              title,
              details,
            }),
          )
        : await runMutation((expectedVersion) =>
            editTask(taskDialog.task.id, {
              expectedVersion,
              title,
              details,
            }),
          )
    if (error === undefined) setTaskDialog(null)
    return error
  }

  async function handleDeleteTask(): Promise<string | undefined> {
    if (taskToDelete === null) return 'The task is no longer selected.'
    const error = await runMutation((expectedVersion) =>
      deleteTask(taskToDelete.task.id, expectedVersion),
    )
    if (error === undefined) setTaskToDelete(null)
    return error
  }

  async function handleMoveTask(
    targetColumnId: string,
  ): Promise<string | undefined> {
    if (taskToMove === null || board === null) {
      return 'The task is no longer selected.'
    }
    const targetColumn = board.columns.find(
      (column) => column.id === targetColumnId,
    )
    if (targetColumn === undefined) return 'The selected column is unavailable.'

    const error = await runMutation((expectedVersion) =>
      moveTask(taskToMove.task.id, {
        expectedVersion,
        targetColumnId,
        targetIndex: targetColumn.tasks.length,
      }),
    )
    if (error === undefined) setTaskToMove(null)
    return error
  }

  if (authState === 'checking') {
    return startupError ? (
      <FullPageMessage
        title="We could not reach the family board"
        message={startupError}
        actionLabel="Try again"
        onAction={() => setBootAttempt((attempt) => attempt + 1)}
      />
    ) : (
      <LoadingScreen />
    )
  }

  if (authState === 'signed-out') {
    return (
      <SignInScreen
        message={signedOutMessage}
        onSignIn={handleSignIn}
      />
    )
  }

  if (board === null) {
    return boardLoadError ? (
      <FullPageMessage
        title="The board did not load"
        message={boardLoadError}
        actionLabel="Try again"
        onAction={() => void reloadBoard()}
        onSignOut={() => void handleSignOut()}
      />
    ) : (
      <LoadingScreen />
    )
  }

  return (
    <div className="app-shell dashboard-shell" aria-busy={isSaving}>
      <Topbar
        onSignOut={() => void handleSignOut()}
        isSigningOut={isSigningOut}
      />

      <main id="main-content">
        <section className="page-heading" aria-labelledby="board-title">
          <div>
            <p className="eyebrow">Our family tasks</p>
            <h1 id="board-title">One step at a time!</h1>
          </div>
          <div className="board-summary" aria-label={`${totalTasks} tasks in total`}>
            <span>{totalTasks}</span>
            <span>{totalTasks === 1 ? 'task' : 'tasks'}</span>
          </div>
        </section>

        {notice ? (
          <div
            className={`board-notice ${notice.kind}`}
            role={notice.kind === 'error' ? 'alert' : 'status'}
          >
            <span>{notice.message}</span>
            <button type="button" onClick={() => setNotice(null)}>
              Dismiss
            </button>
          </div>
        ) : null}

        <div className="board-scroller" aria-label="Family task board">
          <DndContext
            sensors={sensors}
            collisionDetection={closestCorners}
            onDragStart={handleDragStart}
            onDragEnd={(event) => void handleDragEnd(event)}
            onDragCancel={handleDragCancel}
          >
            <div className="board">
              {board.columns.map((column, index) => (
                <KanbanColumn
                  key={column.id}
                  column={column}
                  columnIndex={index}
                  canAddTask={column.id === 'to-do'}
                  allColumnNames={board.columns.map((item) => item.name)}
                  disabled={isSaving}
                  onRename={(name) => handleRenameColumn(column.id, name)}
                  onAddTask={() =>
                    setTaskDialog({ mode: 'add', columnId: column.id })
                  }
                  onMoveTask={(task) =>
                    setTaskToMove({ columnId: column.id, task })
                  }
                  onEditTask={(task) =>
                    setTaskDialog({ mode: 'edit', columnId: column.id, task })
                  }
                  onDeleteTask={(task) =>
                    setTaskToDelete({ columnId: column.id, task })
                  }
                />
              ))}
            </div>

            <DragOverlay dropAnimation={null}>
              {activeTask ? <TaskPreview task={activeTask} /> : null}
            </DragOverlay>
          </DndContext>
        </div>
      </main>

      {taskDialog ? (
        <TaskDialog
          state={taskDialog}
          onClose={() => setTaskDialog(null)}
          onSave={handleSaveTask}
        />
      ) : null}

      {taskToMove ? (
        <MoveTaskDialog
          currentColumnId={taskToMove.columnId}
          task={taskToMove.task}
          columns={board.columns}
          onClose={() => setTaskToMove(null)}
          onMove={handleMoveTask}
        />
      ) : null}

      {taskToDelete ? (
        <ConfirmDialog
          taskTitle={taskToDelete.task.title}
          onCancel={() => setTaskToDelete(null)}
          onConfirm={handleDeleteTask}
        />
      ) : null}
    </div>
  )
}

function Topbar({
  onSignOut,
  isSigningOut,
}: {
  onSignOut?: () => void
  isSigningOut?: boolean
}) {
  return (
    <header className="topbar">
      <a className="brand" href="#main-content" aria-label="Family Board home">
        <span className="brand-mark" aria-hidden="true">
          <House size={20} strokeWidth={2.3} />
        </span>
        <span>Family Board</span>
      </a>
      {onSignOut ? (
        <button
          className="sign-out-button"
          type="button"
          onClick={onSignOut}
          disabled={isSigningOut}
        >
          <LogOut size={17} aria-hidden="true" />
          {isSigningOut ? 'Signing out' : 'Sign out'}
        </button>
      ) : null}
    </header>
  )
}

function LoadingScreen() {
  return (
    <div className="app-shell">
      <Topbar />
      <main id="main-content" className="centered-page" aria-live="polite">
        <RefreshCw className="loading-icon" size={28} aria-hidden="true" />
        <h1>Opening the family board</h1>
      </main>
    </div>
  )
}

function FullPageMessage({
  title,
  message,
  actionLabel,
  onAction,
  onSignOut,
}: {
  title: string
  message: string
  actionLabel: string
  onAction: () => void
  onSignOut?: () => void
}) {
  return (
    <div className="app-shell">
      <Topbar onSignOut={onSignOut} />
      <main id="main-content" className="centered-page">
        <RefreshCw size={28} aria-hidden="true" />
        <h1>{title}</h1>
        <p>{message}</p>
        <button className="primary-button" type="button" onClick={onAction}>
          {actionLabel}
        </button>
      </main>
    </div>
  )
}

function SignInScreen({
  message,
  onSignIn,
}: {
  message: string
  onSignIn: (accessCode: string) => Promise<string | undefined>
}) {
  const [accessCode, setAccessCode] = useState('')
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (accessCode.length === 0) {
      setError('Enter the family access code.')
      return
    }

    setIsSubmitting(true)
    setError('')
    const signInError = await onSignIn(accessCode)
    if (signInError !== undefined) setError(signInError)
    setIsSubmitting(false)
  }

  return (
    <div className="app-shell auth-shell">
      <Topbar />
      <main id="main-content" className="auth-page">
        <section className="auth-card" aria-labelledby="sign-in-title">
          <span className="auth-icon" aria-hidden="true">
            <LockKeyhole size={26} />
          </span>
          <p className="eyebrow">Our private family space</p>
          <h1 id="sign-in-title">Open the Family Board</h1>
          <p className="auth-intro">
            Enter the shared family access code to see and update our tasks.
          </p>
          {message ? <p className="auth-message" role="status">{message}</p> : null}
          <form onSubmit={(event) => void submit(event)} noValidate>
            <label htmlFor="access-code">Family access code</label>
            <input
              id="access-code"
              type="password"
              autoComplete="current-password"
              autoFocus
              value={accessCode}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? 'access-code-error' : undefined}
              onChange={(event) => {
                setAccessCode(event.target.value)
                setError('')
              }}
              disabled={isSubmitting}
            />
            {error ? (
              <p className="field-error auth-error" id="access-code-error" role="alert">
                {error}
              </p>
            ) : null}
            <button className="primary-button auth-submit" type="submit" disabled={isSubmitting}>
              <ShieldCheck size={18} aria-hidden="true" />
              {isSubmitting ? 'Opening board' : 'Open board'}
            </button>
          </form>
        </section>
      </main>
    </div>
  )
}

interface KanbanColumnProps {
  column: BoardColumn
  columnIndex: number
  canAddTask: boolean
  allColumnNames: string[]
  disabled: boolean
  onRename: (name: string) => Promise<string | undefined>
  onAddTask: () => void
  onMoveTask: (task: BoardTask) => void
  onEditTask: (task: BoardTask) => void
  onDeleteTask: (task: BoardTask) => void
}

function KanbanColumn({
  column,
  columnIndex,
  canAddTask,
  allColumnNames,
  disabled,
  onRename,
  onAddTask,
  onMoveTask,
  onEditTask,
  onDeleteTask,
}: KanbanColumnProps) {
  const { setNodeRef, isOver, over } = useDroppable({
    id: column.id,
    data: { type: 'column', columnId: column.id },
    disabled,
  })
  const isColumnOver =
    isOver || column.tasks.some((task) => task.id === over?.id)
  const ColumnIcon = columnIcons[columnIndex] ?? ClipboardList

  return (
    <section
      ref={setNodeRef}
      className={`kanban-column${isColumnOver ? ' is-over' : ''}`}
      aria-labelledby={`${column.id}-heading`}
      data-accent={columnIndex}
      data-testid={`column-${column.id}`}
    >
      <div className="column-accent" />
      <div className="column-header">
        <span className="column-icon" aria-hidden="true">
          <ColumnIcon size={18} strokeWidth={2.2} />
        </span>
        <EditableColumnTitle
          id={`${column.id}-heading`}
          title={column.name}
          allColumnNames={allColumnNames}
          disabled={disabled}
          onSave={onRename}
        />
        <span className="task-count" aria-label={`${column.tasks.length} tasks`}>
          {column.tasks.length}
        </span>
      </div>

      <SortableContext
        items={column.tasks.map((task) => task.id)}
        strategy={verticalListSortingStrategy}
      >
        <div className="task-list" data-column-id={column.id}>
          {column.tasks.length === 0 ? (
            <div className="empty-column">No tasks here yet</div>
          ) : null}
          {column.tasks.map((task) => (
            <SortableTask
              key={task.id}
              task={task}
              columnTitle={column.name}
              disabled={disabled}
              onMove={() => onMoveTask(task)}
              onEdit={() => onEditTask(task)}
              onDelete={() => onDeleteTask(task)}
            />
          ))}
        </div>
      </SortableContext>

      {canAddTask ? (
        <button className="add-task-button" type="button" onClick={onAddTask} disabled={disabled}>
          <Plus size={19} strokeWidth={2.5} aria-hidden="true" />
          Add task
          <span className="sr-only"> to {column.name}</span>
        </button>
      ) : null}
    </section>
  )
}

function EditableColumnTitle({
  id,
  title,
  allColumnNames,
  disabled,
  onSave,
}: {
  id: string
  title: string
  allColumnNames: string[]
  disabled: boolean
  onSave: (title: string) => Promise<string | undefined>
}) {
  const [isEditing, setIsEditing] = useState(false)
  const [value, setValue] = useState(title)
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  function cancel() {
    setValue(title)
    setError('')
    setIsEditing(false)
  }

  async function save() {
    const nextTitle = canonicalText(value)
    if (!nextTitle) {
      setError('Column name is required.')
      return
    }
    if (countCodePoints(nextTitle) > COLUMN_NAME_MAX_LENGTH) {
      setError(`Column names can contain up to ${COLUMN_NAME_MAX_LENGTH} characters.`)
      return
    }

    const comparisonKey = nextTitle.toLowerCase()
    const isDuplicate = allColumnNames.some(
      (name) =>
        name.toLowerCase() === comparisonKey &&
        name.toLowerCase() !== title.toLowerCase(),
    )
    if (isDuplicate) {
      setError('Column names must be unique.')
      return
    }

    setIsSubmitting(true)
    const saveError = await onSave(nextTitle)
    setIsSubmitting(false)
    if (saveError !== undefined) {
      setError(saveError)
      return
    }

    setValue(nextTitle)
    setError('')
    setIsEditing(false)
  }

  if (!isEditing) {
    return (
      <button
        className="column-title-button"
        type="button"
        aria-label={`Rename ${title} column`}
        onClick={() => setIsEditing(true)}
        disabled={disabled}
      >
        <span id={id}>{title}</span>
        <Pencil size={15} aria-hidden="true" />
      </button>
    )
  }

  return (
    <div className="column-title-editor">
      <div className="column-title-row">
        <input
          aria-label={`Column name for ${title}`}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          autoFocus
          value={value}
          disabled={disabled || isSubmitting}
          onChange={(event) => {
            setValue(event.target.value)
            setError('')
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') void save()
            if (event.key === 'Escape') cancel()
          }}
        />
        <button type="button" onClick={() => void save()} aria-label="Save column name" disabled={disabled || isSubmitting}>
          <Check size={17} />
        </button>
        <button type="button" onClick={cancel} aria-label="Cancel renaming" disabled={isSubmitting}>
          <X size={17} />
        </button>
      </div>
      {error ? (
        <span className="field-error column-error" id={`${id}-error`} role="alert">
          {error}
        </span>
      ) : null}
    </div>
  )
}

function SortableTask({
  task,
  columnTitle,
  disabled,
  onMove,
  onEdit,
  onDelete,
}: {
  task: BoardTask
  columnTitle: string
  disabled: boolean
  onMove: () => void
  onEdit: () => void
  onDelete: () => void
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: task.id, data: { type: 'task' }, disabled })

  return (
    <article
      ref={setNodeRef}
      className={`task-card${isDragging ? ' is-dragging' : ''}`}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      data-testid={task.id}
      data-column={columnTitle}
    >
      <div className="task-topline">
        <button
          className="drag-handle"
          type="button"
          aria-label={`Drag ${task.title}`}
          disabled={disabled}
          {...attributes}
          {...listeners}
        >
          <GripVertical size={18} aria-hidden="true" />
          <span>Drag</span>
        </button>
      </div>
      <h3>{task.title}</h3>
      {task.details ? (
        <p>{task.details}</p>
      ) : (
        <p className="no-details">No extra details</p>
      )}
      <div className="task-actions">
        <button type="button" onClick={onMove} aria-label={`Move ${task.title}`} disabled={disabled}>
          <ArrowRight size={16} aria-hidden="true" />
          Move
        </button>
        <button type="button" onClick={onEdit} aria-label={`Edit ${task.title}`} disabled={disabled}>
          <Pencil size={15} aria-hidden="true" />
          Edit
        </button>
        <button
          className="delete-task-button"
          type="button"
          onClick={onDelete}
          aria-label={`Delete ${task.title}`}
          disabled={disabled}
        >
          <Trash2 size={15} aria-hidden="true" />
          Delete
        </button>
      </div>
    </article>
  )
}

function TaskPreview({ task }: { task: BoardTask }) {
  return (
    <div className="task-card task-preview" aria-hidden="true">
      <div className="task-topline">
        <GripVertical size={18} />
      </div>
      <h3>{task.title}</h3>
      {task.details ? <p>{task.details}</p> : null}
    </div>
  )
}

function TaskDialog({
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

  async function submit(event: React.FormEvent) {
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
    <div className="dialog-backdrop" onMouseDown={() => !isSubmitting && onClose()}>
      <section
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="task-dialog-title"
        onMouseDown={(event) => event.stopPropagation()}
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
      </section>
    </div>
  )
}

function MoveTaskDialog({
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

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!targetColumnId) return
    setIsSubmitting(true)
    setError('')
    const moveError = await onMove(targetColumnId)
    if (moveError !== undefined) setError(moveError)
    setIsSubmitting(false)
  }

  return (
    <div className="dialog-backdrop" onMouseDown={() => !isSubmitting && onClose()}>
      <section
        className="dialog move-task-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="move-task-dialog-title"
        onMouseDown={(event) => event.stopPropagation()}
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
      </section>
    </div>
  )
}

function ConfirmDialog({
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
    <div className="dialog-backdrop" onMouseDown={() => !isSubmitting && onCancel()}>
      <section
        className="dialog confirm-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-description"
        onMouseDown={(event) => event.stopPropagation()}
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
      </section>
    </div>
  )
}

export default App
