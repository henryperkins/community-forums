import { expect, type Locator, type Page } from '@playwright/test';

export async function openPostingIdentity(form: Locator) {
  const details = form.locator('details.writing-identity');
  if (await details.count() && !await details.evaluate(node => (node as HTMLDetailsElement).open)) {
    await details.locator('summary').click();
  }
}

export async function openTopicDetails(form: Locator) {
  const details = form.locator('details[data-compose-details]');
  if (await details.count() && !await details.evaluate(node => (node as HTMLDetailsElement).open)) {
    // Only the section's own summary: More tags nests a second one inside it.
    await details.locator(':scope > summary').click();
  }
}

export async function openBoardTopic(page: Page) {
  const link = page.locator('[data-board-new-topic]:visible, [data-board-new-topic-fab]:visible').first();
  await expect(link).toHaveAttribute('href', /\/compose\?.*origin=board/);
  await link.click();
  const form = page.locator('#compose-topic-form');
  await expect(form).toBeVisible();
  await expect(form).toHaveAttribute('data-compose-fixed-board', /^\d+$/);
  return form;
}

export async function chooseInsert(form: Locator, tool: string) {
  const toggle = form.getByRole('button', { name: 'Insert', exact: true });
  if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
  await form.locator('[data-composer-tool="' + tool + '"]').click();
}

export async function emulateSoftwareKeyboard(page: Page, keyboardHeight: number, offsetTop = 0): Promise<void> {
  await page.addInitScript((options: { height: number; offsetTop: number }) => {
    const layoutHeight = Object.getOwnPropertyDescriptor(VisualViewport.prototype, 'height')!.get!;
    const layoutOffset = Object.getOwnPropertyDescriptor(VisualViewport.prototype, 'offsetTop')?.get;
    let raised = false;
    Object.defineProperty(VisualViewport.prototype, 'height', {
      configurable: true,
      get(this: VisualViewport) {
        const full = layoutHeight.call(this) as number;
        return raised ? Math.max(0, full - options.height) : full;
      },
    });
    // Safari can scroll the visual viewport while the layout viewport, and
    // position:fixed, stay put. The offset is layout-viewport coordinates.
    if (layoutOffset && options.offsetTop) {
      Object.defineProperty(VisualViewport.prototype, 'offsetTop', {
        configurable: true,
        get(this: VisualViewport) {
          const base = layoutOffset.call(this) as number;
          return raised ? base + options.offsetTop : base;
        },
      });
    }
    const takesText = (node: Element | null): boolean => !!node && (
      node.matches('textarea, input:not([type="button"], [type="checkbox"], [type="radio"], [type="submit"], [type="hidden"])')
      || (node as HTMLElement).isContentEditable
    );
    const sync = (): void => {
      const next = takesText(document.activeElement);
      if (next === raised) return;
      raised = next;
      window.visualViewport!.dispatchEvent(new Event('resize'));
    };
    // A focus move settles before the keyboard reacts to it.
    document.addEventListener('focusin', () => window.setTimeout(sync, 0), true);
    document.addEventListener('focusout', () => window.setTimeout(sync, 0), true);
  }, { height: keyboardHeight, offsetTop });
}
