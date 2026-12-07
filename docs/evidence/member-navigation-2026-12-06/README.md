# RetroBoards member navigation review

Reviewed December 6, 2026 on local revision `6d8e634f`. The persistent Boards, Inbox and Messages links make the main destinations easy to find. The most disruptive interaction occurs on phones, where two navigation menus can open together and intercept each other’s input.

[![Phone detail showing the drawer covering the account menu](27-phone-menu-detail.jpg)](24-light-phone-menus.jpg)

## Findings in recommended fix order

### 1. The phone drawer and account menu can open on top of each other

At 390 × 844, open the board drawer and then tap the avatar. Both controls report expanded. Profile is above the drawer. The scrim or drawer covers the centre of the other six account rows, including Drafts, Settings and Log out. Pressing Tab on the avatar moves focus into the drawer and closes the account menu. Tapping the covered Settings row dismissed both menus and left the member on Inbox. I observed the overlap in light and dark themes.

**Suggested change.** Opening the account menu should dismiss the board drawer and transfer focus to the account control. Test the same sequence with touch, Tab and Escape.

[Phone detail](27-phone-menu-detail.jpg) · [Dark theme](14-phone-menus-overlap.jpg) · [Light theme](24-light-phone-menus.jpg)

[Drawer keyboard handling](https://github.com/henryperkins/community-forums/blob/6d8e634f5fd1593084f761f820e290859279419c/public/assets/app.js#L2188) · [Account disclosure](https://github.com/henryperkins/community-forums/blob/6d8e634f5fd1593084f761f820e290859279419c/templates/partials/topbar.php#L191)

### 2. Signing up from a topic loses the discussion

From “Share your favourite keyboard shortcuts,” the header’s Log in action returned an existing member to that topic. From the same guest page, Sign up created a disposable member and opened an empty Inbox. The welcome message and tour offered no route back to the discussion. This matters at the moment a reader decides to participate.

**Suggested change.** Carry the originating local topic through registration and the Log in → Create an account path. If onboarding needs to start in Inbox, give the member a direct “Return to [topic]” link there. Direct sign-ups can still use the normal landing page.

[Guest topic](02-guest-topic.jpg) · [Returning member](03-member-first-visit.jpg) · [New member](28-after-signup.jpg)

[Header links](https://github.com/henryperkins/community-forums/blob/6d8e634f5fd1593084f761f820e290859279419c/templates/partials/topbar.php#L239) · [Login form](https://github.com/henryperkins/community-forums/blob/6d8e634f5fd1593084f761f820e290859279419c/templates/auth/login.php#L53) · [Registration success](https://github.com/henryperkins/community-forums/blob/6d8e634f5fd1593084f761f820e290859279419c/src/Controller/AuthController.php#L324)

### 3. Changing a layout preference can change the page

With JavaScript disabled, closing the board rail cleared the query “shortcuts” and its one result. On Tags, the same action returned to Community boards. Opening the reading pane on Inbox changed Watching to For You. The forms submit only the path, so the redirect loses the query. The enhanced rail toggle preserved the same search in the comparison run.

**Suggested change.** Submit the current validated local path and query in both pane forms. Cover a search, a directory pane and a filtered Inbox with scripts disabled. The native Inbox also promises an inline reading pane even though a topic link opens the full topic page. Show that promise only when inline reading is available.

[Search before](06-search-results.jpg) · [Search after](07-native-search-after-rail.jpg) · [Inbox after](25-native-inbox-reset.jpg) · [Native topic destination](26-native-topic-arrival.jpg)

[Rail and reading-pane forms](https://github.com/henryperkins/community-forums/blob/6d8e634f5fd1593084f761f820e290859279419c/templates/partials/topbar.php#L154) · [Request path supplied to the view](https://github.com/henryperkins/community-forums/blob/6d8e634f5fd1593084f761f820e290859279419c/src/Core/App.php#L1001) · [Inbox prompt](https://github.com/henryperkins/community-forums/blob/6d8e634f5fd1593084f761f820e290859279419c/templates/inbox.php#L140)

### 4. Connections sends readers to the wrong place for followed authors

Connections says a followed member’s new topics appear in “your inbox.” In a controlled check, Bob followed Alice, then Alice opened “Saturday board game recommendations” in Feedback. It appeared first in the Following feed. Bob’s For You Inbox still contained just his watched topic. The Connections list and the account menu also both say “Following,” one for people and one for activity.

**Suggested change.** Link the help text directly to the feed. Use “Following feed” for the account-menu destination and “People you follow” for the Connections list. A reader should be able to identify the destination before opening either one.

[People list](15-people-followed.jpg) · [Following feed](16-following-feed.jpg) · [For You Inbox](18-mobile-for-you.jpg)

[Connections copy and list](https://github.com/henryperkins/community-forums/blob/6d8e634f5fd1593084f761f820e290859279419c/templates/home.php#L212) · [Account menu](https://github.com/henryperkins/community-forums/blob/6d8e634f5fd1593084f761f820e290859279419c/templates/partials/topbar.php#L223) · [Community follow contract](https://github.com/henryperkins/community-forums/blob/6d8e634f5fd1593084f761f820e290859279419c/COMMUNITY.md#L114) · [For You selection](https://github.com/henryperkins/community-forums/blob/6d8e634f5fd1593084f761f820e290859279419c/src/Repository/ThreadUserRepository.php#L543)

### 5. Cancel in New topic returns to the board directory

Opening New topic from the full discussion “Mobile layout looks great” correctly preselected General. With the form still empty, Cancel took the member to Community boards at `/`. The discussion and board were both lost as return destinations.

**Suggested change.** Carry a validated local return destination into the composer so Cancel reopens the originating topic or board. Keep the directory as the fallback for direct visits.

[Composer with General selected and Cancel focused](20-cancel-in-general-composer.jpg)

[Shared New link](https://github.com/henryperkins/community-forums/blob/6d8e634f5fd1593084f761f820e290859279419c/templates/partials/subheader.php#L10) · [Composer Cancel](https://github.com/henryperkins/community-forums/blob/6d8e634f5fd1593084f761f820e290859279419c/templates/compose.php#L82)

### 6. Desktop pane shortcuts can leave keyboard focus on the document

With focus on General in the rail, Ctrl+B hid the rail and moved focus to the document body. The next Tab landed on New. With focus on Open full topic in the Inbox preview, Ctrl+J hid the pane and likewise left focus on the body. The focused destination disappears without a visible focus indicator. The phone drawer already restores focus to its opener on Escape.

**Suggested change.** When a shortcut hides the pane containing focus, return focus to its toggle or, for a reading preview, to the selected topic row. Preserve focus in place when it is already outside the pane.

[Inbox immediately after Ctrl+J](21-desktop-pane-shortcut.jpg)

[Panel state update](https://github.com/henryperkins/community-forums/blob/6d8e634f5fd1593084f761f820e290859279419c/public/assets/app.js#L1348) · [Keyboard shortcuts](https://github.com/henryperkins/community-forums/blob/6d8e634f5fd1593084f761f820e290859279419c/public/assets/app.js#L1423)

### 7. Several browser titles hide the selected destination

Boards, Tags and Connections all reported “RetroBoards” as the document title. The Latest feed displayed the correct on-page heading while its browser title still read “Following · RetroBoards.” These titles make tabs and browser history harder to distinguish.

**Suggested change.** Build each document title from the active directory pane or feed view, then append the community name.

[Tags](11-mobile-tags.jpg) · [Connections](15-people-followed.jpg) · [Latest heading](17-latest-view.jpg). Browser titles were read directly during navigation.

[Directory title](https://github.com/henryperkins/community-forums/blob/6d8e634f5fd1593084f761f820e290859279419c/templates/home.php#L4) · [Feed title](https://github.com/henryperkins/community-forums/blob/6d8e634f5fd1593084f761f820e290859279419c/templates/feed.php#L2) · [Layout title](https://github.com/henryperkins/community-forums/blob/6d8e634f5fd1593084f761f820e290859279419c/templates/layout.php#L67)

## Journeys and browser captures

Select a thumbnail for the full capture.

1. **Browse Boards → General → topic — clear.** The active board and breadcrumb agree. The guest can read the topic and Log in returns an existing member to it.

   <details><summary>View 3 captures</summary>

   <a href="01-guest-directory.jpg"><img src="01-guest-directory.jpg" alt="Guest directory" width="316"></a>
   <a href="02-guest-topic.jpg"><img src="02-guest-topic.jpg" alt="Guest topic" width="316"></a>
   <a href="03-member-first-visit.jpg"><img src="03-member-first-visit.jpg" alt="Signed-in return" width="316"></a>

   </details>

2. **Register from the topic — loses place.** The new member is signed in successfully, then lands in a zero-topic Inbox.

   <details><summary>View the capture</summary>

   <a href="28-after-signup.jpg"><img src="28-after-signup.jpg" alt="Inbox after signup" width="158"></a>

   </details>

3. **Move between Inbox, Messages and creation — mostly clear.** The desktop preview moves focus to the selected topic heading. The phone preview provides Back to topics and Open full topic. Messages explains who can read a private conversation. New offers separate topic and message destinations.

   <details><summary>View 5 captures</summary>

   <a href="04-desktop-inbox.jpg"><img src="04-desktop-inbox.jpg" alt="Desktop Inbox" width="316"></a>
   <a href="05-messages-create.jpg"><img src="05-messages-create.jpg" alt="Messages and New" width="316"></a>
   <a href="09-mobile-directory.jpg"><img src="09-mobile-directory.jpg" alt="Phone directory" width="158"></a>
   <a href="19-narrow-inbox.jpg"><img src="19-narrow-inbox.jpg" alt="Narrow Inbox" width="158"></a>
   <a href="20-cancel-in-general-composer.jpg"><img src="20-cancel-in-general-composer.jpg" alt="Topic composer and Cancel" width="316"></a>

   </details>

4. **Search and adjust the layout — loses state without javascript.** Ctrl+K focused the query field. Search returned the matching topic. A native layout form then cleared the query. A second native form reset the Inbox scope, and a native topic link opened the full discussion.

   <details><summary>View 4 captures</summary>

   <a href="06-search-results.jpg"><img src="06-search-results.jpg" alt="Search result" width="316"></a>
   <a href="07-native-search-after-rail.jpg"><img src="07-native-search-after-rail.jpg" alt="Cleared search" width="316"></a>
   <a href="25-native-inbox-reset.jpg"><img src="25-native-inbox-reset.jpg" alt="Reset Inbox filter" width="316"></a>
   <a href="26-native-topic-arrival.jpg"><img src="26-native-topic-arrival.jpg" alt="Native topic navigation" width="316"></a>

   </details>

5. **Use the phone drawer and account controls — menus conflict.** The drawer alone moved focus inside, wrapped Shift+Tab and restored focus on Escape. The avatar and drawer together caused the overlap. Native navigation exposed the rail in its own scrolling area above the content.

   <details><summary>View 6 captures</summary>

   <a href="08-mobile-native-boards.jpg"><img src="08-mobile-native-boards.jpg" alt="Native phone rail" width="158"></a>
   <a href="10-mobile-drawer.jpg"><img src="10-mobile-drawer.jpg" alt="Drawer with keyboard focus" width="158"></a>
   <a href="13-narrow-account.jpg"><img src="13-narrow-account.jpg" alt="Account menu alone" width="158"></a>
   <a href="14-phone-menus-overlap.jpg"><img src="14-phone-menus-overlap.jpg" alt="Both menus in dark theme" width="158"></a>
   <a href="24-light-phone-menus.jpg"><img src="24-light-phone-menus.jpg" alt="Both menus in light theme" width="158"></a>
   <a href="27-phone-menu-detail.jpg"><img src="27-phone-menu-detail.jpg" alt="Menu overlap detail" width="158"></a>

   </details>

6. **Find people and read their activity — misleading destination.** Tags and Connections are reachable through Explore. Connections lists people. The account menu leads to the activity feed. After a follow, the new topic surfaced in that feed and the default Inbox still showed one watched topic.

   <details><summary>View 6 captures</summary>

   <a href="11-mobile-tags.jpg"><img src="11-mobile-tags.jpg" alt="Tags" width="158"></a>
   <a href="12-mobile-account-connections.jpg"><img src="12-mobile-account-connections.jpg" alt="Connections and account menu" width="158"></a>
   <a href="15-people-followed.jpg"><img src="15-people-followed.jpg" alt="People followed" width="158"></a>
   <a href="16-following-feed.jpg"><img src="16-following-feed.jpg" alt="Following feed" width="158"></a>
   <a href="17-latest-view.jpg"><img src="17-latest-view.jpg" alt="Latest view" width="158"></a>
   <a href="18-mobile-for-you.jpg"><img src="18-mobile-for-you.jpg" alt="For You after the follow" width="158"></a>

   </details>

7. **Navigate by keyboard and with enlarged text — mixed.** The rail switches to a drawer between 861 and 860 CSS pixels. At 320 pixels with Large text, the three primary route labels fit and the measured header targets were at least 44 × 44 CSS pixels. Closing a focused desktop pane with its shortcut lost the visible focus indicator.

   <details><summary>View 3 captures</summary>

   <a href="21-desktop-pane-shortcut.jpg"><img src="21-desktop-pane-shortcut.jpg" alt="Desktop focus after pane shortcut" width="316"></a>
   <a href="22-tablet-light-large.jpg"><img src="22-tablet-light-large.jpg" alt="861-pixel settings with Large text" width="316"></a>
   <a href="23-light-large-phone.jpg"><img src="23-light-large-phone.jpg" alt="320-pixel Inbox with Large text" width="158"></a>

   </details>

## Scope of verification

I used the in-app Chromium browser against the current PHP application and an isolated MariaDB fixture with the application's default feature flags. The users, follow and new topic in the evidence are local test data. Guest, first-time and returning member journeys were exercised. The focused checks covered 320 and 390 CSS pixel phone widths, an 844 × 390 landscape viewport, the 860/861 breakpoint and 1280/1440 desktop widths. Light and dark themes, the app’s Medium and Large text settings, keyboard operation and JavaScript-disabled navigation were sampled. The measurements and screenshots establish behavior in those conditions. Production, physical devices, screen-reader speech and other browser engines were outside this review.

The review added local evidence only. The application source and tracked files were unchanged. [Shell and navigation contract](https://github.com/henryperkins/community-forums/blob/6d8e634f5fd1593084f761f820e290859279419c/PRODUCT_DESIGN.md#L123) · [Forum visual system](https://github.com/henryperkins/community-forums/blob/6d8e634f5fd1593084f761f820e290859279419c/DESIGN.md#L103) · [Directory navigation decision](https://github.com/henryperkins/community-forums/blob/6d8e634f5fd1593084f761f820e290859279419c/docs/adr/0046-directory-navigation-in-the-rail.md)
