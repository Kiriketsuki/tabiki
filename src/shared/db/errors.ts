export class ExtraFieldsError extends Error {
  constructor(entityType: string, actualBytes: number, limitBytes: number) {
    super(
      `extra_fields for ${entityType} exceeds ${limitBytes} bytes (got ${actualBytes})`,
    )
    this.name = 'ExtraFieldsError'
  }
}
