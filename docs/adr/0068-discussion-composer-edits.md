# ADR 0068 · Read access and content-bound ordinary edits

Approved for the Phase 3 discussion composer candidate on 9 December 2026. [Composer contract](../../COMPOSER.md#96-edit-mode-same-composer-reused)

## Current access (D5)

Saving a correction, displaying published text for comparison and acknowledging an earlier save each require current read access to the post’s thread and board. The write also checks account state, ownership, board archive status and the edit window. An eligible owner can correct a post in a locked topic. Locking the topic prevents new replies. A moved or unavailable target goes through the current read policy. An access denial omits post text, excerpts and the board title.

## Review and explicit save (D7)

The ordinary edit form sends a digest of the post ID and its exact published Markdown. After locking the thread and post, the writer checks a completed submission identity before testing that base. An exact accepted retry has no further edit effects. Reuse with another body, base or destination, or a legacy receipt with an unknown request fingerprint, requires review.

A missing, invalid or stale base produces 409 on a readable target. The response keeps both versions and supplies a current base for the next intentional save. Another intervening correction requires another comparison. Field validation preserves the submitted base and text. Older clients that sent only a body need to read the base and handle 409. Equal published content has the same base, including content changed and then restored to identical bytes.

Migration 0089 adds a nullable request fingerprint. Existing records stay readable. Protection during a mixed-version deployment depends on which application version handles each write. Ordinary corrections stay in the current tab. Preview, comparison, Copy and Resume do not publish a correction.

## Outstanding observations

The local qualification uses browser engines, simulated viewports, DOM measurements and keyboard input. Physical iOS Safari and Android Chrome still need observations of the software keyboard, selection, rotation and touch reach. NVDA with a desktop browser and VoiceOver on iOS still need a listening pass through the focused textbox, active suggestion, result counts, conflict actions and focus return. Capture the device, operating system, browser and assistive technology versions with each observation.

The candidate report records the executed server and browser evidence, six simulated viewport measurements and the outstanding device checks. [Phase 3 qualification](../evidence/discussion-composer-phase-3/README.md)
