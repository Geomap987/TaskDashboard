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
  Check,
  CirclePlus,
  GripVertical,
  LayoutDashboard,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react'
import {
  CARD_DETAILS_MAX_LENGTH,
  CARD_TITLE_MAX_LENGTH,
  COLUMN_NAME_MAX_LENGTH,
  createCard,
  initialColumns,
  moveCard,
  type BoardCard,
  type BoardColumn,
} from './board'
import './App.css'

type CardDialogState =
  | { mode: 'add'; columnId: string }
  | { mode: 'edit'; columnId: string; card: BoardCard }

function App() {
  const [columns, setColumns] = useState<BoardColumn[]>(initialColumns)
  const [activeCard, setActiveCard] = useState<BoardCard | null>(null)
  const [cardDialog, setCardDialog] = useState<CardDialogState | null>(null)
  const [cardToDelete, setCardToDelete] = useState<{
    columnId: string
    card: BoardCard
  } | null>(null)
  const dragStartColumns = useRef<BoardColumn[] | null>(null)

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 150, tolerance: 8 },
    }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const totalCards = useMemo(
    () => columns.reduce((total, column) => total + column.cards.length, 0),
    [columns],
  )

  function handleDragStart(event: DragStartEvent) {
    const card = columns
      .flatMap((column) => column.cards)
      .find((item) => item.id === event.active.id)

    dragStartColumns.current = columns
    setActiveCard(card ?? null)
  }

  function handleDragEnd(event: DragEndEvent) {
    setActiveCard(null)
    dragStartColumns.current = null

    if (!event.over) return

    setColumns((current) =>
      moveCard(current, String(event.active.id), String(event.over?.id)),
    )
  }

  function handleDragCancel(_event: DragCancelEvent) {
    if (dragStartColumns.current) setColumns(dragStartColumns.current)
    dragStartColumns.current = null
    setActiveCard(null)
  }

  function handleRenameColumn(columnId: string, nextTitle: string) {
    setColumns((current) =>
      current.map((column) =>
        column.id === columnId ? { ...column, title: nextTitle } : column,
      ),
    )
  }

  function handleSaveCard(title: string, details: string) {
    if (!cardDialog) return

    setColumns((current) =>
      current.map((column) => {
        if (column.id !== cardDialog.columnId) return column

        if (cardDialog.mode === 'add') {
          return { ...column, cards: [...column.cards, createCard(title, details)] }
        }

        return {
          ...column,
          cards: column.cards.map((card) =>
            card.id === cardDialog.card.id ? { ...card, title, details } : card,
          ),
        }
      }),
    )
    setCardDialog(null)
  }

  function handleDeleteCard() {
    if (!cardToDelete) return

    setColumns((current) =>
      current.map((column) =>
        column.id === cardToDelete.columnId
          ? {
              ...column,
              cards: column.cards.filter(
                (card) => card.id !== cardToDelete.card.id,
              ),
            }
          : column,
      ),
    )
    setCardToDelete(null)
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#main-content" aria-label="TaskDashboard home">
          <span className="brand-mark" aria-hidden="true">
            <LayoutDashboard size={18} strokeWidth={2.4} />
          </span>
          <span>TaskDashboard</span>
        </a>
        <div className="workspace-chip">
          <span className="status-dot" aria-hidden="true" />
          Local workspace
        </div>
      </header>

      <main id="main-content">
        <section className="page-heading" aria-labelledby="board-title">
          <div>
            <p className="eyebrow">Project board</p>
            <h1 id="board-title">Product launch</h1>
            <p className="page-description">
              Keep the team focused and move work forward.
            </p>
          </div>
          <div className="board-summary" aria-label={`${totalCards} cards in total`}>
            <span>{totalCards}</span>
            <span>{totalCards === 1 ? 'card' : 'cards'}</span>
          </div>
        </section>

        <div className="board-scroller" aria-label="Kanban board">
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
                  onAddCard={() =>
                    setCardDialog({ mode: 'add', columnId: column.id })
                  }
                  onEditCard={(card) =>
                    setCardDialog({ mode: 'edit', columnId: column.id, card })
                  }
                  onDeleteCard={(card) =>
                    setCardToDelete({ columnId: column.id, card })
                  }
                />
              ))}
            </div>

            <DragOverlay dropAnimation={null}>
              {activeCard ? <CardPreview card={activeCard} /> : null}
            </DragOverlay>
          </DndContext>
        </div>
      </main>

      {cardDialog ? (
        <CardDialog
          state={cardDialog}
          onClose={() => setCardDialog(null)}
          onSave={handleSaveCard}
        />
      ) : null}

      {cardToDelete ? (
        <ConfirmDialog
          cardTitle={cardToDelete.card.title}
          onCancel={() => setCardToDelete(null)}
          onConfirm={handleDeleteCard}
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
  onAddCard: () => void
  onEditCard: (card: BoardCard) => void
  onDeleteCard: (card: BoardCard) => void
}

function KanbanColumn({
  column,
  columnIndex,
  allColumnNames,
  onRename,
  onAddCard,
  onEditCard,
  onDeleteCard,
}: KanbanColumnProps) {
  const { setNodeRef, isOver, over } = useDroppable({
    id: column.id,
    data: { type: 'column', columnId: column.id },
  })
  const isColumnOver =
    isOver || column.cards.some((card) => card.id === over?.id)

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
        <EditableColumnTitle
          id={`${column.id}-heading`}
          title={column.title}
          allColumnNames={allColumnNames}
          onSave={onRename}
        />
        <span className="card-count" aria-label={`${column.cards.length} cards`}>
          {column.cards.length}
        </span>
      </div>

      <SortableContext
        items={column.cards.map((card) => card.id)}
        strategy={verticalListSortingStrategy}
      >
        <div className="card-list" data-column-id={column.id}>
          {column.cards.length === 0 ? (
            <div className="empty-column">Drop a card here</div>
          ) : null}
          {column.cards.map((card) => (
            <SortableCard
              key={card.id}
              card={card}
              columnTitle={column.title}
              onEdit={() => onEditCard(card)}
              onDelete={() => onDeleteCard(card)}
            />
          ))}
        </div>
      </SortableContext>

      <button className="add-card-button" type="button" onClick={onAddCard}>
        <Plus size={17} aria-hidden="true" />
        Add card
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
        <Pencil size={13} aria-hidden="true" />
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
          <Check size={15} />
        </button>
        <button type="button" onClick={cancel} aria-label="Cancel renaming">
          <X size={15} />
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

interface SortableCardProps {
  card: BoardCard
  columnTitle: string
  onEdit: () => void
  onDelete: () => void
}

function SortableCard({
  card,
  columnTitle,
  onEdit,
  onDelete,
}: SortableCardProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: card.id, data: { type: 'card' } })

  return (
    <article
      ref={setNodeRef}
      className={`task-card${isDragging ? ' is-dragging' : ''}`}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      data-testid={`card-${card.id}`}
      data-column={columnTitle}
    >
      <div className="card-topline">
        <button
          className="drag-handle"
          type="button"
          aria-label={`Move ${card.title}`}
          {...attributes}
          {...listeners}
        >
          <GripVertical size={17} aria-hidden="true" />
        </button>
        <div className="card-actions">
          <button type="button" onClick={onEdit} aria-label={`Edit ${card.title}`}>
            <Pencil size={15} aria-hidden="true" />
          </button>
          <button
            className="delete-card-button"
            type="button"
            onClick={onDelete}
            aria-label={`Delete ${card.title}`}
          >
            <Trash2 size={15} aria-hidden="true" />
          </button>
        </div>
      </div>
      <h3>{card.title}</h3>
      {card.details ? <p>{card.details}</p> : <p className="no-details">No details</p>}
    </article>
  )
}

