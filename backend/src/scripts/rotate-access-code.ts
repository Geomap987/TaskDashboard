import { rotateAccessCode } from "../auth/access-code.js"
import { loadDatabasePath } from "../config.js"
import { initializeDatabase } from "../database/database.js"
import { createInteractivePrompts } from "./interactive-prompts.js"

if (process.argv.length > 2) {
  throw new Error("This command does not accept access codes or other arguments")
}

const database = initializeDatabase({ databasePath: loadDatabasePath() })
const prompts = createInteractivePrompts()

try {
  const currentCode = await prompts.hidden("Current access code: ")
  const newCode = await prompts.hidden("New access code: ")
  const confirmation = await prompts.hidden("Confirm new access code: ")
  if (newCode !== confirmation) {
    throw new Error("The new access-code entries do not match; no changes were made")
  }

  const rotated = await rotateAccessCode(database.sqlite, currentCode, newCode)
  if (!rotated) {
    throw new Error("The current access code is incorrect or changed; no changes were made")
  }
  process.stdout.write("Access code rotated. All existing sessions were invalidated.\n")
} finally {
  prompts.close()
  database.close()
}
