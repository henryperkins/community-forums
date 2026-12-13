<?php

declare(strict_types=1);

namespace Tests\Integration\Admin;

use App\Repository\BoardModeratorRepository;
use App\Repository\SettingRepository;
use DOMDocument;
use DOMElement;
use DOMXPath;
use Tests\Support\TestCase;

/**
 * ADR 0072, release 4 (the operator console): every area link leads with the
 * mark the forum gives its idea, in the wide tier and in the phone's Admin
 * areas menu, both drawn by the one shared partial. The menu's trigger and the
 * section tabs keep their words alone.
 */
final class AppConsoleMarksTest extends TestCase
{
    /** Area label => registry name, in the tier's order. */
    private const AREAS = [
        'Overview' => 'overview',
        'Moderation' => 'shield',
        'Content' => 'boards',
        'People' => 'roles',
        'Members' => 'users',
        'Appearance' => 'sun',
        'Notifications' => 'bell',
        'Integrations' => 'integrations',
        'Packages' => 'packages',
        'Features' => 'features',
        'Settings' => 'settings',
    ];

    private const MENUS = [
        'the wide tier' => '//nav[@data-admin-tier]',
        'the phone menu' => '//nav[@data-admin-mobile-areas]',
    ];

    public function test_every_area_link_leads_with_its_mark(): void
    {
        $this->actingAs($this->makeAdmin(['username' => 'console_marks_admin']));
        $page = $this->get('/admin');
        $this->assertStatus(200, $page);
        $dom = $this->dom($page->body());

        foreach (self::MENUS as $menu => $nav) {
            $items = $dom->query($nav . '/*');
            self::assertSame(count(self::AREAS), $items->length, $menu . ' offers every area');
            $index = 0;
            foreach (self::AREAS as $label => $icon) {
                $item = $items->item($index++);
                self::assertInstanceOf(DOMElement::class, $item, $menu . ': ' . $label);
                $this->assertLeadsWithMark($item, $icon, $menu . ': ' . $label);
                self::assertSame($label, self::text($item), $menu . ': the item reads its label alone');
            }
            $current = $items->item(0);
            self::assertInstanceOf(DOMElement::class, $current);
            self::assertSame('span', $current->localName, $menu . ': the current area links nowhere');
            self::assertTrue(self::hasClass($current, 'is-active'), $menu);
            self::assertSame('page', $current->getAttribute('aria-current'), $menu);
        }

        $trigger = $this->only($dom, '//summary[@data-admin-current-area]');
        $children = self::elementChildren($trigger);
        self::assertSame(['span', 'strong', 'svg'], array_map(static fn (DOMElement $child): string => $child->localName, $children));
        self::assertSame('Admin areas', self::text($children[0]));
        self::assertSame('Overview', self::text($children[1]));
        self::assertTrue(self::hasClass($children[2], 'icon-chevron-down'), 'The trigger keeps its chevron alone.');
        self::assertSame(1, $dom->query('.//*[local-name()="svg"]', $trigger)->length, 'The trigger keeps its words.');

        $tabs = $this->only($dom, '//nav[contains(concat(" ", normalize-space(@class), " "), " admin-tabs ")]');
        self::assertSame(0, $dom->query('.//*[local-name()="svg"]', $tabs)->length, 'The section tabs keep their words.');
    }

    public function test_a_disabled_area_keeps_its_mark_and_its_note(): void
    {
        (new SettingRepository($this->db))->set('features', [
            'package_registry' => false,
            'server_extensions' => false,
        ]);
        $this->actingAs($this->makeAdmin(['username' => 'console_marks_dark']));
        $page = $this->get('/admin');
        $this->assertStatus(200, $page);
        $dom = $this->dom($page->body());

        foreach (self::MENUS as $menu => $nav) {
            $item = $this->only(
                $dom,
                $nav . '/span[contains(concat(" ", normalize-space(@class), " "), " is-disabled ")]'
                    . '[@aria-disabled="true"][@data-destination="/admin/packages"]',
            );
            $children = self::elementChildren($item);
            self::assertCount(3, $children, $menu);
            [$mark, $label, $note] = $children;
            self::assertSame('svg', $mark->localName, $menu . ': Packages leads with its mark');
            self::assertTrue(self::hasClass($mark, 'label-mark'), $menu);
            self::assertTrue(self::hasClass($mark, 'icon-packages'), $menu);
            self::assertSame('true', $mark->getAttribute('aria-hidden'), $menu);
            self::assertTrue(self::hasClass($label, 'subnav-item-label'), $menu);
            self::assertSame('Packages', self::text($label), $menu);
            self::assertTrue(self::hasClass($note, 'subnav-item-note'), $menu);
            self::assertSame('Disabled until the feature flag is enabled', self::text($note), $menu);
        }
        self::assertStringNotContainsString('href="/admin/packages"', $page->body());
    }

