<?php

declare(strict_types=1);

use App\Support\Str;

/**
 * Global helper functions (loaded via composer "files" autoload).
 * Thin wrappers around App\Support\Str so templates and services read cleanly.
 */

if (!function_exists('slugify')) {
    function slugify(string $text, int $maxLength = 180): string
    {
        return Str::slug($text, $maxLength);
    }
}

if (!function_exists('monogram_initials')) {
    /** Up to two uppercase initials derived from a display name / username. */
    function monogram_initials(string $name): string
    {
        return Str::initials($name);
    }
}

if (!function_exists('monogram_class')) {
    /** A deterministic palette class (mono-0..mono-9) from a username. */
    function monogram_class(string $seed): string
    {
        return 'mono-' . (hexdec(substr(md5($seed), 0, 8)) % 10);
    }
}

if (!function_exists('mask_author')) {
    /**
     * Single decision point for rendering a post/thread author byline. When the
     * post is anonymous every field collapses to the constant "Anonymous"
     * identity — no display name, username, profile link, monogram seed,
     * avatar, or role — so nothing can fingerprint or correlate the real author
     * across posts (ADMIN §1.3 masked-identity posting). The real user_id is
     * never touched, so owner/mod affordances and reputation are unaffected;
     * unmasking is a separate, audited moderator action.
     *
     * @return array{label:string, profile_url:?string, mono_name:string, mono_seed:string, avatar_path:?string, is_staff:bool}
     */
    function mask_author(?string $displayName, ?string $username, ?string $role = 'user', bool $isAnon = false, ?string $avatarPath = null): array
    {
        if ($isAnon) {
            return ['label' => 'Anonymous', 'profile_url' => null, 'mono_name' => 'Anonymous', 'mono_seed' => '', 'avatar_path' => null, 'is_staff' => false];
        }
        $username = (string) $username;
        $label = ($displayName ?? '') !== '' ? (string) $displayName : $username;
        $avatarPath = trim((string) $avatarPath);
        return [
            'label' => $label !== '' ? $label : 'Unknown',
            'profile_url' => $username !== '' ? '/u/' . $username : null,
            'mono_name' => $label,
            'mono_seed' => $username,
            'avatar_path' => $avatarPath !== '' ? $avatarPath : null,
            'is_staff' => $role === 'admin',
        ];
    }
}

if (!function_exists('human_datetime')) {
    function human_datetime(?string $utcDateTime): string
    {
        if ($utcDateTime === null || $utcDateTime === '') {
            return '';
        }
        $ts = strtotime($utcDateTime . ' UTC');
        if ($ts === false) {
            return '';
        }
        return gmdate('M j, Y \a\t H:i', $ts) . ' UTC';
    }
}

if (!function_exists('iso_datetime')) {
    /**
     * Machine-readable UTC stamp for a <time datetime> attribute. Pairs with
     * {@see post_datetime}, which abbreviates the same instant for display.
     */
    function iso_datetime(?string $utcDateTime): string
    {
        if ($utcDateTime === null || $utcDateTime === '') {
            return '';
        }
        $ts = strtotime($utcDateTime . ' UTC');
        return $ts === false ? '' : gmdate('c', $ts);
    }
}

if (!function_exists('post_datetime')) {
    /**
     * Compact byline stamp for the thread stream. The thread view renders the
     * post time inline in the byline ("Jul 10 at 09:14"),
     * not a full absolute stamp — at 390px the long form plus an author title,
     * OP and Staff wraps the byline onto a second line. The year is appended only
     * when it is not the current one, so an ordinary reading day stays on one
     * line without ever mislabelling an old post. The unabbreviated UTC value
     * remains available through the element's datetime/title attributes.
     * Pass the same $now as {@see post_short_datetime} so the words and the
     * stamp share one year boundary (post.php does).
     */
    function post_datetime(?string $utcDateTime, ?int $now = null): string
    {
        if ($utcDateTime === null || $utcDateTime === '') {
            return '';
        }
        $ts = strtotime($utcDateTime . ' UTC');
        if ($ts === false) {
            return '';
        }
        $now ??= time();
        return gmdate(gmdate('Y', $ts) === gmdate('Y', $now) ? 'M j \a\t H:i' : 'M j, Y \a\t H:i', $ts);
    }
}

