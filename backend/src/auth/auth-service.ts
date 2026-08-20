import type Database from "better-sqlite3"

import { verifiedAccessCodeHash } from "./access-code.js"
import {
  createSession,
  deleteSession,
  sessionIsValid,
  type CreatedSession,
} from "./session.js"

export function createSessionIfAccessCodeUnchanged(
  sqlite: Database.Database,
  observedHash: string,
): CreatedSession | undefined {
  const createIfCodeIsCurrent = sqlite.transaction(() => {
    const current = sqlite
      .prepare("SELECT hash FROM access_codes WHERE id = 1")
      .get() as { hash: string } | undefined
    if (current?.hash !== observedHash) return undefined
    return createSession(sqlite)
  })
  return createIfCodeIsCurrent.immediate()
}

export class AuthService {
  constructor(private readonly sqlite: Database.Database) {}

  async signIn(accessCode: string): Promise<CreatedSession | undefined> {
    const observedHash = await verifiedAccessCodeHash(this.sqlite, accessCode)
    if (observedHash === undefined) return undefined
    return createSessionIfAccessCodeUnchanged(this.sqlite, observedHash)
  }

  sessionIsValid(token: string | undefined): boolean {
    return sessionIsValid(this.sqlite, token)
  }

  signOut(token: string | undefined): void {
    deleteSession(this.sqlite, token)
  }
}
