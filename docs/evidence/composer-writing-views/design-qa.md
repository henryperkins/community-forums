# Composer design review

The comparisons pair the supplied Phase 2 mockups with the running RetroBoards PHP application. The starting revision was `6c805768f24a`. All captures use seeded discussions and accounts in a private local MariaDB database.

| View | Observed result | Evidence |
| --- | --- | --- |
| 1280 × 800 desktop | Inline replies have a named Reply action beside Format, Insert and Preview. Expand opens an 832 px writing column with recent posts beside it. New topic uses that column for the title and body, with destination and tags alongside. | [Desktop comparison](desktop-comparison.webp) |
| 390 × 844 phone | With a 336 px keyboard inset, the new-topic body starts at y=194 and has 216 px of writing space. Its previous starting position was y=569, below the 508 px visible area. Create topic stays in the header. | [Before and after](new-topic-before-after.webp) · [Phone comparison](phone-comparison.webp) |
| 320 × 568 phone | Above a 260 px keyboard inset, the inline and expanded reply fields measure 148 and 147 px high. Both paragraphs of the reference draft fit with the attributed quote folded. The quote opens in place. | [Small-phone comparison](small-comparison.webp) |
| Writing tools and corrections | The member can search emoji, choose a mention, and edit a post with its author, topic and unsaved notice visible. A stale save presents the published text and the proposed correction for review. | [Phone tools](phone-tools.webp) · [Desktop tools and conflict](desktop-tools.webp) |
| Posting identity | On an eligible board the phone shows the Anonymous option and its moderator disclosure together. WebKit measured the option at 260 × 44 px on the 390 px phone and 244 × 44 px on the 320 px phone. Tapping it selected anonymous posting and closed the menu on both. | [Identity menu](phone-identity.webp) |
| Dark appearance | The draft, quoted passage, primary action and save status remain visible in the system dark theme. | [WebKit phone captures](dark-writing.webp) |

The light comparisons use Chromium at CSS-pixel scale. The phone images end at the simulated keyboard edge. Topic names, member names, tags and draft status come from the application. Native keyboards and physical devices were outside the local browser run.

## Local verification

| Playwright coverage | Passed | Skipped |
| --- | ---: | ---: |
| Desktop Chromium writing flows and tools, including forced colors and 200% zoom | 29 | 5 |
| Phone Chromium and WebKit writing flows and tools, including the 320 px and landscape layouts | 62 | 6 |
| Phone formatting preferences, anonymous posting and native board eligibility, repeated twice per engine | 8 | 0 |
| Draft recovery after a failed save, a delayed lookup and a concurrent edit | 8 | 0 |
| Inbox reply controls, tool placement and composer accessibility at the applicable viewport | 4 | 2 |

The skips are cases assigned to another viewport or browser mode. The posting checks followed real PHP submissions through to a fresh read, including topic creation, anonymous replies and corrections. The conflict check kept the proposed text available after a stale save. All 35 Worker asset tests passed, and the generated CSS, icons and delivery assets matched their sources.

The full PHPUnit suite ran on PHP 8.3.37 in Linux against private MariaDB, using the working-tree source snapshot `0a49161c8ff5`. It passed 3,910 tests with 40,827 assertions. Two thread-intelligence checks were skipped. One requires a dedicated migration-rehearsal database, and the other requires MariaDB snapshot isolation.

Before publication, the live asset manifest `2df53fb1a8c81d16` was verified against production bytes and recorded as a deployed release. The rebuilt delivery set retains its fingerprinted assets for existing pages and the deployment transition.
