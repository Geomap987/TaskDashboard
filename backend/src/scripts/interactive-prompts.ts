import { Writable } from "node:stream"
import { createInterface, type Interface } from "node:readline/promises"

export interface InteractivePrompts {
  hidden: (label: string) => Promise<string>
  visible: (label: string) => Promise<string>
  close: () => void
}

export function createInteractivePrompts(): InteractivePrompts {
  let muted = false
  const output = new Writable({
    write(chunk, encoding, callback) {
      if (!muted) {
        process.stdout.write(chunk, encoding as BufferEncoding)
      }
      callback()
    },
  })
  const readline: Interface = createInterface({
    input: process.stdin,
    output,
    terminal: true,
  })

  return {
    async hidden(label: string) {
      process.stdout.write(label)
      muted = true
      try {
        return await readline.question("")
      } finally {
        muted = false
        process.stdout.write("\n")
      }
    },
    visible: (label: string) => readline.question(label),
    close: () => readline.close(),
  }
}
