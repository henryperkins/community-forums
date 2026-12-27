import { defaultValueCtx, Editor, editorViewCtx, remarkStringifyOptionsCtx, rootCtx } from '@milkdown/core';
import { listener, listenerCtx } from '@milkdown/plugin-listener';
import { history } from '@milkdown/plugin-history';
import {
  bulletListSchema,
  commonmark,
  imageSchema,
  listItemSchema,
  orderedListSchema,
  toggleEmphasisCommand,
  toggleInlineCodeCommand,
  toggleStrongCommand,
} from '@milkdown/preset-commonmark';
import { extendListItemSchemaForTask, gfm, toggleStrikethroughCommand } from '@milkdown/preset-gfm';
import { toggleMark } from '@milkdown/prose/commands';
import { closeHistory, isHistoryTransaction } from '@milkdown/prose/history';
import { Slice, type Node as ProseMirrorNode } from '@milkdown/prose/model';
import { Plugin, PluginKey, TextSelection } from '@milkdown/prose/state';
import { Decoration, DecorationSet, type EditorView } from '@milkdown/prose/view';
import { $prose, callCommand, getMarkdown, insert, markdownToSlice, replaceAll } from '@milkdown/utils';

type RememberedSelection = {
  start: number;
  end: number;
  sourceMode?: boolean;
};

type LinkContext = {
  text: string;
  href: string;
  isExistingLink: boolean;
  start: number;
  end: number;
  sourceMode: boolean;
};

type FallbackAdapter = {
  getMarkdown(): string;
  setMarkdown(markdown: string, options?: { silent?: boolean }): void;
  insertMarkdown(markdown: string): void;
  insertTrigger(token: string): void;
  slashState(): SlashState | null;
  replaceSelection(markdown: string): void;
  rememberSelection(): RememberedSelection;
  restoreSelection?(mark: RememberedSelection): void;
  replaceRememberedSelection(mark: RememberedSelection, markdown: string): void;
  replacePendingUpload(token: string, markdown: string, options?: { signal?: AbortSignal }): Promise<boolean>;
  focus(): void;
  activeTextbox?(): HTMLElement;
  onChange(callback: (markdown: string) => void): void;
  setDisabled(disabled: boolean): void;
  enterShouldSubmit(): boolean;
  isSourceMode(): boolean;
  referenceState(): ReferenceState | null;
  replaceReferenceSelection(state: ReferenceState, item: ComposerSuggestionItem): void;
  selectionLinkContext?(): LinkContext;
  applyLink?(input: { text: string; href: string; start?: number; end?: number }): boolean;
};

type ReferenceState = {
  trigger: '@' | '#' | ':';
  query: string;
  start: number;
  end: number;
};

type SlashState = {
  raw: string;
  query: string;
  start: number;
  end: number;
};

type MarkdownAction = {
  label?: string;
  before?: string;
  after?: string;
  prefix?: string;
  active?: string;
};

type ComposerSuggestionItem = {
  type?: string;
  label?: string;
  token?: string;
  url?: string;
  markdown?: string;
};

type InternalPasteTarget = {
  path: string;
  query: string;
  fallbackMarkdown: string;
};

type TextRange = {
  from: number;
  to: number;
};

type BareImageMarkdown = {
  alt: string;
  src: string;
};

const MAX_NOTIFYING_MENTIONS = 10;
const chipPluginKey = 'retroboards-composer-chips';

// Pending upload destinations are transport state, never network image URLs.
const pendingImageSchema = imageSchema.extendSchema(previous => ctx => {
  const base = previous(ctx);
  return {
    ...base,
    parseMarkdown: {
      ...base.parseMarkdown,
      runner(state, node, type) {
        // Remark represents absent image text as null; the schema requires strings.
        state.addNode(type, { src: node.url, alt: node.alt ?? '', title: node.title ?? '' });
      },
    },
    toDOM(node) {
      if (/^rbup-[a-z0-9]+-[a-z0-9]+$/.test(String(node.attrs.src || ''))) {
        return ['span', { class: 'composer-pending-image' }, 'Image attachment pending…'];
      }
      return base.toDOM!(node);
    },
  };
});
// ProseMirror validates attributes at creation as well as at clipboard/JSON input.
// Milkdown 7.21's Markdown and task-DOM parsers supply spread as a string despite
// declaring it boolean. Normalize the parsers, retaining the schema validators.
const typedListItemSchema = extendListItemSchemaForTask.extendSchema(previous => ctx => {
  const base = previous(ctx);
  return {
    ...base,
    parseDOM: base.parseDOM?.map(rule => ({
      ...rule,
      getAttrs(dom) {
        const attrs = rule.getAttrs?.(dom);
        if (!attrs) return attrs ?? null;
        return { ...attrs, spread: typeof attrs.spread === 'string' ? attrs.spread === 'true' : attrs.spread };
      },
    })),
    parseMarkdown: {
      ...base.parseMarkdown,
      runner(state, node, type) {
        state.openNode(type, {
          label: node.label != null ? `${node.label}.` : '•',
          listType: node.label != null ? 'ordered' : 'bullet',
          spread: node.spread ?? true,
          checked: node.checked ?? null,
        });
        state.next(node.children);
        state.closeNode();
      },
    },
    toMarkdown: {
      ...base.toMarkdown,
      runner(state, node) {
        if (node.attrs.checked == null) {
          base.toMarkdown.runner(state, node);
          return;
        }
        state.openNode('listItem', undefined, {
          label: node.attrs.label,
          listType: node.attrs.listType,
          spread: node.attrs.spread,
          checked: node.attrs.checked,
        });
        state.next(node.content);
        state.closeNode();
      },
    },
  };
});
const typedBulletListSchema = bulletListSchema.extendSchema(previous => ctx => {
  const base = previous(ctx);
  return {
    ...base,
    parseMarkdown: {
      ...base.parseMarkdown,
      runner(state, node, type) {
        state.openNode(type, { spread: node.spread ?? false }).next(node.children).closeNode();
      },
    },
  };
});
const typedOrderedListSchema = orderedListSchema.extendSchema(previous => ctx => {
  const base = previous(ctx);
  return {
    ...base,
    parseDOM: base.parseDOM?.map(rule => ({
      ...rule,
      getAttrs(dom) {
        const attrs = rule.getAttrs?.(dom);
        if (!attrs) return attrs ?? null;
        return { ...attrs, spread: typeof attrs.spread === 'string' ? attrs.spread === 'true' : attrs.spread };
      },
    })),
    parseMarkdown: {
      ...base.parseMarkdown,
      runner(state, node, type) {
        state.openNode(type, { spread: node.spread ?? true, order: node.start ?? 1 }).next(node.children).closeNode();
      },
    },
    toMarkdown: {
      ...base.toMarkdown,
      runner(state, node) {
        state.openNode('list', undefined, {
          ordered: true, start: node.attrs.order ?? 1, spread: node.attrs.spread,
        }).next(node.content).closeNode();
      },
    },
  };
});
const uploadCommonmark = commonmark.filter(plugin => ![
  imageSchema[0], imageSchema[1], listItemSchema[0], listItemSchema[1],
  bulletListSchema[0], bulletListSchema[1], orderedListSchema[0], orderedListSchema[1],
].includes(plugin));
const typedGfm = gfm.filter(plugin => plugin !== extendListItemSchemaForTask[0] && plugin !== extendListItemSchemaForTask[1]);

