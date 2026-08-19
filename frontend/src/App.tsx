import { useMemo, useRef, useState } from 'react'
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
  useSortable,
  sortableKeyboardCoordinates,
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
  Pencil,
  PlayCircle,
  Plus,
  Trash2,
  X,
} from 'lucide-react'
import {
  COLUMN_NAME_MAX_LENGTH,
  TASK_DETAILS_MAX_LENGTH,
  TASK_TITLE_MAX_LENGTH,
  createTask,
  initialColumns,
  moveTask,
  type BoardColumn,
  type BoardTask,
} from './board'
import './App.css'

type TaskDialogState =
  | { mode: 'add'; columnId: string }
  | { mode: 'edit'; columnId: string; task: BoardTask }

interface SelectedTask {
  columnId: string
  task: BoardTask
}

const columnIcons = [ClipboardList, PlayCircle, Eye, CircleCheckBig]

function App() {
  const [columns, setColumns] = useState<BoardColumn[]>(initialColumns)
  const [activeTask, setActiveTask] = useState<BoardTask | null>(null)
  const [taskDialog, setTaskDialog] = useState<TaskDialogState | null>(null)
  const [taskToDelete, setTaskToDelete] = useState<SelectedTask | null>(null)
  const [taskToMove, setTaskToMove] = useState<SelectedTask | null>(null)
  const dragStartColumns = useRef<BoardColumn[] | null>(null)

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 150, tolerance: 8 },
    }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const totalTasks = useMemo(
    () => columns.reduce((total, column) => total + column.tasks.length, 0),
    [columns],
  )

  function handleDragStart(event: DragStartEvent) {
    const task = columns
      .flatMap((column) => column.tasks)
      .find((item) => item.id === event.active.id)

    dragStartColumns.current = columns
    setActiveTask(task ?? null)
  }

  function handleDragEnd(event: DragEndEvent) {
    setActiveTask(null)
    dragStartColumns.current = null

    if (!event.over) return

    setColumns((current) =>
      moveTask(current, String(event.active.id), String(event.over?.id)),
    )
  }

  function handleDragCancel(_event: DragCancelEvent) {
    if (dragStartColumns.current) setColumns(dragStartColumns.current)
    dragStartColumns.current = null
    setActiveTask(null)
  }

  function handleRenameColumn(columnId: string, nextTitle: string) {
    setColumns((current) =>
      current.map((column) =>
        column.id === columnId ? { ...column, title: nextTitle } : column,
      ),
    )
  }

  function handleSaveTask(title: string, details: string) {
    if (!taskDialog) return

    setColumns((current) =>
      current.map((column) => {
        if (column.id !== taskDialog.columnId) return column

        if (taskDialog.mode === 'add') {
          return { ...column, tasks: [...column.tasks, createTask(title, details)] }
        }

        return {
          ...column,
          tasks: column.tasks.map((task) =>
            task.id === taskDialog.task.id ? { ...task, title, details } : task,
          ),
        }
      }),
    )
    setTaskDialog(null)
  }

  function handleDeleteTask() {
    if (!taskToDelete) return

    setColumns((current) =>
      current.map((column) =>
        column.id === taskToDelete.columnId
          ? {
              ...column,
              tasks: column.tasks.filter(
                (task) => task.id !== taskToDelete.task.id,
              ),
            }
          : column,
      ),
    )
    setTaskToDelete(null)
  }

  function handleMoveTask(targetColumnId: string) {
    if (!taskToMove || targetColumnId === taskToMove.columnId) return

    setColumns((current) => moveTask(current, taskToMove.task.id, targetColumnId))
    setTaskToMove(null)
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#main-content" aria-label="Family Board home">
          <span className="brand-mark" aria-hidden="true">
            <House size={20} strokeWidth={2.3} />
          </span>
          <span>Family Board</span>
        </a>
      </header>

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

        <div className="board-scroller" aria-label="Family task board">
          <DndContext
            sensors={sensors}
            collisionDetection={closestCorners}
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
            onDragCancel={handleDragCancel}
          >
            <div className="board">
              {columns.map((column, index) => (
                <KanbanColumn
                  key={column.id}
                  column={column}
                  columnIndex={index}
                  allColumnNames={columns.map((item) => item.title)}
                  onRename={(title) => handleRenameColumn(column.id, title)}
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
          columns={columns}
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

interface KanbanColumnProps {
  column: BoardColumn
  columnIndex: number
  allColumnNames: string[]
  onRename: (title: string) => void
  onAddTask: () => void
  onMoveTask: (task: BoardTask) => void
  onEditTask: (task: BoardTask) => void
  onDeleteTask: (task: BoardTask) => void
}

function KanbanColumn({
  column,
  columnIndex,
  allColumnNames,
  onRename,
  onAddTask,
  onMoveTask,
  onEditTask,
  onDeleteTask,
}: KanbanColumnProps) {
  const { setNodeRef, isOver, over } = useDroppable({
    id: column.id,
    data: { type: 'column', columnId: column.id },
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
          title={column.title}
          allColumnNames={allColumnNames}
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
              columnTitle={column.title}
              onMove={() => onMoveTask(task)}
              onEdit={() => onEditTask(task)}
              onDelete={() => onDeleteTask(task)}
            />
          ))}
        </div>
      </SortableContext>

      <button className="add-task-button" type="button" onClick={onAddTask}>
        <Plus size={18} aria-hidden="true" />
        Add task
        <span className="sr-only"> to {column.title}</span>
      </button>
    </section>
  )
}

interface EditableColumnTitleProps {
  id: string
  title: string
  allColumnNames: string[]
  onSave: (title: string) => void
}

function EditableColumnTitle({
  id,
  title,
  allColumnNames,
  onSave,
}: EditableColumnTitleProps) {
  const [isEditing, setIsEditing] = useState(false)
  const [value, setValue] = useState(title)
  const [error, setError] = useState('')

  function cancel() {
    setValue(title)
    setError('')
    setIsEditing(false)
  }

  function save() {
    const nextTitle = value.trim()
    if (!nextTitle) {
      setError('Column name is required.')
      return
    }

    const isDuplicate = allColumnNames.some(
      (name) =>
        name.toLocaleLowerCase() === nextTitle.toLocaleLowerCase() &&
        name.toLocaleLowerCase() !== title.toLocaleLowerCase(),
    )
    if (isDuplicate) {
      setError('Column names must be unique.')
      return
    }

    onSave(nextTitle)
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
          maxLength={COLUMN_NAME_MAX_LENGTH}
          value={value}
          onChange={(event) => {
            setValue(event.target.value)
            setError('')
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') save()
            if (event.key === 'Escape') cancel()
          }}
        />
        <button type="button" onClick={save} aria-label="Save column name">
          <Check size={17} />
        </button>
        <button type="button" onClick={cancel} aria-label="Cancel renaming">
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

interface SortableTaskProps {
  task: BoardTask
  columnTitle: string
  onMove: () => void
  onEdit: () => void
  onDelete: () => void
}

function SortableTask({
  task,
  columnTitle,
  onMove,
  onEdit,
  onDelete,
}: SortableTaskProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: task.id, data: { type: 'task' } })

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
        <button type="button" onClick={onMove} aria-label={`Move ${task.title}`}>
          <ArrowRight size={16} aria-hidden="true" />
          Move
        </button>
        <button type="button" onClick={onEdit} aria-label={`Edit ${task.title}`}>
          <Pencil size={15} aria-hidden="true" />
          Edit
        </button>
        <button
          className="delete-task-button"
          type="button"
          onClick={onDelete}
          aria-label={`Delete ${task.title}`}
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

interface TaskDialogProps {
  state: TaskDialogState
  onClose: () => void
  onSave: (title: string, details: string) => void
}

function TaskDialog({ state, onClose, onSave }: TaskDialogProps) {
  const [title, setTitle] = useState(state.mode === 'edit' ? state.task.title : '')
  const [details, setDetails] = useState(
    state.mode === 'edit' ? state.task.details : '',
  )
  const [titleError, setTitleError] = useState('')
  const titleInputRef = useRef<HTMLInputElement>(null)

  function submit(event: React.FormEvent) {
    event.preventDefault()
    const nextTitle = title.trim()
    if (!nextTitle) {
      setTitleError('A title is required.')
      titleInputRef.current?.focus()
      return
    }

    onSave(nextTitle, details.trim())
  }

  return (
    <div className="dialog-backdrop" onMouseDown={onClose}>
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
          <button className="icon-button" type="button" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>

        <form onSubmit={submit} noValidate>
          <label htmlFor="task-title">What needs doing?</label>
          <input
            ref={titleInputRef}
            id="task-title"
            autoFocus
            maxLength={TASK_TITLE_MAX_LENGTH}
            value={title}
            aria-invalid={Boolean(titleError)}
            aria-describedby={titleError ? 'task-title-error' : 'task-title-hint'}
            onChange={(event) => {
              setTitle(event.target.value)
              setTitleError('')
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
            <span>{title.length}/{TASK_TITLE_MAX_LENGTH}</span>
          </div>

          <label htmlFor="task-details">Helpful details</label>
          <textarea
            id="task-details"
            maxLength={TASK_DETAILS_MAX_LENGTH}
            rows={5}
            value={details}
            placeholder="Add a helpful reminder or a few simple steps"
            onChange={(event) => setDetails(event.target.value)}
          />
          <div className="field-meta details-meta">
            <span>Optional</span>
            <span>{details.length}/{TASK_DETAILS_MAX_LENGTH}</span>
          </div>

          <div className="dialog-actions">
            <button className="secondary-button" type="button" onClick={onClose}>
              Cancel
            </button>
            <button className="primary-button" type="submit">
              {state.mode === 'add' ? 'Add task' : 'Save changes'}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}

interface MoveTaskDialogProps {
  currentColumnId: string
  task: BoardTask
  columns: BoardColumn[]
  onClose: () => void
  onMove: (columnId: string) => void
}

function MoveTaskDialog({
  currentColumnId,
  task,
  columns,
  onClose,
  onMove,
}: MoveTaskDialogProps) {
  const availableColumns = columns.filter((column) => column.id !== currentColumnId)
  const [targetColumnId, setTargetColumnId] = useState(availableColumns[0]?.id ?? '')

  function submit(event: React.FormEvent) {
    event.preventDefault()
    if (targetColumnId) onMove(targetColumnId)
  }

  return (
    <div className="dialog-backdrop" onMouseDown={onClose}>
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
          <button className="icon-button" type="button" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>

        <p className="move-task-name">Where should <strong>{task.title}</strong> go?</p>
        <form onSubmit={submit}>
          <label htmlFor="target-column">New column</label>
          <select
            id="target-column"
            value={targetColumnId}
            onChange={(event) => setTargetColumnId(event.target.value)}
          >
            {availableColumns.map((column) => (
              <option key={column.id} value={column.id}>
                {column.title}
              </option>
            ))}
          </select>
          <div className="dialog-actions">
            <button className="secondary-button" type="button" onClick={onClose}>
              Cancel
            </button>
            <button className="primary-button" type="submit">
              Move task
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}

interface ConfirmDialogProps {
  taskTitle: string
  onCancel: () => void
  onConfirm: () => void
}

function ConfirmDialog({ taskTitle, onCancel, onConfirm }: ConfirmDialogProps) {
  return (
    <div className="dialog-backdrop" onMouseDown={onCancel}>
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
          <strong>{taskTitle}</strong> will be removed from the family board. This cannot be
          undone.
        </p>
        <div className="dialog-actions">
          <button className="secondary-button" type="button" onClick={onCancel} autoFocus>
            Keep task
          </button>
          <button className="danger-button" type="button" onClick={onConfirm}>
            Delete task
          </button>
        </div>
      </section>
    </div>
  )
}

export default App