if (!function_exists('elapsed_datetime_parts')) {
    /**
     * The elapsed-time unit both stamps read: [count, unit] with unit one of
     * now, minute, hour, yesterday, day, week, month or year; null for an empty
     * or unreadable value. One source, so the short stamp a reader sees and the
     * long one a screen reader hears can never name different units, provided
     * a caller printing both reads the clock once and passes that instant as
     * $now to each (row_time.php does); left null, each call reads the clock.
     *
     * @return array{0:int,1:string}|null
     */
    function elapsed_datetime_parts(?string $utcDateTime, ?int $now = null): ?array
    {
        if ($utcDateTime === null || $utcDateTime === '') {
            return null;
        }
        $ts = strtotime($utcDateTime . ' UTC');
        if ($ts === false) {
            return null;
        }
        $seconds = ($now ?? time()) - $ts;
        if ($seconds < 60) {
            return [0, 'now'];
        }
        if ($seconds < 3600) {
            return [intdiv($seconds, 60), 'minute'];
        }
        if ($seconds < 86400) {
            return [intdiv($seconds, 3600), 'hour'];
        }
        $days = intdiv($seconds, 86400);
        if ($days === 1) {
            return [1, 'yesterday'];
        }
        if ($days < 7) {
            return [$days, 'day'];
        }
        if ($days < 35) {
            return [intdiv($days, 7), 'week'];
        }
        if ($days < 365) {
            return [max(1, intdiv($days, 30)), 'month'];
        }
        return [intdiv($days, 365), 'year'];
    }
}

if (!function_exists('relative_datetime')) {
    /**
     * Elapsed-time stamp for an activity COLUMN — the board list's "when did
     * this last move?".
     *
     * A column is read by comparing its rows, and "6 hours ago" answers that
     * question in a glance where "Aug 27, 2026 at 04:38 UTC" makes you do the
     * arithmetic. It is also short: the absolute form is ~24 unwrappable
     * characters, which overflows any column narrow enough to leave the title
     * its measure. The exact instant stays on the element's datetime/title
     * attributes, so nothing is actually lost.
     *
     * Deliberately coarse — no "3 minutes ago" precision on a list that is only
     * ever scanned, and no future tense: a clock skew reads as "just now".
     */
    function relative_datetime(?string $utcDateTime, ?int $now = null): string
    {
        $parts = elapsed_datetime_parts($utcDateTime, $now);
        if ($parts === null) {
            return '';
        }
        [$n, $unit] = $parts;
        return match ($unit) {
            'now' => 'just now',
            'yesterday' => 'yesterday',
            'day' => $n . ' days ago',
            default => $n . ' ' . $unit . ($n === 1 ? '' : 's') . ' ago',
        };
    }
}

if (!function_exists('short_datetime')) {
    /**
     * The same elapsed time as {@see relative_datetime}, sized for a topic
     * row: now, 15m, 3h, 1d, 2w, 4mo, 1y. The long form stays beside it for
     * screen readers, and the exact instant on the element's datetime/title.
     * Pass both the same $now (see {@see elapsed_datetime_parts}).
     */
    function short_datetime(?string $utcDateTime, ?int $now = null): string
    {
        $parts = elapsed_datetime_parts($utcDateTime, $now);
        if ($parts === null) {
            return '';
        }
        [$n, $unit] = $parts;
        return match ($unit) {
            'now' => 'now',
            'minute' => $n . 'm',
            'hour' => $n . 'h',
            'yesterday', 'day' => $n . 'd',
            'week' => $n . 'w',
            'month' => $n . 'mo',
            default => $n . 'y',
        };
    }
}

if (!function_exists('post_short_datetime')) {
    /**
     * {@see post_datetime} where the time shares a line with a name or a title,
     * as on a post and in a list (ADRs 0077, 0078): the elapsed form for a week
     * ("3h", "2d"), then the day ("Dec 10"), with the year once it is not the
     * current one. The full form stays beside it for screen readers. The clock is
     * read once when $now is omitted, so the elapsed form and the year suffix
     * cannot split a unit.
     */
    function post_short_datetime(?string $utcDateTime, ?int $now = null): string
    {
        $now ??= time();
        $parts = elapsed_datetime_parts($utcDateTime, $now);
        if ($parts === null) {
            return '';
        }
        if (in_array($parts[1], ['now', 'minute', 'hour', 'yesterday', 'day'], true)) {
            return short_datetime($utcDateTime, $now);
        }
        $ts = strtotime($utcDateTime . ' UTC');
        return gmdate(gmdate('Y', $ts) === gmdate('Y', $now) ? 'M j' : 'M j, Y', $ts);
    }
}

if (!function_exists('human_date')) {
    function human_date(?string $utcDateTime): string
    {
        if ($utcDateTime === null || $utcDateTime === '') {
            return '';
        }
        $ts = strtotime($utcDateTime . ' UTC');
        return $ts === false ? '' : gmdate('M j, Y', $ts);
    }
}

if (!function_exists('human_month')) {
    /** The month alone, where the day would add nothing: "Jun 2026". */
    function human_month(?string $utcDateTime): string
    {
        $ts = $utcDateTime === null || $utcDateTime === '' ? false : strtotime($utcDateTime . ' UTC');
        return $ts === false ? '' : gmdate('M Y', $ts);
    }
}

