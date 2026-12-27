# Motion study for issue 180

The comparison starts at the last icon commit of pull request 16, which includes the 50 kiconmaker assets and the Trips needle swing. The recordings use the production app, the repository's Japan itinerary fixture and a single Chromium process. The detail journeys use a local blank vector style so tile-service latency does not vary between runs.

## Design choices

- A press changes the control under the pointer. The keyboard focus outline appears immediately. Routine control feedback uses 100 ms and panels use 160 ms. The radial sweep and compass swing use 230 ms each. The 65 ms route exit lets the next tab mount sooner in Vue's sequential transition. IBM separates standard, entrance and exit easing. It recommends shorter motion for frequent tasks. [Carbon motion](https://carbondesignsystem.com/elements/motion/overview/)
- The menu glyph uses a sampled critically damped spring. Its normalized response approximates a unit mass, angular frequency 8 per unit interval and damping ratio 1. Sampling this curve into CSS lets the browser interpolate the rotation and avoids running a JavaScript spring on every pointer interaction. [Motion spring parameters](https://motion.dev/docs/spring)
- Transform and opacity handle directional travel, icon rotation and overlays. The sheet follows the pointer directly during resizing. The browser still computes layout for its height, because that height sets the map's available controls and the itinerary's scroll area. [Rendering performance](https://web.dev/articles/animations-guide)
- First feedback and completion have separate measurements. A route can acknowledge selection on the next frame while the outgoing page still occupies the content area. The browser metric INP covers input delay, event processing and presentation. The local frame sampler below measures handler-to-observable-change and cannot establish field INP. [Interaction to Next Paint](https://web.dev/articles/inp)
- Reduced motion suppresses the decorative press and compass swing, shortens CSS transitions and animation delays, and requests immediate scripted scroll and camera movement. Native scrolling and pointer-controlled dragging remain direct. [W3C technique C39](https://www.w3.org/WAI/WCAG22/Techniques/css/C39)

## Interaction audit

| Interaction                | Surfaces and behavior                                                                                                                                                                                                                                   |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hover, press and focus     | The Trips compass retains its generated swing geometry. The app supplies its timing. Button press feedback uses independent scale so an existing rotation or translation can finish. Keyboard focus keeps its two-pixel outline.                        |
| Open, close and navigation | The shell, radial menu, new-trip dialog, item editor, date field, pin sheet, street viewer, import steps and trip journals use shared timings. The route transition is directional. Dismissal remains available during motion.                          |
| Lists, saves and errors    | Itinerary creation and deletion update the day immediately. New days use a short reveal. The item-time validation message has reserved space and announces its changes. Budget bars, wizard steps and import review transitions share the panel timing. |
| Loading                    | Skeletons use the pulse token. Trips reports its loading state while the database resolves and announces read errors. The benchmark injects a 180 ms delay into one trip query per visit.                                                               |
| Drag and scroll            | The trip sheet, draggable journal, unscheduled lane and map panel follow user input. Pin selection highlights and scrolls to a journal row. The scroll benchmark extends the fixture with 18 journal entries.                                           |
| Map                        | Layer tools, north reset, zoom controls, pin focus and bounds fitting share the motion policy. The north-reset control stays above the expandable tools. Map labels and data follow MapLibre's render loop.                                             |

## Measurement protocol

Desktop is 1440 × 900 and phone is 390 × 844. Both are Chromium on the same Windows machine. The phone measurements cover responsive layout with a mouse and keyboard. A physical mobile GPU, touchscreen and display pipeline would produce different timing.

The baseline and tuned builds each run ten trials of every measured action at each size. Reduced motion runs a functional sample at each size. The shell sampler invokes the real DOM click handler. The pointer and detail scenarios use Playwright input, except the pin-to-row test which dispatches the pin's click directly to reach distant pins. The tests use one worker and separate recording from measurement.

Each row in the results reports the median with its interquartile range. First change is the first animation frame on which the sampled element's appearance or content differs. Settled time is the last observed change before stabilization. A sampled element can settle before the surrounding page. Frame cadence counts animation frame callbacks over elapsed time. Shift sums Layout Instability entries, including shifts associated with recent input. It measures visible displacement during the interaction and differs from page-level CLS. [Layout shift](https://web.dev/articles/cls)

[Measurement tables](measurements.md)

## Recordings

| Viewport          | Baseline                            | Tuned                             | Reduced motion                        |
| ----------------- | ----------------------------------- | --------------------------------- | ------------------------------------- |
| Desktop shell     | [Before](before-desktop.mp4)        | [After](after-desktop.mp4)        | [Reduced](reduced-desktop.mp4)        |
| Phone shell       | [Before](before-phone.mp4)          | [After](after-phone.mp4)          | [Reduced](reduced-phone.mp4)          |
| Desktop itinerary | [Before](before-detail-desktop.mp4) | [After](after-detail-desktop.mp4) | [Reduced](reduced-detail-desktop.mp4) |
| Phone itinerary   | [Before](before-detail-phone.mp4)   | [After](after-detail-phone.mp4)   | [Reduced](reduced-detail-phone.mp4)   |

Additional controls recordings cover compass hover, press, keyboard focus, pin-to-row scrolling, delayed loading and map zoom.

| Viewport         | Baseline                              | Tuned                               | Reduced motion                          |
| ---------------- | ------------------------------------- | ----------------------------------- | --------------------------------------- |
| Desktop controls | [Before](before-controls-desktop.mp4) | [After](after-controls-desktop.mp4) | [Reduced](reduced-controls-desktop.mp4) |
| Phone controls   | [Before](before-controls-phone.mp4)   | [After](after-controls-phone.mp4)   | [Reduced](reduced-controls-phone.mp4)   |

The shell clip opens the radial menu, enters a trip name, dismisses the dialog and switches tabs. The itinerary clip opens map tools, then enters and corrects an invalid time. It saves and deletes an item, switches booking and budget tabs and drags the sheet. The encoder uses Chromium's frame timestamps and writes a 25 fps MP4. The independent frame sampler supplies the timing measurements.

## Results

The tuned desktop Settings route settled in 254 ms, down from 465 ms before. Desktop camera zoom-in settled in 247 ms, down from 508 ms before. Both retained roughly 181 animation frame callbacks per second. The compass hover settled in about 239 ms versus 367 ms before. The test ran twenty tuned mouse trials across the two viewport sizes. Press feedback appeared within the first observed frame in all of them.

The phone map-tools panel originally displaced its rail as it expanded. Chromium attributed a 0.112 shift to the rail during a diagnostic open and close. Anchoring the rail width and putting north reset above the expanding panel brought the median shift from 0.1155 to zero on open. The separate diagnostic recorded zero shift entries after the fix. Reserving room for the end-time error also brought its median shift from 0.0075 to zero on the phone. [Rail attribution before the fix](map-rail-before-fix.json) · [After the fix](map-shift.json)

The delayed-load case favors early feedback. On the phone, the median time to the loading indicator fell from 165 ms to 26 ms in the tuned build. The 21-entry journal then replaces the loading state inside the measurement window. Its median raw displacement rose from 0.0007 to 0.0101. These interaction-local values include recent input. Keep the short exit for its earlier acknowledgement. If you evaluate field CLS, inspect the journal mount separately.

A production-build check also caught camera moves settling in a single frame. CSS minification serialized the 240 ms camera token as 0.24 s. The JavaScript adapter now converts either unit to milliseconds. The unit test covers both forms and the camera benchmark checks that ordinary zoom visibly travels while reduced-motion zoom settles promptly.

The slowest individual frame-cadence sample in each tuned viewport was the first compass hover after loading the extended journal. Desktop recorded 115 callbacks/s in that trial and about 182 at the median. The measurement window includes initial rendering and map work. It does not isolate the compass as the cause. The largest remaining shift occurred while the user dragged the sheet, which intentionally changes the height available to the map and itinerary.

## Reading the comparisons

The press row tracks the button surface while the pointer stays down, before click dispatch. The baseline has no detectable press-state change. The reduced-motion run also has no scale change by design. The separate keyboard case uses a real Shift+Tab to enter the Trips link. The shell's programmatic focus case runs after a click and measures focus ownership. It does not test keyboard modality.

Saving and deleting change the number of visible rows. These shifts follow the explicit list edit. The drag case counts the sheet height and the map controls that track it. The alternating pin test includes a row that is already near the visible edge and a row that requires scrolling. This accounts for the wide spread of native scroll durations. Reading states and changing tabs still work with all decorative motion disabled.

The generated kiconmaker stylesheet records the generator's standalone duration. The component overrides that duration and easing with application tokens. Tailwind utility defaults, map camera calls and explicit component transitions all take their timing from the motion policy. Gesture recognition thresholds, validation debounce and status-message dwell time retain their functional meanings.

## Reproduction

Build the last icon commit of pull request 16 using Vite and place that production output in `.motion-baseline` at the repository root. Build the tuned checkout with `npm run build`. Set `MOTION_PHASE` to `before`, `after` or `reduced` and run `npx playwright test -c tests/motion/playwright.config.ts` once for each phase. The config launches and closes a local preview server. Set `MOTION_BROWSER` to an installed Chromium executable or use Playwright's installed Chromium. For the controls recordings, set `MOTION_RECORD_CONTROLS=1` and run the pointer spec once per phase. FFmpeg must be on PATH to encode clips. Run `python docs/motion/summarize.py` to rebuild the tables from the JSON samples.
