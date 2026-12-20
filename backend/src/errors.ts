export class ApiError extends Error {
  constructor(readonly statusCode: number, readonly code: string, message: string) {
    super(message)
    this.name = 'ApiError'
  }
}

export function fail(status: number, code: string, message: string): never {
  throw new ApiError(status, code, message)
}

