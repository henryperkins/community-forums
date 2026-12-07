# Member navigation implementation plan

**Goal**

Make the phone drawer and account menu mutually exclusive first. Then restore the place a member came from when joining a topic, changing the layout or cancelling a new topic. The remaining fixes cover Following, keyboard focus and tab titles.

**Approach**

The shell owns menu and pane focus. The PHP request, controller and templates carry return destinations across actual links and form submissions. The resolved directory pane or feed view supplies the browser title.

The December 6 review and this plan use revision `6d8e634f`. The review exercised guest, new-member and returning-member journeys in local Chromium and includes 28 screenshots. Its light and dark phone captures provide the before states for the first fix. [Full review](../../evidence/member-navigation-2026-12-06/README.md) · [Light](../../evidence/member-navigation-2026-12-06/24-light-phone-menus.jpg) · [Dark](../../evidence/member-navigation-2026-12-06/14-phone-menus-overlap.jpg)

## Implementation constraints

Use the existing PHP 8.2+ controllers, server-rendered links and CSRF-protected forms. Keep keyboard and pointer enhancements in the external `public/assets/app.js`. Use the existing local-destination validator, feature flags and read gates. The primary routes, Forum styling and 860 px drawer breakpoint already serve these journeys. [Product design §§5 and 13](../../../PRODUCT_DESIGN.md) · [Forum design system](../../../DESIGN.md) · [Directory navigation decision](../../adr/0046-directory-navigation-in-the-rail.md)

For implementation, use the `superpowers:executing-plans` workflow and follow the checkboxes in order. For each item, first reproduce the failure on the reviewed behavior, then make the fix and verify the same journey. Extend `tests/browser/forum-controls.spec.ts` for the phone handoff. Create `tests/browser/member-navigation.spec.ts` for the other cross-page regressions using the existing Playwright fixture. For a JS change, run `npm run build` at the repository root before testing in the browser so it loads the rebuilt asset.

For the browser commands, use a seeded, disposable `retroboards_e2e_*` database. From `tests/browser` in Bash, create a run directory and keep it for the phone checkpoint and both acceptance runs. Playwright clears the output directory for each invocation. The commands below give each one its own subdirectory. [Browser fixture setup](../../../tests/browser/README.md)

```bash
mkdir -p test-results
run_dir=$(mktemp -d test-results/member-navigation.XXXXXX)
```

## 1. Switch between the phone drawer and account menu (first)

- [ ] At **390 × 844** in both themes, start on Inbox as an ordinary member. Add a Playwright case named `switching phone menus`. Open the drawer and tap the avatar. Assert that the account disclosure is open, its summary has focus, the drawer opener reports collapsed, the scrim is hidden and the main region regains its prior inert state. Press Tab and assert that Profile has focus. Check that each of the seven account actions receives a pointer hit at its centre, scrolling the menu as needed. **Tap Settings and assert arrival at `/settings/account`.**
- [ ] Coordinate the existing drawer `setNav(open, restoreFocus)` and native `details.identity-menu` handlers in `public/assets/app.js`. When the avatar opens its disclosure, close the drawer with `setNav(false, false)` and focus the account summary. When the drawer opens, close the account disclosure before focusing the drawer’s first control. Do this at activation so the old Tab trap or a delayed disclosure event cannot take focus back. Keep the native summary, outside-click dismissal and drawer-close logic.
- [ ] On a fresh Inbox visit, open the account menu and tap the drawer opener. Assert that only the drawer is open, its close control has focus, and Tab and Shift+Tab wrap within it. Exercise Enter and Space on the openers and Escape on each surface. Escape returns focus to the opener of the surface just closed. Save both theme results **before starting item 2**.

```bash
npx playwright test forum-controls.spec.ts --project=mobile -g "switching phone menus" --output="${run_dir:?}/phone-handoff"
```

## 2. Return a newly registered reader to the discussion (high)

