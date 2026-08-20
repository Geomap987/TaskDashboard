import { recoverAccessCode } from "../auth/access-code.js"
import { loadDatabasePath } from "../config.js"
import { initializeDatabase } from "../database/database.js"
import { createInteractivePrompts } from "./interactive-prompts.js"

if (process.argv.length > 2) {
  throw new Error("This command does not accept access codes or other arguments")
}

const database = initializeDatabase({ databasePath: loadDatabasePath() })
const prompts = createInteractivePrompts()

try {
  const confirmation = await prompts.visible(
    'Type "RESET ACCESS CODE" to confirm deployment-shell recovery: ',
  )
  if (confirmation !== "RESET ACCESS CODE") {
    throw new Error("Recovery was not confirmed; no changes were made")
  }

  const newCode = await prompts.hidden("New access code: ")
  const repeatedCode = await prompts.hidden("Confirm new access code: ")
  if (newCode !== repeatedCode) {
    throw new Error("The new access-code entries do not match; no changes were made")
  }

  await recoverAccessCode(database.sqlite, newCode)
  process.stdout.write("Access code recovered. All existing sessions were invalidated.\n")
} finally {
  prompts.close()
  database.close()
}
