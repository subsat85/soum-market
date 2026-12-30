/** A problem the user can understand and fix. The message is shown as is. */
export class AppError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AppError'
  }
}

export function errorMessage(e: unknown): string {
  if (e instanceof AppError) return e.message
  const name = (e as { name?: string } | null)?.name
  if (name === 'QuotaExceededError') return 'مساحة التخزين على الجهاز ممتلئة، ولم تُحفظ العملية. فرّغ مساحة ثم أعد المحاولة.'
  console.error(e)
  return 'تعذّر إتمام العملية، ولم يتغيّر أي سجل. أعد المحاولة.'
}