- [ ] In `tests/Integration/Controller/AuthControllerTest.php` and the browser journey, cover both guest paths from “Share your favourite keyboard shortcuts” — **Sign up** and **Log in → Create an account**. Submit a validation error, correct it and register. Assert that the new member sees the original topic heading and the welcome message. Keep a returning-member login case and a direct registration case expecting `/inbox`.
- [ ] Use the existing guest topic target from `App::loginReturnPath()` in `templates/partials/topbar.php`. Carry the validated `next` through `templates/auth/login.php`, the registration form’s hidden field and its Log in link in `templates/auth/register.php`. In `src/Controller/AuthController.php`, pass it through `showRegister()`, `registerView()` and each retry. Validate the posted value again with `Controller::localPath()`, with `authenticatedHome()` as the fallback.
- [ ] After the existing session login and verification-email issuance, redirect directly to the valid origin with the welcome flash. Verify that an absent or invalid destination gets the normal Inbox landing, and that invitation, closed-registration and rate-limit handling still apply.

## 3. Keep the current page when either layout control submits (medium)

- [ ] Add cases to `tests/Integration/Core/AppMemberShellTest.php` that inspect and submit the actual hidden `return` value from each pane form. In a **JavaScript-disabled** desktop browser, close the rail on `/search?q=shortcuts` and on `/?pane=tags`. Open the reading pane on `/inbox?scope=watching&order=newest`. Assert the URL, search result, active pane or active filter and sort as applicable, and the saved toggle state after reload.
- [ ] Add `Request::pathWithQuery(): string` in `src/Core/Request.php` for the encoded local path plus its GET query. Retain the encoded query string when available and use RFC 3986 encoding for requests constructed from a query array. Share a validated `request_return_url` from `App::shareViewGlobals()` for GET pages. Keep `request_path` for route matching. On a POST render, use the view’s canonical GET destination when available, with `/` as the fallback. Exclude submitted form fields from the return URL. Use the new value in **both** topbar forms and retain `SettingsController::updateMemberSurfaces()`’s validation of the submitted return. Cover a multi-parameter query with an encoded value and a rejected external return.
- [ ] In `templates/inbox.php`, give native users accurate text such as “Open a topic to read the full discussion.” Show the existing “read it here” message only once the preview handlers in `public/assets/app.js` are ready, including when they restore the empty pane. Follow a topic with scripts disabled and assert the canonical topic URL. With scripts enabled, verify the inline preview and that toggling the rail preserves the search.

## 4. Distinguish followed people from their activity (medium)

- [ ] Extend `tests/Integration/Core/AppFollowFeedTest.php` with the review’s controlled setup. Give Bob one watched topic, have him follow Alice, then have Alice create a different public topic in Feedback. Assert that **People you follow** lists Alice, **Following feed** links to the feed containing her new topic, and Bob’s For You Inbox still has just his watched topic in this fixture. [Community follow contract §§4–5](../../../COMMUNITY.md)
- [ ] Change the Connections explanation in `templates/home.php` to “Read new topics from people you follow in the Following feed.” Make **Following feed** a link to `/feed`. Label the existing list choice **People you follow**, retaining its count, selected state and companion **Followers** choice. Use **Following feed** for the account-menu link in `templates/partials/topbar.php`. Preserve the guest sign-in prompt and the `community` flag.
- [ ] As Bob, follow both the help link and the account-menu link. Verify that each opens the Following view and that Alice’s topic link opens her discussion.

## 5. Return Cancel to the originating topic or board (medium)

