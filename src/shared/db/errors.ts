export class ExtraFieldsError extends Error {
  constructor(entityType: string, actualBytes: number) {
    super(
      `extra_fields for ${entityType} exceeds 4096 bytes (got ${actualBytes})`,
    )
    this.name = 'ExtraFieldsError'
  }
}
