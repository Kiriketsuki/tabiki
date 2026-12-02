## PR Naming Convention

The title form is `<type>[(scope)]: <Description>`. The `checks` job rejects any other form.

| Type | Use |
|------|-----|
| `feat` | A feature |
| `fix` | A bug fix |
| `docs`, `test`, `refactor`, `perf`, `chore`, `ci` | Other work |
| `epic`, `saga` | A major release bump |

> All PRs are **squash merged**. Keep individual commits on your branch descriptive. GitHub squashes them into one commit on main.

---

## Summary

<!-- Describe what this PR does and why. One paragraph is fine. -->

Closes #<!-- issue number -->

---

## Changes

<!-- Brief bullet list of what changed. -->

-

---

## Testing

<!-- Describe how you tested this change. -->

### Pre-PR checklist

- [ ] Tests pass locally
- [ ] No regressions introduced
- [ ] Documentation updated if needed

---

## Notes for reviewers

<!-- Anything a reviewer should pay special attention to, or known limitations. -->
