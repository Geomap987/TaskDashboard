import { dirname, join } from "node:path"

import { loadDatabasePath } from "../config.js"
import { createVerifiedDatabaseBackup } from "../database/backup.js"

if (process.argv.length > 3) {
  throw new Error("Usage: db:backup[:prod] -- [destination path]")
}

const databasePath = loadDatabasePath()
const timestamp = new Date().toISOString().replaceAll(":", "-").replaceAll(".", "-")
const destinationPath =
  process.argv[2] ??
  join(dirname(databasePath), "backups", `family-board-${timestamp}.sqlite`)

const backupPath = await createVerifiedDatabaseBackup(databasePath, destinationPath)
process.stdout.write(`Verified database backup created at ${backupPath}\n`)
