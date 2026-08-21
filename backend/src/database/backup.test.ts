import { copyFileSync, existsSync, mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterEach, describe, expect, it } from "vitest"

import { initializeAccessCode } from "../auth/access-code.js"
import { createVerifiedDatabaseBackup, verifyDatabaseBackup } from "./backup.js"
import { initializeDatabase } from "./database.js"

const temporaryDirectories: string[] = []

function createTemporaryDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), "family-board-backup-"))
  temporaryDirectories.push(directory)
  return directory
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true })
  }
})

describe("SQLite backup and restore", () => {
  it("creates a verified snapshot that can initialize as a disposable restored database", async () => {
    const directory = createTemporaryDirectory()
    const sourcePath = join(directory, "source.sqlite")
    const backupPath = join(directory, "backups", "snapshot.sqlite")
    const restoredPath = join(directory, "restored.sqlite")
    const source = initializeDatabase({
      databasePath: sourcePath,
      now: 1_700_000_000_000,
    })
    await initializeAccessCode(
      source.sqlite,
      "family backup code",
      1_700_000_000_000,
    )
    source.sqlite
      .prepare("UPDATE tasks SET title = ?, updated_at = ? WHERE id = ?")
      .run("Pack our picnic", 1_700_000_000_001, "task-feed-cat")

    await expect(createVerifiedDatabaseBackup(sourcePath, backupPath)).resolves.toBe(
      backupPath,
    )
    expect(existsSync(backupPath)).toBe(true)

    source.sqlite
      .prepare("UPDATE tasks SET title = ?, updated_at = ? WHERE id = ?")
      .run("Changed after backup", 1_700_000_000_002, "task-feed-cat")
    source.close()

    copyFileSync(backupPath, restoredPath)
    expect(verifyDatabaseBackup(restoredPath)).toBe(restoredPath)
    const restored = initializeDatabase({ databasePath: restoredPath })
    try {
      expect(
        restored.sqlite
          .prepare("SELECT title FROM tasks WHERE id = ?")
          .get("task-feed-cat"),
      ).toEqual({ title: "Pack our picnic" })
    } finally {
      restored.close()
    }
  })

  it("does not overwrite an existing destination", async () => {
    const directory = createTemporaryDirectory()
    const sourcePath = join(directory, "source.sqlite")
    const source = initializeDatabase({ databasePath: sourcePath })
    source.close()

    await expect(
      createVerifiedDatabaseBackup(sourcePath, sourcePath),
    ).rejects.toThrow("must differ")
  })
})
