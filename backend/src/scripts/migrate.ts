import { loadDatabasePath } from "../config.js"
import { initializeDatabase } from "../database/database.js"

const database = initializeDatabase({ databasePath: loadDatabasePath() })
database.close()

process.stdout.write(`Database is migrated and ready at ${database.path}\n`)
