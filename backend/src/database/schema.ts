import { relations, sql } from "drizzle-orm"
import {
  blob,
  check,
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core"

export const appMetadata = sqliteTable(
  "app_metadata",
  {
    id: integer("id").primaryKey(),
    initializedAt: integer("initialized_at").notNull(),
  },
  (table) => [
    check("app_metadata_singleton_check", sql`${table.id} = 1`),
    check("app_metadata_initialized_at_check", sql`${table.initializedAt} > 0`),
  ],
)

export const boards = sqliteTable(
  "boards",
  {
    id: integer("id").primaryKey(),
    version: integer("version").notNull().default(1),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    check("boards_singleton_check", sql`${table.id} = 1`),
    check("boards_version_check", sql`${table.version} >= 1`),
    check("boards_created_at_check", sql`${table.createdAt} > 0`),
    check("boards_updated_at_check", sql`${table.updatedAt} > 0`),
    check("boards_timestamp_order_check", sql`${table.updatedAt} >= ${table.createdAt}`),
  ],
)

export const boardColumns = sqliteTable(
  "board_columns",
  {
    id: text("id").primaryKey(),
    boardId: integer("board_id")
      .notNull()
      .default(1)
      .references(() => boards.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    position: integer("position").notNull(),
  },
  (table) => [
    check("board_columns_id_length_check", sql`length(${table.id}) BETWEEN 1 AND 100`),
    check("board_columns_id_nul_check", sql`instr(${table.id}, char(0)) = 0`),
    check("board_columns_board_check", sql`${table.boardId} = 1`),
    check("board_columns_name_length_check", sql`length(${table.name}) BETWEEN 1 AND 30`),
    check("board_columns_name_nul_check", sql`instr(${table.name}, char(0)) = 0`),
    check("board_columns_name_trim_check", sql`${table.name} = trim(${table.name})`),
    check("board_columns_position_check", sql`${table.position} BETWEEN 0 AND 3`),
    uniqueIndex("board_columns_board_name_unique").on(
      table.boardId,
      sql`${table.name} COLLATE NOCASE`,
    ),
    uniqueIndex("board_columns_board_position_unique").on(table.boardId, table.position),
  ],
)

export const tasks = sqliteTable(
  "tasks",
  {
    id: text("id").primaryKey(),
    columnId: text("column_id")
      .notNull()
      .references(() => boardColumns.id, { onDelete: "restrict" }),
    title: text("title").notNull(),
    details: text("details").notNull().default(""),
    position: integer("position").notNull(),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    check("tasks_id_length_check", sql`length(${table.id}) BETWEEN 1 AND 100`),
    check("tasks_id_nul_check", sql`instr(${table.id}, char(0)) = 0`),
    check("tasks_title_length_check", sql`length(${table.title}) BETWEEN 1 AND 80`),
    check("tasks_title_nul_check", sql`instr(${table.title}, char(0)) = 0`),
    check("tasks_title_trim_check", sql`${table.title} = trim(${table.title})`),
    check("tasks_details_length_check", sql`length(${table.details}) <= 600`),
    check("tasks_details_nul_check", sql`instr(${table.details}, char(0)) = 0`),
    check("tasks_details_trim_check", sql`${table.details} = trim(${table.details})`),
    check("tasks_position_check", sql`${table.position} >= 0`),
    check("tasks_created_at_check", sql`${table.createdAt} > 0`),
    check("tasks_updated_at_check", sql`${table.updatedAt} > 0`),
    check("tasks_timestamp_order_check", sql`${table.updatedAt} >= ${table.createdAt}`),
    uniqueIndex("tasks_column_position_unique").on(table.columnId, table.position),
  ],
)

export const accessCodes = sqliteTable(
  "access_codes",
  {
    id: integer("id").primaryKey(),
    hash: text("hash").notNull(),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    check("access_codes_singleton_check", sql`${table.id} = 1`),
    check("access_codes_hash_length_check", sql`length(${table.hash}) BETWEEN 1 AND 255`),
    check("access_codes_hash_nul_check", sql`instr(${table.hash}, char(0)) = 0`),
    check("access_codes_created_at_check", sql`${table.createdAt} > 0`),
    check("access_codes_updated_at_check", sql`${table.updatedAt} > 0`),
    check("access_codes_timestamp_order_check", sql`${table.updatedAt} >= ${table.createdAt}`),
  ],
)

export const sessions = sqliteTable(
  "sessions",
  {
    tokenHash: blob("token_hash", { mode: "buffer" }).primaryKey(),
    createdAt: integer("created_at").notNull(),
    expiresAt: integer("expires_at").notNull(),
    deviceLabel: text("device_label").notNull().default("Unknown device"),
    lastSeenAt: integer("last_seen_at").notNull().default(0),
  },
  (table) => [
    check("sessions_token_hash_length_check", sql`length(${table.tokenHash}) = 32`),
    check("sessions_created_at_check", sql`${table.createdAt} > 0`),
    check("sessions_expiration_check", sql`${table.expiresAt} > ${table.createdAt}`),
    check(
      "sessions_device_label_check",
      sql`length(${table.deviceLabel}) BETWEEN 1 AND 80`,
    ),
    check("sessions_last_seen_at_check", sql`${table.lastSeenAt} >= 0`),
    index("sessions_expires_at_index").on(table.expiresAt),
  ],
)

export const boardsRelations = relations(boards, ({ many }) => ({
  columns: many(boardColumns),
}))

export const boardColumnsRelations = relations(boardColumns, ({ one, many }) => ({
  board: one(boards, {
    fields: [boardColumns.boardId],
    references: [boards.id],
  }),
  tasks: many(tasks),
}))

export const tasksRelations = relations(tasks, ({ one }) => ({
  column: one(boardColumns, {
    fields: [tasks.columnId],
    references: [boardColumns.id],
  }),
}))
