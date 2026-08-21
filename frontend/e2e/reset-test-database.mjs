import { rmSync } from 'node:fs'
import { resolve } from 'node:path'

const databasePath = resolve('test-results/e2e.sqlite')
for (const path of [databasePath, `${databasePath}-wal`, `${databasePath}-shm`]) {
  rmSync(path, { force: true })
}
