import { useState } from 'react'
import { useDroppable } from '@dnd-kit/core'
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
  ArrowRight,
  Check,
  CircleCheckBig,
  ClipboardList,
  Eye,
  GripVertical,
  Pencil,
  PlayCircle,
  Plus,
  Trash2,
  X,
} from 'lucide-react'
import {
  COLUMN_NAME_MAX_LENGTH,
  canonicalText,
  countCodePoints,
  type BoardColumn,
  type BoardTask,
} from './board'

const columnIcons = [ClipboardList, PlayCircle, Eye, CircleCheckBig]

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

export function KanbanColumn({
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

  function startEditing() {
    // Seed from the current prop rather than from mount-time state: a rename
    // made in another browser arrives over the live-update stream, and a stale
    // value here would silently revert it on save.
    setValue(title)
    setError('')
    setIsEditing(true)
  }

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
        onClick={startEditing}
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

export function TaskPreview({ task }: { task: BoardTask }) {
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
