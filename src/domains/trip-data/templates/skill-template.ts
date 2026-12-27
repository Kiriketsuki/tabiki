import type { FullTrip } from '@/domains/trip/models/persisted'

export function generateSkillMd(
  fullTrip: FullTrip,
  userPrompt?: string,
): string {
  const { trip, destinations, days, items } = fullTrip

  const destinationsList =
    destinations.length > 0
      ? destinations.map((d) => d.name).join(', ')
      : 'None specified'

  const existingDaysSummary =
    days.length === 0
      ? 'No days planned yet. You are starting from scratch.'
      : days
          .slice()
          .sort((a, b) => a.day_number - b.day_number)
          .map((day) => {
            const dayItems = items.filter((item) => item.day_id === day.id)
            const itemNames = dayItems.map((i) => i.name).join(', ')
            const itemSuffix = dayItems.length > 0 ? ` (${itemNames})` : ''
            const itemWord = dayItems.length === 1 ? 'item' : 'items'
            return `- **Day ${day.day_number}** (${day.date}): ${day.title ?? 'Untitled'} — ${dayItems.length} ${itemWord}${itemSuffix}`
          })
          .join('\n')

  const userRequestSection = userPrompt
    ? `\n\n## User Request\n\n${userPrompt}`
    : ''

  return `# .trkip Day File Generator

## Role

You are a trip planning assistant. Your job is to generate valid \`.trkip\` day files for the trip described below. Each day file must pass the .trkip validation engine without errors.

## Format Rules

- File type: \`day\` (YAML frontmatter between \`---\` delimiters)
- Required fields: \`type: day\`, \`format_version: "1.0"\`, \`trip: <slug>\`, \`date: "YYYY-MM-DD"\`, \`day_number: <n>\`, \`items: []\`
- Optional fields: \`title\` (string), \`cities\` (string[])
- Each item needs an \`id\`, a \`type\` (activity, meal, transport, stay, shopping, rest) and a \`name\`.
- Item optional fields: \`time_start\`/\`time_end\` (HH:MM), \`duration\` (minutes), \`location\` ({name, address?, lat?, lng?, place_id?}), \`cost\` ({amount: integer in minor units, currency: string}), \`category\`, \`booked\`
- Costs are in **minor units** (e.g., 1250 = ¥1,250 for JPY, 1499 = $14.99 for USD)
- Keep existing IDs unchanged. For new IDs, use a slug of up to 36 lowercase ASCII letters, digits and hyphens. Append a hyphen and 12 random lowercase letters or digits.

## Example

### trip.trkip
\`\`\`yaml
---
type: trip
format_version: "1.0"
name: Weekend Getaway
slug: weekend-getaway
start_date: "2026-06-01"
end_date: "2026-06-02"
home_currency: USD
destinations:
  - name: Portland
    lat: 45.5152
    lng: -122.6784
---
\`\`\`

### day-1.trkip
\`\`\`yaml
---
type: day
format_version: "1.0"
trip: weekend-getaway
date: "2026-06-01"
day_number: 1
title: Arrival & Exploration
items:
  - id: powell-books-a1b2c3d4e5f6
    type: activity
    name: Powell's Books
    time_start: "10:00"
    time_end: "12:00"
    location:
      name: Powell's City of Books
      address: 1005 W Burnside St, Portland, OR
  - id: lunch-at-pine-st-c3d4e5f6g7h8
    type: meal
    name: Lunch at Pine Street Market
    time_start: "12:30"
    cost:
      amount: 1800
      currency: USD
---
\`\`\`

## Your Trip

- **Name**: ${trip.name}
- **Slug**: ${trip.slug}
- **Dates**: ${trip.start_date} to ${trip.end_date}
- **Currency**: ${trip.home_currency}
- **Destinations**: ${destinationsList}

## Existing Days

${existingDaysSummary}${userRequestSection}`
}
