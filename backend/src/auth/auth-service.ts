import type Database from "better-sqlite3"

import { verifiedAccessCodeHash } from "./access-code.js"
import {
  createSession,
  deleteOtherSessions,
  deleteSession,
  deleteSessionById,
  listSessions,
  sessionIsValid,
  type CreatedSession,
  type SessionSummary,
} from "./session.js"
import { UNKNOWN_DEVICE_LABEL } from "./device-label.js"

export function createSessionIfAccessCodeUnchanged(
  sqlite: Database.Database,
  observedHash: string,
  deviceLabel: string = UNKNOWN_DEVICE_LABEL,
): CreatedSession | undefined {
  const createIfCodeIsCurrent = sqlite.transaction(() => {
    const current = sqlite
      .prepare("SELECT hash FROM access_codes WHERE id = 1")
      .get() as { hash: string } | undefined
    if (current?.hash !== observedHash) return undefined
    return createSession(sqlite, Date.now(), deviceLabel)
  })
  return createIfCodeIsCurrent.immediate()
}

export class AuthService {
  constructor(private readonly sqlite: Database.Database) {}

  async signIn(
    accessCode: string,
    deviceLabel: string = UNKNOWN_DEVICE_LABEL,
  ): Promise<CreatedSession | undefined> {
    const observedHash = await verifiedAccessCodeHash(this.sqlite, accessCode)
    if (observedHash === undefined) return undefined
    return createSessionIfAccessCodeUnchanged(this.sqlite, observedHash, deviceLabel)
  }

  sessionIsValid(token: string | undefined): boolean {
    return sessionIsValid(this.sqlite, token)
  }

  signOut(token: string | undefined): void {
    deleteSession(this.sqlite, token)
  }

  listSessions(currentToken: string | undefined): SessionSummary[] {
    return listSessions(this.sqlite, currentToken)
  }

  revokeSession(sessionId: string): boolean {
    return deleteSessionById(this.sqlite, sessionId)
  }

  signOutOtherDevices(currentToken: string | undefined): number {
    return deleteOtherSessions(this.sqlite, currentToken)
  }
}