- [ ] Start at the General discussion “Mobile layout looks great”, open **New → New topic**, verify General is preselected and click **Cancel**. Assert the originating discussion URL and heading. Repeat from the General board and from a direct `/compose` visit, expecting the board and `/` respectively.
- [ ] Where `templates/layout.php` already resolves the authorized topic or board, pass its local GET URL from item 3 to `templates/partials/subheader.php`. Build the composer link with `board` and `return` for both the New menu and the direct New topic link used when Messages is disabled. In `PostController::composeViewModel()` validate `return` on GET and on the `POST /threads` validation re-render. Use it for the Cancel link and the composer’s existing `hidden_fields` slot in `templates/compose.php`. Missing or unsafe origins fall back to `/`.
- [ ] Preserve the original return value when the native board picker in `templates/partials/sidebar.php` submits and when the enhanced picker rewrites the composer URL in `public/assets/app.js`. Test changing the destination board, reloading, and cancelling after a 422 with the draft intact. Update the exact-URL assertions in `AppMemberShellTest.php`, `AppCreateMenuTest.php`, `AppComposeMemberSurfaceTest.php`, `create-menu-subheader.spec.ts`, `compose-destination.spec.ts` and `header-hardening.spec.ts` to check both parameters on contextual links. Verify numeric board slugs, successful submissions and held-topic redirects.

## 6. Keep keyboard focus when a desktop pane closes (medium)

- [ ] At **1280 px or wider**, focus General in the rail and press Ctrl+B. Expect the visible **Board rail** toggle to have focus. Open a topic preview, focus **Open full topic** and press Ctrl+J. Expect the selected topic’s link in the queue to have focus. When its row is unavailable, expect the **Reading pane** toggle instead.
- [ ] In `renderPanelState(kind, open)` in `public/assets/app.js`, capture whether the closing pane contains `document.activeElement` **before** changing the body classes. For the preview, resolve the row for the displayed topic through the existing Inbox row/link hooks. Move focus only when it would otherwise be hidden. Assert that opening a pane or closing one while focus is elsewhere leaves the original control focused. Verify a visible focus indicator, normal Tab order, the equivalent Meta shortcuts and shortcut suppression while typing. Exercise the default-on rich editor for the typing check because the standard browser seed disables `wysiwyg_composer`.

## 7. Name browser tabs after their destinations (low)

- [ ] Write browser assertions for `document.title` after navigating Boards, Tags, Connections, Following and Latest. Expect **Latest · RetroBoards** on the Latest view. Add PHP coverage for an unavailable pane resolving to Boards and Latest resolving to Following when expanded feeds are disabled.
- [ ] In `templates/home.php`, set the title section from the controller’s resolved pane. Map `boards`, `tags`, `connections` and the existing `notices` deep link to **Boards**, **Tags**, **Connections** and **Notifications**. In `templates/feed.php`, reuse `$feedHeading` for the title, including **Following**, **Latest** and named saved feeds. Let `templates/layout.php` append the configured community name and escape the result. [Title convention](../../adr/0057-forum-theme-refinement-and-imladris-retirement.md)
- [ ] Update the brand-only home-title assertions in `AppBrandingThemeTest.php` and `AppBrandingDraftTest.php` to expect **Boards · [community name]**. Verify both the published brand and an administrator’s private preview.

## Final acceptance

- [ ] Run the desktop and mobile cases below. Record the revision, viewport, theme, JS mode, destination and focused element with the captures. Include a mobile-project case in `forum-controls.spec.ts` at **320 px with Large text** that checks Boards, Inbox and Messages remain readable and the measured header targets are at least **44 × 44 CSS px**. Check the 860/861 px drawer transition, the native rail and account disclosure, and Escape focus restoration.

```bash
npx playwright test member-navigation.spec.ts --project=desktop --output="${run_dir:?}/desktop"
npx playwright test forum-controls.spec.ts --project=mobile --output="${run_dir:?}/mobile"
```

- [ ] On the final application candidate, run `composer test` once and `npm run check:assets` against the rebuilt assets. Run `npm run test:assets` for the changed Worker asset inputs. Review the final diff and link the local results to the seven findings. Production, physical-device and screen-reader speech results require separate observations. [Release verification contract](../../adr/0051-simpler-release-contract.md)
