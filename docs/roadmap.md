# Roadmap to version 1

The owner approved this plan on 27 December 2026.

Tabiki helps one person plan a trip and share it with their travel group. Each person sees the plan for today on their phone, also without a signal.

## Decisions

| Topic          | Decision                                                                                           |
| -------------- | -------------------------------------------------------------------------------------------------- |
| Audience       | The planner and their travel group                                                                 |
| Platforms      | A web link for the beta, then apps for iPhone and Android                                          |
| Host           | Firebase, on the free plan. The alpha runs at `tabiki.tetsuhiro.dev` and the beta at `tabiki.app`  |
| Sharing        | One person plans and signs in to publish. The others view the trip through a link, with no account |
| Travel day     | A Today screen with a small map, use without a signal, and quick changes                           |
| File type      | Trip files keep the `.trkip` ending                                                                |
| Rehearsal Mode | After version 1. The design is ready                                                               |
| Not planned    | Accounts for viewers, cloud sync and community features                                            |

## Stages

Each stage is one [milestone](https://github.com/Kiriketsuki/tabiki/milestones?state=all). The milestone lists its issues.

### v0.8.0 Alpha: safe for your own trips

- Saving never damages the trip database.
- Every trip that the app exports also imports, and an import error shows on the screen.
- One tap backs up everything, and one tap restores it.
- The layout works on a phone.
- The app runs at `tabiki.tetsuhiro.dev`, and a phone can install it.

**Done when** a real seven-day trip is on a phone and survives restarts and flight mode.

### v0.9.0 Beta: ready for the group

- **Address:** the app moves to `tabiki.app` before the first link goes to the group.
- **Share link:** the planner publishes, and the group gets the latest version. The server holds a locked copy that it cannot read. The beta does not share files.
- **Today screen:** the next stop, its time, its address, its booking and a small map.
- **No signal:** the plan, the bookings and the map area stay on the phone.
- **Quick changes:** skip a stop, move it or add a new one.

**Done when** an iPhone and an Android phone replay all seven days of a past trip in flight mode.

### v1.0.0 Version 1: an app on both phones

- The same code runs as an app on iPhone and Android.
- iPhone users install it from an [unlisted App Store page](https://developer.apple.com/support/unlisted-app-distribution/).
- Android users install it from the [internal testing track](https://support.google.com/googleplay/android-developer/answer/9845334) of Google Play.

**Done when** everyone in the group has the app and has opened a shared trip.

### Later

- [Trip Rehearsal Mode](specs/epic-5-5-trip-rehearsal-mode/2026-09-06-epic-5-5-trip-rehearsal-mode-design.md), a dry run of the trip on the map.
- Photos and notes on each stop.
- Shared costs.
- Editing by the whole group.
- Public pages in both app stores.

## Where the project came from

The app had the name trKip Planner until December 2026. Older design documents still use that name. In commit messages, `old-146` means issue or pull request 146 of the private archive.