    public function test_a_board_moderator_sees_the_moderation_mark_alone(): void
    {
        $this->makeAdmin(['username' => 'console_marks_setup']);
        $board = $this->makeBoard($this->makeCategory('Console marks'), ['name' => 'Console marks']);
        $warden = $this->makeUser(['username' => 'console_marks_warden']);
        (new BoardModeratorRepository($this->db))->assign((int) $board['id'], (int) $warden['id']);
        $this->actingAs($warden);

        $page = $this->get('/mod/reports');
        $this->assertStatus(200, $page);
        $dom = $this->dom($page->body());
        foreach (self::MENUS as $menu => $nav) {
            $item = $this->only($dom, $nav . '/*');
            self::assertSame('span', $item->localName, $menu);
            self::assertTrue(self::hasClass($item, 'is-active'), $menu);
            self::assertSame('Moderation', self::text($item), $menu);
            $this->assertLeadsWithMark($item, 'shield', $menu);
            self::assertSame(
                1,
                $dom->query($nav . '//*[local-name()="svg"][contains(concat(" ", normalize-space(@class), " "), " label-mark ")]')->length,
                $menu . ' draws one mark',
            );
        }
    }

    public function test_the_branding_preview_draws_the_members_marks(): void
    {
        $this->actingAs($this->makeAdmin(['username' => 'console_marks_brand']));
        $page = $this->get('/admin/branding');
        $this->assertStatus(200, $page);
        $dom = $this->dom($page->body());

        $row = $this->only(
            $dom,
            '//nav[contains(concat(" ", normalize-space(@class), " "), " brand-preview-rail ")]'
                . '/a[contains(concat(" ", normalize-space(@class), " "), " board-rail-item ")]',
        );
        $this->assertLeadsWithMark($row, 'number-symbol', 'The sample board row');
        $children = self::elementChildren($row);
        self::assertTrue(self::hasClass($children[1], 'board-rail-name'), 'The name follows the mark, as in the rail.');
        self::assertSame('General discussion', self::text($children[1]));

        $pill = $this->only(
            $dom,
            '//div[contains(concat(" ", normalize-space(@class), " "), " brand-preview-content ")]'
                . '//span[contains(concat(" ", normalize-space(@class), " "), " chip-decision_made ")]',
        );
        self::assertTrue(self::hasClass($pill, 'chip'));
        $mark = $pill->firstElementChild;
        self::assertInstanceOf(DOMElement::class, $mark);
        self::assertSame('svg', $mark->localName, 'The sample pill leads with its mark.');
        self::assertTrue(self::hasClass($mark, 'icon-decision'));
        self::assertSame('true', $mark->getAttribute('aria-hidden'));
        self::assertSame('Decision', self::text($pill));
    }

    private function assertLeadsWithMark(DOMElement $item, string $icon, string $label): void
    {
        $mark = $item->firstElementChild;
        self::assertInstanceOf(DOMElement::class, $mark, $label);
        self::assertSame('svg', $mark->localName, $label . ' leads with a mark');
        self::assertTrue(self::hasClass($mark, 'label-mark'), $label);
        self::assertTrue(self::hasClass($mark, 'icon-' . $icon), $label . ' leads with icon-' . $icon);
        self::assertSame('true', $mark->getAttribute('aria-hidden'), $label);
        self::assertSame('', trim((string) $mark->previousSibling?->textContent), $label . ': nothing precedes the mark');
    }

    /** @return list<DOMElement> */
    private static function elementChildren(DOMElement $element): array
    {
        $children = [];
        foreach ($element->childNodes as $child) {
            if ($child instanceof DOMElement) {
                $children[] = $child;
            }
        }

        return $children;
    }

    private function only(DOMXPath $dom, string $query): DOMElement
    {
        $nodes = $dom->query($query);
        self::assertSame(1, $nodes->length, $query);
        $node = $nodes->item(0);
        self::assertInstanceOf(DOMElement::class, $node, $query);

        return $node;
    }

    private static function text(DOMElement $element): string
    {
        return trim(preg_replace('/\s+/', ' ', $element->textContent) ?? '');
    }

    private function dom(string $html): DOMXPath
    {
        $document = new DOMDocument();
        $previous = libxml_use_internal_errors(true);
        $document->loadHTML($html);
        libxml_clear_errors();
        libxml_use_internal_errors($previous);

        return new DOMXPath($document);
    }

    private static function hasClass(DOMElement $element, string $class): bool
    {
        return in_array($class, preg_split('/\s+/', trim($element->getAttribute('class'))) ?: [], true);
    }
}
