export class BoardApiError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    public readonly publicMessage: string,
  ) {
    super(publicMessage)
    this.name = "BoardApiError"
  }
}

export function validationError(message: string): BoardApiError {
  return new BoardApiError(400, "VALIDATION_ERROR", message)
}

export function notFoundError(resource: "Column" | "Task"): BoardApiError {
  return new BoardApiError(404, "NOT_FOUND", `${resource} was not found.`)
}

export function versionConflictError(): BoardApiError {
  return new BoardApiError(
    409,
    "VERSION_CONFLICT",
    "The board changed. Reload it and try again.",
  )
}
