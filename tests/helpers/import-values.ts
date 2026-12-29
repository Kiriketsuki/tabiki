/** A trip file can give more than one code or price for a booking. */
export const twoCodes = (name: string, text: string) =>
  name === 'trip.trkip'
    ? text
        .replace('EXAMPLE1', '[ABC, DEF]')
        .replace('cost_amount: 240', 'cost_amount: [240, 300]')
    : text
