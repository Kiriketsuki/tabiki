/** A currency such as the yen has no decimals. */
function decimalsOf(currency: string): number {
  try {
    const format = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
    })
    return format.resolvedOptions().maximumFractionDigits ?? 2
  } catch {
    // The text is not a currency code.
    return 2
  }
}

export function formatMoney(amount: number, currency: string): string {
  const digits = decimalsOf(currency)
  return `${currency} ${amount.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`
}
