import { useEffect, useMemo, useRef, useState } from 'react'
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCorners,
  useSensor,
  useSensors,
  type DragCancelEvent,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable'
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
  applyTaskMove,
  getTaskMoveTarget,
  type BoardTask,
  type FamilyBoard,
} from './board'
import { KanbanColumn, TaskPreview } from './board-view'
import {
  ConfirmDialog,
  DevicesDialog,
  MoveTaskDialog,
  TaskDialog,
  type TaskDialogState,
} from './dialogs'
import {
  FullPageMessage,
  LoadingScreen,
  SignInScreen,
  Topbar,
} from './screens'
import './App.css'

type AuthState = 'checking' | 'signed-out' | 'signed-in'

interface SelectedTask {
  columnId: string
  task: BoardTask
}

interface Notice {
  kind: 'info' | 'error'
  message: string
}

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
  const [showDevices, setShowDevices] = useState(false)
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

  // Informational notices (for example "board changed elsewhere") fade away on
  // their own; errors stay until dismissed so they cannot be missed.
  useEffect(() => {
    if (notice?.kind !== 'info') return
    const timer = window.setTimeout(() => setNotice(null), 8_000)
    return () => window.clearTimeout(timer)
  }, [notice])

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
    setShowDevices(false)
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
    predict?: (current: FamilyBoard) => FamilyBoard,
  ): Promise<string | undefined> {
    if (board === null || isSaving) return 'Please wait for the current change.'

    const previousBoard = board
    setIsSaving(true)
    setNotice(null)
    // Show the expected result at once. The version ref is left alone, so the
    // write still carries the last server-confirmed version.
    if (predict !== undefined) setBoard(predict(board))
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

      // The server refused or could not be reached: undo the prediction.
      if (predict !== undefined) setBoard(previousBoard)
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

    await runMutation(
      (expectedVersion) => moveTask(taskId, { expectedVersion, ...target }),
      (current) => applyTaskMove(current, taskId, target),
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

    const moveTarget = {
      targetColumnId,
      targetIndex: targetColumn.tasks.length,
    }
    const error = await runMutation(
      (expectedVersion) =>
        moveTask(taskToMove.task.id, { expectedVersion, ...moveTarget }),
      (current) => applyTaskMove(current, taskToMove.task.id, moveTarget),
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
        onShowDevices={() => setShowDevices(true)}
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

      {showDevices ? (
        <DevicesDialog
          onClose={() => setShowDevices(false)}
          onSessionEnded={() =>
            endSession('Your session ended. Enter the family access code again.')
          }
        />
      ) : null}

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

export default App