function CardPreview({ card }: { card: BoardCard }) {
  return (
    <div className="task-card card-preview" aria-hidden="true">
      <div className="card-topline">
        <GripVertical size={17} />
      </div>
      <h3>{card.title}</h3>
      {card.details ? <p>{card.details}</p> : null}
    </div>
  )
}

interface CardDialogProps {
  state: CardDialogState
  onClose: () => void
  onSave: (title: string, details: string) => void
}

function CardDialog({ state, onClose, onSave }: CardDialogProps) {
  const [title, setTitle] = useState(state.mode === 'edit' ? state.card.title : '')
  const [details, setDetails] = useState(
    state.mode === 'edit' ? state.card.details : '',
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
        aria-labelledby="card-dialog-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="dialog-header">
          <div>
            <span className="dialog-icon" aria-hidden="true">
              {state.mode === 'add' ? <CirclePlus size={18} /> : <Pencil size={18} />}
            </span>
            <div>
              <p className="eyebrow">Card details</p>
              <h2 id="card-dialog-title">
                {state.mode === 'add' ? 'Create a card' : 'Edit card'}
              </h2>
            </div>
          </div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="Close">
            <X size={19} />
          </button>
        </div>

        <form onSubmit={submit} noValidate>
          <label htmlFor="card-title">Title</label>
          <input
            ref={titleInputRef}
            id="card-title"
            autoFocus
            maxLength={CARD_TITLE_MAX_LENGTH}
            value={title}
            aria-invalid={Boolean(titleError)}
            aria-describedby={titleError ? 'card-title-error' : 'card-title-hint'}
            onChange={(event) => {
              setTitle(event.target.value)
              setTitleError('')
            }}
          />
          <div className="field-meta">
            {titleError ? (
              <span className="field-error" id="card-title-error" role="alert">
                {titleError}
              </span>
            ) : (
              <span id="card-title-hint">Required</span>
            )}
            <span>{title.length}/{CARD_TITLE_MAX_LENGTH}</span>
          </div>

          <label htmlFor="card-details">Details</label>
          <textarea
            id="card-details"
            maxLength={CARD_DETAILS_MAX_LENGTH}
            rows={5}
            value={details}
            placeholder="Add context, next steps, or notes"
            onChange={(event) => setDetails(event.target.value)}
          />
          <div className="field-meta details-meta">
            <span>Optional</span>
            <span>{details.length}/{CARD_DETAILS_MAX_LENGTH}</span>
          </div>

          <div className="dialog-actions">
            <button className="secondary-button" type="button" onClick={onClose}>
              Cancel
            </button>
            <button className="primary-button" type="submit">
              {state.mode === 'add' ? 'Create card' : 'Save changes'}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}

interface ConfirmDialogProps {
  cardTitle: string
  onCancel: () => void
  onConfirm: () => void
}

function ConfirmDialog({ cardTitle, onCancel, onConfirm }: ConfirmDialogProps) {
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
          <Trash2 size={21} />
        </span>
        <h2 id="confirm-dialog-title">Delete this card?</h2>
        <p id="confirm-dialog-description">
          <strong>{cardTitle}</strong> will be removed from the board. This action cannot be
          undone.
        </p>
        <div className="dialog-actions">
          <button className="secondary-button" type="button" onClick={onCancel} autoFocus>
            Keep card
          </button>
          <button className="danger-button" type="button" onClick={onConfirm}>
            Delete card
          </button>
        </div>
      </section>
    </div>
  )
}

export default App
