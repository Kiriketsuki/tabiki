export function generateReadmeMd(tripName: string): string {
  return `# ${tripName} — AI Skill Package

This folder contains everything an AI assistant needs to generate valid \`.trkip\` day files for your trip.

## Quick Start

1. **For chat-based AI** (ChatGPT, Claude, etc.): Copy the clipboard version (flattened text) and paste it into your conversation.
2. **For file-based AI** (Claude Code, Cursor, Aider, etc.): Provide the \`skill.md\` file or the entire folder as context.

## Contents

| File | Purpose |
|------|---------|
| \`skill.md\` | Self-contained prompt — everything the AI needs in one file |
| \`context/schema.md\` | Full .trkip format reference |
| \`context/trip.trkip\` | Your trip metadata |
| \`context/existing/\` | Day files already planned |
| \`README.md\` | This file |

## Tips

- The AI should output complete \`.trkip\` day files with YAML frontmatter
- Costs use minor units (e.g., 1499 = $14.99)
- Use \`{slugified-name}-{12-random-chars}\` for new item IDs. Keep existing IDs unchanged.`
}