function isCodeText(node: ProseMirrorNode, parent: ProseMirrorNode | null): boolean {
  if (parent?.type.spec.code) {
    return true;
  }
  return node.marks.some((mark) => mark.type.name === 'inlineCode' || mark.type.name === 'code');
}

function sameOriginPath(value: string): string {
  try {
    const url = new URL(value, window.location.origin);
    if (url.origin !== window.location.origin) {
      return '';
    }
    return url.pathname + url.hash;
  } catch {
    return '';
  }
}

function isInternalReferencePath(path: string): boolean {
  return /^\/c\/[A-Za-z0-9_-]+$/.test(path)
    || /^\/tags\/[A-Za-z0-9_-]+$/.test(path)
    || /^\/t\/\d+-[A-Za-z0-9-]+(?:#p\d+)?$/.test(path);
}

function markdownLabel(label: string): string {
  return label.replace(/\\/g, '\\\\').replace(/\[/g, '\\[').replace(/\]/g, '\\]');
}

function normalizeSerializedMarkdown(markdown: string): string {
  return markdown.replace(/\n+$/, '');
}

function buildChipDecorations(doc: ProseMirrorNode, placeholder: string): DecorationSet {
  const first = doc.firstChild;
  if (placeholder && doc.childCount === 1 && first?.type.name === 'paragraph' && first.content.size === 0) {
    return DecorationSet.create(doc, [Decoration.node(0, first.nodeSize, { 'data-placeholder': placeholder })]);
  }

  const decorations: Decoration[] = [];
  let mentionCount = 0;

  doc.descendants((node, pos, parent) => {
    if (!node.isText || !node.text) {
      return true;
    }

    const text = node.text;
    const link = node.marks.find((mark) => mark.type.name === 'link');
    if (link) {
      const path = sameOriginPath(String(link.attrs.href || ''));
      if (isInternalReferencePath(path)) {
        decorations.push(Decoration.inline(pos, pos + text.length, { class: 'composer-chip' }));
      }
      return true;
    }

    if (isCodeText(node, parent)) {
      return true;
    }

    const mentionPattern = /(^|[^\w@])@([A-Za-z0-9_]{1,32})\b/g;
    let match: RegExpExecArray | null;
    while ((match = mentionPattern.exec(text)) !== null) {
      const prefixLength = match[1]?.length ?? 0;
      const from = pos + match.index + prefixLength;
      const to = from + match[2].length + 1;
      mentionCount += 1;
      decorations.push(Decoration.inline(from, to, {
        class: mentionCount > MAX_NOTIFYING_MENTIONS ? 'composer-chip composer-mention-chip is-muted' : 'composer-chip composer-mention-chip',
      }));
    }

    return true;
  });

  return DecorationSet.create(doc, decorations);
}

function richComposerPlugin(adapter: MilkdownComposerAdapter) {
  return $prose(() => new Plugin({
    key: new PluginKey(chipPluginKey),
    appendTransaction(transactions) {
      // A toolbar command can change the document without a native input
      // event. Source and Submit must see that edit even before the listener
      // runs. Publish clipboard, drop and history edits immediately as well
      // so a late draft or a quick Undo cannot supersede them.
      // Match Milkdown's change listener. Its heading IDs and list numbering
      // are housekeeping, and must not supersede a pending draft restore.
      const edits = transactions.filter(tr => tr.docChanged && tr.getMeta('addToHistory') !== false);
      if (edits.length) {
        const immediate = edits.some(tr =>
          isHistoryTransaction(tr) || ['paste', 'cut', 'drop'].includes(tr.getMeta('uiEvent')));
        adapter.noteRichChange(immediate);
      }
      return null;
    },
    view() {
      return {
        update(view, previousState) {
          if (!previousState.selection.eq(view.state.selection)
            || previousState.storedMarks !== view.state.storedMarks
            || previousState.doc !== view.state.doc) {
            adapter.notifyToolbarState();
          }
        },
      };
    },
    props: {
      decorations(state) {
        return buildChipDecorations(state.doc, adapter.ta.placeholder);
      },
      handleKeyDown(_view, event) {
        adapter.notePlainPasteIntent(event);
        return false;
      },
      handlePaste(view, event) {
        return adapter.handlePaste(view, event);
      },
    },
  }));
}

class MilkdownComposerAdapter {
  readonly ta: HTMLTextAreaElement;

  private editor: Editor | null = null;
  private ready: Promise<void>;
  private editorMounted = false;
  private changeHandlers: Array<(markdown: string) => void> = [];
  private richMode = true;
  private dirty = false;
  private failed = false;
  private destroyed = false;
  private silentSyncDepth = 0;
  private suppressedMarkdown: string | null = null;
  private editSeq = 0;
  private sourceInput: () => void;
  private readonly richInput = () => this.noteRichChange(true);
  private host: HTMLDivElement;
  private toggle: HTMLButtonElement;
  private wasRequired: boolean;
  private pasteSeq = 0;
  private plainPasteIntent = false;

  constructor(
    private form: HTMLFormElement,
    private textarea: HTMLTextAreaElement,
    private fallback: FallbackAdapter,
  ) {
    this.ta = textarea;
    this.wasRequired = textarea.required;
    // A member may already be writing while the lazy module downloads. Keep
    // that native editor, focus and selection intact until they choose Rich text.
    this.richMode = document.activeElement !== textarea;
    this.host = document.createElement('div');
    this.host.className = 'wysiwyg-composer';
    this.host.hidden = !this.richMode;

    this.toggle = document.createElement('button');
    this.toggle.type = 'button';
    // A compact editor-mode control, not a generic secondary button: as a
    // btn-secondary sitting after the body it read as a standalone shelf
    // competing with Preview/Cancel/Send. The shell offers a named slot in the
    // formatting row for it; the old position is kept as a fallback so an
    // older cached shell still gets a working toggle.
    this.toggle.className = 'composer-mode-toggle wysiwyg-source-toggle';
    this.toggle.textContent = this.richMode ? 'Source' : 'Rich text';

    textarea.parentNode?.insertBefore(this.host, textarea);
    const modeSlot = form.querySelector<HTMLElement>('[data-composer-mode-slot]');
    if (modeSlot) {
      modeSlot.appendChild(this.toggle);
    } else {
      textarea.parentNode?.insertBefore(this.toggle, textarea.nextSibling);
    }
    if (this.richMode) {
      textarea.classList.add('is-wysiwyg-source-hidden');
      textarea.required = false;
    }
    this.toggle.addEventListener('click', () => this.toggleSourceMode());

    this.sourceInput = () => {
      if (this.richMode || this.destroyed) {
        return;
      }
      this.editSeq += 1;
      this.dirty = true;
      this.emit(this.textarea.value);
    };
    this.host.addEventListener('input', this.richInput, true);
    textarea.addEventListener('input', this.sourceInput);

    this.ready = this.createEditor();
  }

  isReady(): boolean {
    return this.editorMounted && !this.destroyed && !this.failed;
  }

  whenReady(): Promise<void> {
    return this.ready;
  }

  activeTextbox(): HTMLElement {
    if (!this.richMode || this.failed || this.destroyed) {
      return this.textarea;
    }
    return this.host.querySelector<HTMLElement>('.ProseMirror') || this.host;
  }

  getMarkdown(): string {
    if (this.failed || this.destroyed) {
      return this.fallback.getMarkdown();
    }
    if (!this.richMode || !this.dirty) {
      return this.textarea.value;
    }
    try {
      return this.editor ? normalizeSerializedMarkdown(this.editor.action(getMarkdown())) : this.textarea.value;
    } catch {
      return this.textarea.value;
    }
  }

  setMarkdown(markdown: string, options?: { silent?: boolean }): void {
    const value = markdown || '';
    const silent = Boolean(options?.silent);
    const targetSeq = ++this.editSeq;
    this.dirty = !silent;
    this.writeTextarea(value, !silent);
    if (!silent) {
      this.emit(this.textarea.value);
    }
    if (this.destroyed || this.failed) {
      return;
    }
    this.ready.then(() => {
      if (this.destroyed || this.failed || !this.editor || targetSeq !== this.editSeq) {
        return;
      }
      if (silent) {
        this.silentSyncDepth += 1;
        this.suppressedMarkdown = normalizeSerializedMarkdown(value);
      }
      try {
        // Replacing the state also rebuilds Milkdown's wrapper. Detaching
        // the focused view blurs it, dismissing a phone keyboard if a draft
        // arrives just after the first tap. Check at replacement time so a
        // member who has since left the editor keeps their new focus.
        const view = silent && this.richMode ? this.currentView() : null;
        const editing = view && document.activeElement === view.dom;
        this.editor.action(replaceAll(value, true));
        if (editing && document.activeElement === document.body && view.dom.isConnected && view.dom.isContentEditable) {
          view.focus();
        }
      } finally {
        if (silent) {
          this.silentSyncDepth = Math.max(0, this.silentSyncDepth - 1);
          window.setTimeout(() => {
            if (targetSeq === this.editSeq) {
              this.suppressedMarkdown = null;
            }
          }, 0);
        }
      }
      this.notifyToolbarState();
    }).catch(() => {});
  }

  insertMarkdown(markdown: string): void {
    this.replaceSelection(markdown);
  }

  insertTrigger(token: string): void {
    if (this.isSourceMode()) {
      this.fallback.insertTrigger(token);
      return;
    }
    const view = this.currentView();
    if (!view) return;
    const { $from, from, to } = view.state.selection;
    const before = $from.parent.textBetween(0, $from.parentOffset, '', '\n');
    const text = (before && !/[\s(]$/.test(before) ? ' ' : '') + token;
    const tr = view.state.tr.insertText(text, from, to);
    view.dispatch(closeHistory(tr.setSelection(TextSelection.create(tr.doc, from + text.length))));
    this.dirty = true;
    this.syncRichMarkdown();
    view.focus();
  }

  replaceSelection(markdown: string): void {
    if (!this.richMode || this.failed || this.destroyed) {
      this.fallback.replaceSelection(markdown);
      return;
    }
    this.editSeq += 1;
    this.suppressedMarkdown = null;
    this.dirty = true;
    this.ready.then(() => {
      if (this.destroyed || this.failed || !this.editor) {
        return;
      }
      this.editor.action(insert(markdown));
      // Upload policy failures can be visible immediately. Persist their marker
      // to canonical Markdown before a member reloads, not on listener debounce.
      this.syncRichMarkdown();
    }).catch(() => {
      if (!this.destroyed) {
        this.fallback.replaceSelection(markdown);
      }
    });
  }

  async replacePendingUpload(token: string, markdown: string, options?: { signal?: AbortSignal }): Promise<boolean> {
    try {
      await this.ready;
      if (this.destroyed || options?.signal?.aborted) return false;
      if (!this.richMode || this.failed) {
        const replaced = await this.fallback.replacePendingUpload(token, markdown, options);
        if (replaced) { this.dirty = true; this.emit(this.textarea.value); }
        return replaced;
      }
      const imageSrc = this.bareImageMarkdown(token)?.src || token;
      const view = this.currentView();
      const range = view ? this.findImageRangeBySrc(view, imageSrc) || this.findRecentTextRange(view, token) : null;
      if (!range || !this.editor || options?.signal?.aborted) return false;
      this.dirty = true;
      this.editor.action(ctx => {
        // No await between cancellation check and the actual transaction.
        const slice = markdownToSlice(markdown)(ctx);
        view!.dispatch(closeHistory(view!.state.tr.replace(range.from, range.to, slice)));
        const image = this.bareImageMarkdown(markdown);
        if (image) this.clearGeneratedImageTitle(view!, image);
      });
      const canonical = this.getMarkdown();
      this.writeTextarea(canonical);
      this.emit(canonical);
      const image = this.bareImageMarkdown(markdown);
      return image ? this.findImageRangeBySrc(view!, image.src) !== null
        : !canonical.includes(token);
    } catch {
      return false;
    }
  }

  focus(): void {
    if (!this.richMode || this.failed || this.destroyed) {
      this.textarea.focus();
      return;
    }
    const editor = this.host.querySelector<HTMLElement>('.ProseMirror');
    (editor || this.host).focus();
  }

  onChange(callback: (markdown: string) => void): void {
    this.changeHandlers.push(callback);
  }

  setDisabled(disabled: boolean): void {
    this.fallback.setDisabled(disabled);
    const editor = this.host.querySelector<HTMLElement>('.ProseMirror');
    if (editor) {
      editor.setAttribute('contenteditable', disabled ? 'false' : 'true');
    }
    this.toggle.disabled = disabled;
  }

  // A keyboard command can precede WebKit's selectionchange notification.
  // Capture the range the member actually selected before opening a dialog.
  private activeSelection(view: EditorView) {
    const dom = view.dom.ownerDocument.getSelection();
    if (view.hasFocus() && dom?.rangeCount) {
      const range = dom.getRangeAt(0);
      if (view.dom.contains(range.startContainer) && view.dom.contains(range.endContainer)) {
        const start = view.posAtDOM(range.startContainer, range.startOffset);
        const end = view.posAtDOM(range.endContainer, range.endOffset);
        if (start !== view.state.selection.from || end !== view.state.selection.to) {
          return TextSelection.between(view.state.doc.resolve(start), view.state.doc.resolve(end));
        }
      }
    }
    return view.state.selection;
  }

  rememberSelection(): RememberedSelection {
    if (!this.richMode || this.failed || this.destroyed) {
      return { ...this.fallback.rememberSelection(), sourceMode: true };
    }
    const view = this.currentView();
    if (!view) {
      return { ...this.fallback.rememberSelection(), sourceMode: true };
    }
    const { from, to } = this.activeSelection(view);
    return { start: from, end: to, sourceMode: false };
  }

  restoreSelection(mark: RememberedSelection): void {
    if (!mark) {
      this.focus();
      return;
    }
    if (!this.richMode || this.failed || this.destroyed) {
      if (this.fallback.restoreSelection) {
        this.fallback.restoreSelection(mark);
        return;
      }
      const len = this.textarea.value.length;
      const start = Math.max(0, Math.min(len, mark.start || 0));
      const end = Math.max(start, Math.min(len, mark.end || start));
      this.textarea.focus();
      this.textarea.selectionStart = start;
      this.textarea.selectionEnd = end;
      return;
    }
    const view = this.currentView();
    if (!view) {
      this.focus();
      return;
    }
    if (mark.sourceMode === true) {
      this.focus();
      return;
    }
    try {
      const max = view.state.doc.content.size;
      const from = Math.max(0, Math.min(max, mark.start));
      const to = Math.max(from, Math.min(max, mark.end));
      view.focus();
      const tr = view.state.tr.setSelection(TextSelection.create(view.state.doc, from, to));
      view.dispatch(tr.scrollIntoView());
    } catch {
      this.focus();
    }
  }

  replaceRememberedSelection(mark: RememberedSelection, markdown: string): void {
    if (!this.richMode || this.failed || this.destroyed) {
      this.textarea.selectionStart = mark.start;
      this.textarea.selectionEnd = mark.end;
      this.fallback.replaceRememberedSelection(mark, markdown);
      return;
    }
    const view = this.currentView();
    const max = view ? view.state.doc.content.size : mark.end;
    const from = Math.max(0, Math.min(max, mark.start));
    const to = Math.max(from, Math.min(max, mark.end));
    this.replaceEditorRangeWithMarkdown({ from, to }, markdown, true);
  }

  selectionCoords(): { left: number; top: number; bottom: number } | null {
    if (!this.richMode || this.failed || this.destroyed) {
      return null;
    }
    const view = this.currentView();
    if (!view) {
      return null;
    }
    try {
      const pos = Math.max(0, Math.min(view.state.doc.content.size, view.state.selection.from));
      const coords = view.coordsAtPos(pos);
      return { left: coords.left, top: coords.top, bottom: coords.bottom };
    } catch {
      return null;
    }
  }

  selectionLinkContext(): LinkContext {
    if (!this.richMode || this.failed || this.destroyed) {
      if (this.fallback.selectionLinkContext) {
        return this.fallback.selectionLinkContext();
      }
      const start = this.textarea.selectionStart || 0;
      const end = this.textarea.selectionEnd || start;
      return {
        text: this.textarea.value.slice(start, end),
        href: '',
        isExistingLink: false,
        start,
        end,
        sourceMode: true,
      };
    }
    const view = this.currentView();
    if (!view) {
      return { text: '', href: '', isExistingLink: false, start: 0, end: 0, sourceMode: false };
    }
    const { doc, schema } = view.state;
    const selection = this.activeSelection(view);
    const { $from, $to, from, to } = selection;
    if ($from.sameParent($to)) {
      // Coalesce adjoining text nodes with the same link. A different mark
      // (bold/italic) may split a single destination into multiple text nodes.
      const ranges: Array<{ start: number; end: number; href: string }> = [];
      $from.parent.forEach((node, offset) => {
        const mark = node.marks.find(item => item.type === schema.marks.link);
        if (!node.isText || !mark) return;
        const start = $from.start() + offset, end = start + node.nodeSize;
        const last = ranges.at(-1), href = String(mark.attrs.href);
        if (last && last.end === start && last.href === href) last.end = end;
        else ranges.push({ start, end, href });
      });
      const range = ranges.find(item => from >= item.start && to <= item.end);
      if (range) {
        return { ...range, text: doc.textBetween(range.start, range.end), isExistingLink: true, sourceMode: false };
      }
    }
    return {
      text: doc.textBetween(selection.from, selection.to, '\n', '\n'),
      href: '',
      isExistingLink: false,
      start: selection.from,
      end: selection.to,
      sourceMode: false,
    };
  }

  applyLink(input: { text: string; href: string; start?: number; end?: number }): boolean {
    const label = String(input.text || '');
    const href = String(input.href || '').trim();
    if (!label || !href) {
      return false;
    }
    if (!this.richMode || this.failed || this.destroyed) {
      if (this.fallback.applyLink) {
        return this.fallback.applyLink(input);
      }
      return false;
    }
    const view = this.currentView();
    if (!view) {
      return false;
    }
    const linkType = view.state.schema.marks.link;
    if (!linkType) {
      return false;
    }
    const max = view.state.doc.content.size;
    const from = Math.max(0, Math.min(max, typeof input.start === 'number' ? input.start : view.state.selection.from));
    const to = Math.max(from, Math.min(max, typeof input.end === 'number' ? input.end : view.state.selection.to));
    const mark = linkType.create({ href });
    const textNode = view.state.schema.text(label, [mark]);
    const tr = view.state.tr.replaceWith(from, to, textNode);
    const afterPos = from + label.length;
    tr.setSelection(TextSelection.create(tr.doc, afterPos));
    tr.removeStoredMark(linkType);
    view.dispatch(closeHistory(tr.scrollIntoView()));
    this.editSeq += 1;
    this.suppressedMarkdown = null;
    this.dirty = true;
    this.syncRichMarkdown();
    view.focus();
    return true;
  }

  enterShouldSubmit(): boolean {
    if (this.isSourceMode()) {
      return this.fallback.enterShouldSubmit();
    }
    const view = this.currentView();
    if (!view) {
      return this.fallback.enterShouldSubmit();
    }
    const { selection } = view.state;
    for (let depth = selection.$from.depth; depth >= 0; depth--) {
      const node = selection.$from.node(depth);
      const name = node.type.name;
      if (name === 'list_item' || name === 'listItem' || name === 'blockquote' || node.type.spec.code) {
        return false;
      }
    }
    const marks = view.state.storedMarks || selection.$from.marks();
    return !marks.some((mark) => mark.type.name === 'inlineCode' || mark.type.name === 'code');
  }

  isSourceMode(): boolean {
    return !this.richMode || this.failed || this.destroyed;
  }

  isActionActive(key: string, _action: MarkdownAction): boolean | null {
    if (this.isSourceMode()) {
      return null;
    }
    const view = this.currentView();
    if (!view) {
      return null;
    }

    if (key === 'spoiler') {
      // Spoilers remain literal delimiters in Milkdown. Inspect only the current
      // text block, preserving offsets and excluding code and inline atoms.
      const { $from, $to } = view.state.selection;
      if (!$from.sameParent($to) || $from.parent.type.spec.code) {
        return false;
      }
      let text = '';
      $from.parent.forEach((node) => {
        text += node.isText && !isCodeText(node, $from.parent)
          ? node.text
          : '\0'.repeat(node.nodeSize);
      });
      for (const match of text.matchAll(/\|\|(?=[^\s\0])([^\0]*?[^\s\0])\|\|/g)) {
        const start = match.index! + 2;
        const end = start + match[1].length;
        if ($from.parentOffset >= start && $to.parentOffset <= end) {
          return true;
        }
      }
      return false;
    }

    const markNames: Record<string, string[]> = {
      bold: ['strong'],
      italic: ['emphasis', 'em'],
      strike: ['strike_through', 'strikethrough', 'strike'],
      code: ['inlineCode', 'code'],
      link: ['link'],
    };
    const names = markNames[key];
    if (names) {
      const marks = view.state.selection.empty
        ? (view.state.storedMarks || view.state.selection.$from.marks())
        : null;
      return names.some((name) => {
        const type = view.state.schema.marks[name];
        if (!type) {
          return false;
        }
        return marks
          ? marks.some((mark) => mark.type === type)
          : view.state.doc.rangeHasMark(view.state.selection.from, view.state.selection.to, type);
      });
    }

    const nodeNames: Record<string, string[]> = {
      quote: ['blockquote'],
      h2: ['heading'],
      list: ['bullet_list', 'bulletList'],
      task: ['list_item', 'listItem'],
      orderedList: ['ordered_list', 'orderedList'],
      codeblock: ['code_block', 'codeBlock'],
    };
    const activeNodes = nodeNames[key];
    if (!activeNodes) {
      return false;
    }
    for (let depth = view.state.selection.$from.depth; depth >= 0; depth--) {
      const node = view.state.selection.$from.node(depth);
      if (activeNodes.includes(node.type.name)) {
        if (key === 'task') return node.attrs.checked != null;
        // A task item lives in a bullet list. The bullet control follows the
        // item at the caret, not an outer task that contains a nested bullet.
        if (key === 'list') {
          for (let itemDepth = view.state.selection.$from.depth; itemDepth >= 0; itemDepth--) {
            const item = view.state.selection.$from.node(itemDepth);
            if (item.type.name === 'list_item' || item.type.name === 'listItem') {
              if (item.attrs.checked != null) return false;
              break;
            }
          }
        }
        return key !== 'h2' || Number(node.attrs.level) === 2;
      }
    }
    return false;
  }

  notifyToolbarState(): void {
    if (!this.destroyed) {
      this.form.dispatchEvent(new Event('retroboards:composer-statechange'));
    }
  }

  keyTargets(): HTMLElement[] {
    return [this.host, this.textarea];
  }

  slashTargets(): HTMLElement[] {
    return [this.host, this.textarea];
  }

  uploadTargets(): HTMLElement[] {
    return [this.host, this.textarea];
  }

  applyAction(key: string, action: MarkdownAction): boolean {
    if (!this.richMode || this.failed || this.destroyed) {
      return false;
    }
    const view = this.currentView();
    if (!view) {
      return false;
    }
    let applied: boolean | null = null;
    if (key === 'bold' && this.editor) {
      applied = this.editor.action(callCommand(toggleStrongCommand.key));
    } else if (key === 'italic' && this.editor) {
      applied = this.editor.action(callCommand(toggleEmphasisCommand.key));
    } else if (key === 'strike' && this.editor) {
      applied = this.editor.action(callCommand(toggleStrikethroughCommand.key));
    } else if (key === 'code' && this.editor) {
      const markType = view.state.schema.marks.inlineCode;
      applied = view.state.selection.empty && markType
        ? toggleMark(markType)(view.state, view.dispatch, view)
        : this.editor.action(callCommand(toggleInlineCodeCommand.key));
    }
    if (applied !== null) {
      if (applied) {
        this.focus();
      }
      return applied;
    }
    const { selection } = view.state;
    const selected = view.state.doc.textBetween(selection.from, selection.to, '\n', '\n') || (key === 'task' ? 'Task' : '');
    const markdown = `${action.before || ''}${selected}${action.after || ''}`;
    this.replaceEditorRangeWithMarkdown({ from: selection.from, to: selection.to }, markdown, true);
    return true;
  }

  slashState(): SlashState | null {
    if (!this.richMode || this.failed || this.destroyed) {
      return this.fallback.slashState();
    }
    const view = this.currentView();
    if (!view) {
      return null;
    }
    const { selection } = view.state;
    if (!selection.empty) {
      return null;
    }
    const pos = selection.from;
    const from = Math.max(0, pos - 90);
    const before = view.state.doc.textBetween(from, pos, '\n', '\n');
    const match = before.match(/(^|\s)\/([A-Za-z0-9_ -]*)$/);
    if (!match) {
      return null;
    }
    if (this.selectionIsCode(view)) {
      return null;
    }
    const rawQuery = match[2] || '';
    return {
      raw: '/' + rawQuery,
      query: rawQuery.toLowerCase().trim(),
      start: pos - rawQuery.length - 1,
      end: pos,
    };
  }

  replaceSlashSelection(state: SlashState, markdown: string): void {
    if (!this.richMode || this.failed || this.destroyed) {
      this.textarea.selectionStart = state.start;
      this.textarea.selectionEnd = state.end;
      this.fallback.replaceSelection(markdown);
      return;
    }
    this.replaceEditorRangeWithMarkdown({ from: state.start, to: state.end }, markdown, true);
  }

  referenceTargets(): HTMLElement[] {
    return [this.host, this.textarea];
  }

  referenceState(): ReferenceState | null {
    if (!this.richMode || this.failed || this.destroyed) {
      return this.fallback.referenceState();
    }
    const view = this.currentView();
    if (!view) {
      return null;
    }
    const { selection } = view.state;
    if (!selection.empty) {
      return null;
    }
    const pos = selection.from;
    const from = Math.max(0, pos - 90);
    const before = view.state.doc.textBetween(from, pos, '\n', '\n');
    const match = before.match(/(^|[\s(])([@#:])([A-Za-z0-9_+\-]{0,80})$/);
    if (!match) {
      return null;
    }
    const trigger = match[2] as '@' | '#' | ':';
    const query = match[3];
    if (query === '' && trigger !== '@') {
      return null;
    }
    const line = before.slice(before.lastIndexOf('\n') + 1);
    if (trigger === '#' && /^\s*#{1,3}\s?$/.test(line)) {
      return null;
    }
    const parent = selection.$from.parent;
    const marks = view.state.storedMarks || selection.$from.marks();
    if (parent.type.spec.code || marks.some((mark) => mark.type.name === 'inlineCode' || mark.type.name === 'code')) {
      return null;
    }
    return {
      trigger,
      query,
      start: pos - trigger.length - query.length,
      end: pos,
    };
  }

  replaceReferenceSelection(state: ReferenceState, item: ComposerSuggestionItem): void {
    let markdown = item.markdown || item.token || item.label || '';
    if (markdown === '') {
      return;
    }
    if (!this.richMode || this.failed || this.destroyed) {
      this.fallback.replaceReferenceSelection(state, item);
      return;
    }
    if (state.trigger === '@') {
      const view = this.currentView();
      if (!view) {
        return;
      }
      const end = view.state.doc.resolve(state.end);
      let next = end.parent.textBetween(end.parentOffset, Math.min(end.parentOffset + 1, end.parent.content.size), '', '\n');
      if (end.parentOffset === end.parent.content.size) {
        // ProseMirror's closing block token has no text. A following paragraph
        // is already a separator, not an empty character needing a handoff space.
        for (let depth = end.depth - 1; depth >= 0; depth--) {
          if (end.indexAfter(depth) < end.node(depth).childCount) { next = '\n'; break; }
        }
      }
      if (!/^[\s.,;:!?)\]*_~|]/.test(next)) {
        markdown += ' ';
      }
      // Insert editor text directly; the configured text serializer preserves
      // intraword handle underscores and the single-space typing handoff.
      const tr = view.state.tr.insertText(markdown, state.start, state.end);
      tr.setSelection(TextSelection.create(tr.doc, state.start + markdown.length));
      view.dispatch(closeHistory(tr.scrollIntoView()));
      this.editSeq += 1;
      this.suppressedMarkdown = null;
      this.dirty = true;
      this.syncRichMarkdown();
      this.focus();
      return;
    }
    this.replaceEditorRangeWithMarkdown({ from: state.start, to: state.end }, markdown, true, state.trigger === '#');
  }

  /**
   * Records a Cmd/Ctrl+Shift+V "paste as plain text" request (COMPOSER.md §12) so
   * the paste it precedes skips Markdown parsing and lands as literal characters.
   */
  notePlainPasteIntent(event: KeyboardEvent): void {
    if (event.key !== 'v' && event.key !== 'V') {
      return;
    }
    this.plainPasteIntent = (event.ctrlKey || event.metaKey) && event.shiftKey;
  }

  handlePaste(view: EditorView, event: ClipboardEvent): boolean {
    const plainIntent = this.plainPasteIntent;
    this.plainPasteIntent = false;
    if (!this.richMode || this.failed || this.destroyed) {
      return false;
    }
    const raw = event.clipboardData?.getData('text/plain') || '';
    if (raw.trim() === '') {
      return false;
    }
    // An internal board/tag/topic URL keeps its own async chip rewrite.
    if (this.scheduleInternalPasteRewrite(view, raw.trim())) {
      return false;
    }
    if (plainIntent) {
      return false;
    }
    // Rich clipboard content already carries structure — ProseMirror's HTML
    // converter owns it (COMPOSER.md §3.3), and re-reading it as Markdown would
    // double-interpret text the source app already marked up.
    if ((event.clipboardData?.getData('text/html') || '') !== '') {
      return false;
    }
    // Inside a fence or an inline-code run the author is pasting code, not prose:
    // Markdown syntax there is literal content.
    if (this.selectionIsCode(view)) {
      return false;
    }
    // Canonical storage is Markdown, so plain text pasted into rich mode is read
    // as Markdown — otherwise the serializer backslash-escapes every construct and
    // the published post shows `## Heading` instead of a heading.
    return this.insertMarkdownSlice(view, raw);
  }

  destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;
    this.clearSuggestionAria(this.host.querySelector<HTMLElement>('.ProseMirror'));
    this.clearSuggestionAria(this.textarea);
    this.textarea.removeEventListener('input', this.sourceInput);
    this.host.removeEventListener('input', this.richInput, true);
    this.textarea.classList.remove('is-wysiwyg-source-hidden');
    this.textarea.required = this.wasRequired;
    this.host.remove();
    this.toggle.remove();
    this.editor?.destroy().catch(() => {});
  }

  private createEditor(): Promise<void> {
    const initialMarkdown = this.textarea.value;
    this.editor = Editor.make()
      .config((ctx) => {
        ctx.set(rootCtx, this.host);
        ctx.set(defaultValueCtx, initialMarkdown);
        ctx.update(remarkStringifyOptionsCtx, (options) => ({
          ...options,
          handlers: {
            ...options.handlers,
            text(node, parent, state, info) {
              let value = options.handlers?.text?.(node, parent, state, info) ?? state.safe(node.value, info);
              // Intraword underscores cannot open/close CommonMark emphasis.
              // Keep them canonical inside mentions; retain necessary escapes
              // at handle edges and for literal backslashes outside handles.
              value = value.replace(/(^|[^\w@\\])@((?:[A-Za-z0-9_]|\\_){1,64})(?=$|[^\w\\])/g,
                (_match, prefix, handle: string) => prefix + '@' + handle.replace(/\\_/g, (underscore, index) =>
                  /[A-Za-z0-9_]$/.test(handle.slice(0, index)) && /^(?:[A-Za-z0-9_]|\\_)/.test(handle.slice(index + 2)) ? '_' : underscore));
              // One final space is a typing separator, not a hard break. Milkdown
              // otherwise encodes it only when this text also contains *_\\.
              if (node.value.endsWith(' ') && !node.value.endsWith('  ')) { value = value.replace(/&#x20;$/, ' '); }
              return value;
            },
          },
        }));
        ctx.get(listenerCtx).markdownUpdated((_ctx, markdown) => {
          this.handleRichMarkdown(markdown);
        });
      })
      .use(uploadCommonmark)
      .use(pendingImageSchema)
      .use(typedBulletListSchema)
      .use(typedOrderedListSchema)
      .use(typedGfm)
      .use(typedListItemSchema)
      .use(history)
      .use(richComposerPlugin(this))
      .use(listener);

    return this.editor.create().then(() => {
      if (this.destroyed) {
        this.editor?.destroy().catch(() => {});
        return;
      }
      this.editorMounted = true;
      this.labelEditor();
      this.notifyModeChange();
      this.notifyToolbarState();
    }).catch((error) => {
      this.failed = true;
      this.destroy();
      throw error;
    });
  }

  private labelEditor(): void {
    const editor = this.host.querySelector<HTMLElement>('.ProseMirror');
    if (!editor) {
      return;
    }
    editor.setAttribute('role', 'textbox');
    editor.setAttribute('aria-label', this.textarea.getAttribute('aria-label') || this.textarea.placeholder || 'Composer body');
    editor.setAttribute('aria-placeholder', this.textarea.placeholder);
    editor.setAttribute('aria-required', String(this.wasRequired));
    for (const name of ['aria-invalid', 'aria-describedby']) {
      const value = this.textarea.getAttribute(name);
      if (value) editor.setAttribute(name, value);
    }
    editor.setAttribute('aria-multiline', 'true');
  }

  private clearSuggestionAria(el: HTMLElement | null): void {
    if (!el) return;
    el.removeAttribute('aria-autocomplete');
    el.removeAttribute('aria-controls');
    el.removeAttribute('aria-expanded');
    el.removeAttribute('aria-activedescendant');
  }

  private notifyModeChange(): void {
    if (this.destroyed) return;
    this.form.dispatchEvent(new CustomEvent('retroboards:composer-modechange', {
      detail: {
        sourceMode: this.isSourceMode(),
        textbox: this.activeTextbox(),
      },
    }));
  }

  noteRichChange(immediate: boolean): void {
    if (!this.richMode || this.failed || this.destroyed) {
      return;
    }
    this.editSeq += 1;
    this.suppressedMarkdown = null;
    this.dirty = true;
    if (immediate) {
      this.syncRichMarkdown();
    }
  }

  private handleRichMarkdown(markdown: string): void {
    if (this.destroyed || !this.richMode) {
      return;
    }
    markdown = normalizeSerializedMarkdown(markdown);
    if (this.silentSyncDepth > 0 || (this.suppressedMarkdown !== null && markdown === this.suppressedMarkdown)) {
      this.suppressedMarkdown = null;
      this.writeTextarea(markdown, false);
      return;
    }
    this.editSeq += 1;
    this.dirty = true;
    this.writeTextarea(markdown);
    this.emit(markdown);
  }

  private toggleSourceMode(): void {
    if (this.failed || this.destroyed) {
      return;
    }
    const prevTextbox = this.activeTextbox();
    this.clearSuggestionAria(prevTextbox);
    if (this.richMode) {
      // The delayed listener stops when Source takes over. Give autosave
      // any pending edit now, without treating an unchanged view as input.
      const markdown = this.getMarkdown();
      this.writeTextarea(markdown, markdown !== this.textarea.value);
      this.richMode = false;
      this.host.hidden = true;
      this.textarea.classList.remove('is-wysiwyg-source-hidden');
      this.textarea.required = this.wasRequired;
      this.toggle.textContent = 'Rich text';
      this.textarea.focus();
      this.notifyModeChange();
      this.notifyToolbarState();
      return;
    }

    const markdown = this.textarea.value;
    // Keep the exact Source text until the rich document changes. Merely
    // switching views can otherwise let Milkdown rewrite list markers.
    this.dirty = false;
    this.richMode = true;
    this.textarea.classList.add('is-wysiwyg-source-hidden');
    this.textarea.required = false;
    this.host.hidden = false;
    this.toggle.textContent = 'Source';
    const targetSeq = ++this.editSeq;
    this.ready.then(() => {
      if (this.destroyed || this.failed || !this.editor || !this.richMode || targetSeq !== this.editSeq) {
        return;
      }
      this.silentSyncDepth += 1;
      this.suppressedMarkdown = normalizeSerializedMarkdown(markdown);
      try {
        this.editor.action(replaceAll(markdown, true));
      } finally {
        this.silentSyncDepth = Math.max(0, this.silentSyncDepth - 1);
      }
      this.focus();
      this.notifyModeChange();
      this.notifyToolbarState();
    }).catch(() => {});
  }

  private writeTextarea(markdown: string, dispatch = true): void {
    this.textarea.value = markdown;
    if (dispatch) {
      this.textarea.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }

  private emit(markdown: string): void {
    this.changeHandlers.forEach((callback) => callback(markdown));
  }

  private syncRichMarkdown(): void {
    this.ready.then(() => {
      if (this.destroyed || this.failed || !this.richMode || !this.editor) {
        return;
      }
      const markdown = normalizeSerializedMarkdown(this.editor.action(getMarkdown()));
      this.writeTextarea(markdown);
      this.emit(markdown);
    }).catch(() => {});
  }

  private currentView(): EditorView | null {
    try {
      return this.editor ? this.editor.action((ctx) => ctx.get(editorViewCtx)) : null;
    } catch {
      return null;
    }
  }

  private replaceEditorRangeWithMarkdown(range: TextRange, markdown: string, refocus = false, exitLink = false): void {
    this.editSeq += 1;
    this.suppressedMarkdown = null;
    this.dirty = true;
    const applyReplacement = () => {
      if (this.destroyed || this.failed || !this.editor) {
        return;
      }
      this.editor.action((ctx) => {
        const view = ctx.get(editorViewCtx);
        const parsed = markdownToSlice(markdown)(ctx);
        const paragraph = parsed.content.childCount === 1 && parsed.content.firstChild?.type.name === 'paragraph';
        const slice = paragraph ? parsed : new Slice(parsed.content, 0, 0);
        const tr = view.state.tr.setSelection(TextSelection.create(view.state.doc, range.from, range.to));
        // replaceSelection places the caret after the inserted content, including
        // a multi-block slash command. Explicit range replacement maps the old caret.
        tr.replaceSelection(slice);
        if (exitLink && view.state.schema.marks.link) { tr.removeStoredMark(view.state.schema.marks.link); }
        view.dispatch(closeHistory(tr.scrollIntoView()));
        const bareImage = this.bareImageMarkdown(markdown);
        if (bareImage) {
          this.clearGeneratedImageTitle(view, bareImage);
        }
      });
      this.syncRichMarkdown();
      if (refocus) {
        this.focus();
      }
    };
    try {
      if (this.editor && this.currentView()) {
        applyReplacement();
        return;
      }
    } catch {}
    this.ready.then(applyReplacement).catch(() => {
      this.fallback.replaceSelection(markdown);
    });
  }

  private scheduleInternalPasteRewrite(view: EditorView, raw: string): boolean {
    const target = this.internalPasteTarget(raw);
    if (!target) {
      return false;
    }
    const seq = ++this.pasteSeq;
    window.setTimeout(() => {
      this.rewriteInternalPaste(view, raw, target, seq);
    }, 0);
    return true;
  }

  private selectionIsCode(view: EditorView): boolean {
    const { selection, storedMarks } = view.state;
    if (selection.$from.parent.type.spec.code) {
      return true;
    }
    const marks = storedMarks || selection.$from.marks();
    return marks.some((mark) => mark.type.name === 'inlineCode' || mark.type.name === 'code');
  }

  private insertMarkdownSlice(view: EditorView, markdown: string): boolean {
    if (!this.editor) {
      return false;
    }
    let inserted = false;
    try {
      this.editor.action((ctx) => {
        const parsed = markdownToSlice(markdown)(ctx);
        if (parsed.size === 0) {
          return;
        }
        // A single pasted paragraph stays open so it merges into the sentence the
        // caret sits in. Anything with real block structure is inserted closed —
        // an open slice lets its first block dissolve into the host paragraph,
        // which silently downgrades a leading heading, list, or quote to prose.
        const isLoneParagraph = parsed.content.childCount === 1
          && parsed.content.firstChild?.type.name === 'paragraph';
        const slice = isLoneParagraph ? parsed : new Slice(parsed.content, 0, 0);
        view.dispatch(view.state.tr.replaceSelection(slice).scrollIntoView());
        inserted = true;
      });
    } catch {
      return false;
    }
    if (inserted) {
      this.dirty = true;
      this.syncRichMarkdown();
    }
    return inserted;
  }

  private internalPasteTarget(raw: string): InternalPasteTarget | null {
    let url: URL;
    try {
      url = new URL(raw, window.location.origin);
    } catch {
      return null;
    }
    if (url.origin !== window.location.origin) {
      return null;
    }

    const path = url.pathname.replace(/\/+$/, '') || '/';
    const hash = /^#p\d+$/.test(url.hash) ? url.hash : '';
    const board = path.match(/^\/c\/([A-Za-z0-9_-]+)$/);
    if (board) {
      const slug = board[1];
      return {
        path,
        query: slug,
        fallbackMarkdown: `[#${slug}](${path})`,
      };
    }

    const tag = path.match(/^\/tags\/([A-Za-z0-9_-]+)$/);
    if (tag) {
      const slug = tag[1];
      return {
        path,
        query: slug,
        fallbackMarkdown: `[#${slug}](${path})`,
      };
    }

    const topic = path.match(/^\/t\/(\d+)-([A-Za-z0-9-]+)$/);
    if (topic) {
      const slug = topic[2];
      const label = slug.split('-').filter(Boolean).join(' ') || `Topic ${topic[1]}`;
      return {
        path: path + hash,
        query: slug,
        fallbackMarkdown: `[${markdownLabel(label)}](${path + hash})`,
      };
    }

    return null;
  }

  private async markdownForInternalPaste(target: InternalPasteTarget): Promise<string> {
    const params = new URLSearchParams({
      trigger: '#',
      q: target.query,
      context: this.form.getAttribute('data-composer-context') || '',
      target_id: this.form.getAttribute('data-composer-target-id') || '0',
    });

    try {
      const response = await fetch(`/composer/suggest?${params.toString()}`, {
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
        credentials: 'same-origin',
      });
      if (!response.ok) {
        return target.fallbackMarkdown;
      }
      const json = await response.json() as { ok?: boolean; items?: ComposerSuggestionItem[] };
      const items = Array.isArray(json.items) ? json.items : [];
      const targetWithoutHash = target.path.replace(/#p\d+$/, '');
      const match = items.find((item) => {
        const itemPath = sameOriginPath(item.url || '');
        return itemPath === target.path || itemPath === targetWithoutHash;
      });
      return match?.markdown || target.fallbackMarkdown;
    } catch {
      return target.fallbackMarkdown;
    }
  }

  private async rewriteInternalPaste(view: EditorView, raw: string, target: InternalPasteTarget, seq: number): Promise<void> {
    const markdown = await this.markdownForInternalPaste(target);
    if (seq !== this.pasteSeq || this.destroyed || this.failed) {
      return;
    }
    this.ready.then(() => {
      const activeView = this.currentView() || view;
      const range = this.findRecentTextRange(activeView, raw);
      if (!range) {
        return;
      }
      this.replaceEditorRangeWithMarkdown(range, markdown);
    }).catch(() => {});
  }

  private bareImageMarkdown(markdown: string): BareImageMarkdown | null {
    const match = markdown.match(/^!\[((?:\\.|[^\]\\\n])*)\]\(([^)\s]+)\)$/);
    if (!match) {
      return null;
    }
    return {
      alt: match[1].replace(/\\([\\[\]])/g, '$1'),
      src: match[2],
    };
  }

  private clearGeneratedImageTitle(view: EditorView, image: BareImageMarkdown): void {
    let found = false;
    let transaction = view.state.tr;
    view.state.doc.descendants((node, pos) => {
      if (node.type.name !== 'image') {
        return true;
      }
      if (String(node.attrs.src || '') !== image.src || String(node.attrs.alt || '') !== image.alt) {
        return true;
      }
      if (node.attrs.title !== image.alt) {
        return false;
      }
      transaction = transaction.setNodeMarkup(pos, undefined, { ...node.attrs, title: '' });
      found = true;
      return false;
    });
    if (found) {
      view.dispatch(transaction);
    }
  }

  private findImageRangeBySrc(view: EditorView, src: string): TextRange | null {
    if (src === '') {
      return null;
    }
    let found: TextRange | null = null;
    view.state.doc.descendants((node, pos) => {
      if (node.type.name === 'image' && String(node.attrs.src || '') === src) {
        found = { from: pos, to: pos + node.nodeSize };
        return false;
      }
      return true;
    });
    return found;
  }

  private findRecentTextRange(view: EditorView, raw: string): TextRange | null {
    const end = view.state.selection.from;
    const start = Math.max(0, end - raw.length);
    if (start < end && view.state.doc.textBetween(start, end, '\n', '\n') === raw) {
      return { from: start, to: end };
    }

    let found: { from: number; to: number } | null = null;
    view.state.doc.descendants((node, pos) => {
      if (!node.isText || !node.text) {
        return true;
      }
      const index = node.text.indexOf(raw);
      if (index >= 0) {
        found = { from: pos + index, to: pos + index + raw.length };
        return false;
      }
      return true;
    });
    return found;
  }
}

export function createMilkdownComposerAdapter(
  form: HTMLFormElement,
  textarea: HTMLTextAreaElement,
  fallback: FallbackAdapter,
): MilkdownComposerAdapter | null {
  try {
    return new MilkdownComposerAdapter(form, textarea, fallback);
  } catch {
    return null;
  }
}