if (!function_exists('field_error')) {
    /**
     * Accessible field-error line (round-2 audit finding 11): renders the
     * message with a stable id so the input can reference it. Pair with
     * {@see field_attrs} ON the input. Escapes internally — safe to echo raw.
     * $alert adds role="alert" for the page/row-level notices that should be
     * announced assertively (per-field lines rely on aria-describedby instead —
     * a live region on every field would be noisy).
     *
     * @param array<string,string> $errors
     */
    function field_error(array $errors, string $field, ?string $id = null, bool $alert = false): string
    {
        $message = $errors[$field] ?? null;
        if ($message === null || $message === '') {
            return '';
        }
        $id ??= 'err-' . preg_replace('/[^A-Za-z0-9_-]+/', '-', $field);
        $esc = static fn (string $v): string => htmlspecialchars($v, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        return '<p class="field-error" id="' . $esc($id) . '"' . ($alert ? ' role="alert"' : '') . '>' . $esc((string) $message) . '</p>';
    }
}

if (!function_exists('field_attrs')) {
    /**
     * Attributes for an input whose field is in error: aria-invalid +
     * aria-describedby pointing at {@see field_error}'s id, plus autofocus on
     * the FIRST errored field so a 422 re-render lands focus on the problem.
     * When $describedBy is supplied, it is preserved as a help-text reference
     * and the error id is appended on invalid fields. Server-rendered attribute
     * only — no JS involved, so the strict CSP is untouched.
     *
     * @param array<string,string> $errors
     */
    function field_attrs(array $errors, string $field, ?string $id = null, ?string $describedBy = null): string
    {
        $esc = static fn (string $v): string => htmlspecialchars($v, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        if (empty($errors[$field])) {
            return $describedBy !== null && $describedBy !== ''
                ? ' aria-describedby="' . $esc($describedBy) . '"'
                : '';
        }
        $id ??= 'err-' . preg_replace('/[^A-Za-z0-9_-]+/', '-', $field);
        $description = $describedBy !== null && $describedBy !== '' ? $describedBy . ' ' . $id : $id;
        $focus = array_key_first($errors) === $field ? ' autofocus' : '';
        return ' aria-invalid="true" aria-describedby="' . $esc($description) . '"' . $focus;
    }
}

if (!function_exists('human_duration')) {
    /**
     * A wait shown to people: "12 seconds" / "about 58 minutes" / "about 2
     * hours". Minutes and hours round UP so the promise is never shorter than
     * the real wait (rate-limit copy, round-2 audit finding 10).
     */
    function human_duration(int $seconds): string
    {
        $seconds = max(1, $seconds);
        if ($seconds < 60) {
            return $seconds . ' second' . ($seconds === 1 ? '' : 's');
        }
        $minutes = intdiv($seconds + 59, 60);
        if ($minutes < 60) {
            return 'about ' . $minutes . ' minute' . ($minutes === 1 ? '' : 's');
        }
        $hours = intdiv($minutes, 60);
        $rem = $minutes % 60;
        return 'about ' . $hours . ' hour' . ($hours === 1 ? '' : 's')
            . ($rem > 0 ? ' ' . $rem . ' minute' . ($rem === 1 ? '' : 's') : '');
    }
}

if (!function_exists('label_text')) {
    /**
     * A stored machine value (`off_topic`, `triaged`, `private`) or a phrase
     * shown as a label, in sentence case: underscores become spaces and the
     * first letter is capitalised. The Forum theme renders labels as written,
     * with no CSS capitals, so raw lowercase values must be cased here
     * (ADR 0057).
     */
    function label_text(string $value): string
    {
        $text = trim(str_replace('_', ' ', $value));

        return $text === '' ? '' : mb_strtoupper(mb_substr($text, 0, 1)) . mb_substr($text, 1);
    }
}

if (!function_exists('moderation_action_label')) {
    /** A member-facing label for an appealable moderation action. */
    function moderation_action_label(string $action): string
    {
        return [
            'warn' => 'Warning',
            'suspend' => 'Suspension',
            'ban' => 'Ban',
            'clear_signature' => 'Signature removed',
            'clear_avatar' => 'Avatar removed',
            'delete_post' => 'Post removed',
        ][$action] ?? label_text($action);
    }
}

if (!function_exists('reaction_label')) {
    /** The council word or plain name for a stored reaction glyph or shortcode. */
    function reaction_label(string $emoji): string
    {
        return \App\Service\ReactionService::label($emoji);
    }
}

if (!function_exists('reaction_reactor_names')) {
    /** Capped member tip copy; aggregate-only actors are never identified. */
    function reaction_reactor_names(array $reactors, bool $mine, int $count): string
    {
        $handles = array_map(static fn (string $username): string => '@' . $username, $reactors);
        $names = array_slice($mine ? array_merge(['You'], $handles) : $handles, 0, max(0, min(6, $count)));
        if ($names === []) {
            return '';
        }
        $others = max(0, $count - count($names));
        if ($others > 0) {
            return implode(', ', $names) . ' and ' . $others . ($others === 1 ? ' other' : ' others');
        }
        $last = array_pop($names);
        return $names === [] ? $last : implode(', ', $names) . ' and ' . $last;
    }
}
