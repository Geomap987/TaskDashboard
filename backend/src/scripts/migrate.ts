import { loadConfig } from "../config.js"
import { initializeDatabase } from "../database/database.js"

const config = loadConfig()
const database = initializeDatabase({ databasePath: config.databasePath })
database.close()

process.stdout.write(`Database is migrated and ready at ${database.path}\n`)
