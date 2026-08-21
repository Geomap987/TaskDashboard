import { verifyDatabaseBackup } from "../database/backup.js"

if (process.argv.length !== 3) {
  throw new Error("Usage: db:verify[:prod] -- <database backup path>")
}

const databasePath = process.argv[2]
if (databasePath === undefined) {
  throw new Error("A database backup path is required")
}

const verifiedPath = verifyDatabaseBackup(databasePath)
process.stdout.write(`Database backup passed integrity validation: ${verifiedPath}\n`)
