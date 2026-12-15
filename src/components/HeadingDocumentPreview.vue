<script setup lang="ts">
/**
 * Whole-file heading preview: converts the document exactly as
 * `heading2diagram.py FILE` (2.2.0) does and shows
 *
 * - "Diagrams": every ```heading2diagram block with the diagrams it gives
 *   (line numbers as in the file), and the error of the block that fails
 *   (the CLI stops at the first error; the blocks after it are converted on
 *   their own for display and marked as not converted by the CLI);
 * - "Output Markdown": the text the CLI would write (nothing on error);
 * - the warnings / error the CLI would print.
 *
 * Read-only, except for one explicit action: a heading-only file (the
 * heading2diagram 1.1.0 input format) can be wrapped in a block, using the
 * type and options this preview remembered for the file.
 */
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { useI18n } from "../i18n";
import { useHeadingPreview } from "../composables/useHeadingPreview";
import {
  buildHeadingInfo,
  isHeadingTypeId,
  runHeading2Diagram,
  suggestHeadingType,
  type HeadingDocumentBlock,
} from "../utils/heading2diagram";
import {
  ensureElkLayoutLoaders,
  initializeMermaidForEditor,
  isDocumentDark,
  renderHeadingDiagrams,
} from "../utils/mermaid-render-helpers";

const props = defineProps<{
  markdown: string;
  /** File path, or `tab:<id>` for unsaved documents. */
  previewKey: string;
}>();

const emit = defineEmits<{
  /** Replace the document text (only for "wrap the whole file in a block"). */
  "replace-markdown": [markdown: string];
}>();

const { t } = useI18n();
const headingPreview = useHeadingPreview();

// Debounced source: conversion + Mermaid layout on every keystroke is wasteful.
const source = ref(props.markdown);
let sourceTimeout: ReturnType<typeof setTimeout> | null = null;
watch(() => props.markdown, (text) => {
  if (sourceTimeout) clearTimeout(sourceTimeout);
  sourceTimeout = setTimeout(() => { source.value = text; }, 300);
});
watch(() => props.previewKey, () => { source.value = props.markdown; });

/** What the CLI does with the file (blocks after an error are still converted for display). */
const run = computed(() => runHeading2Diagram(source.value));
const blocks = computed<HeadingDocumentBlock[]>(() => run.value.blocks);
const blockKey = (block: HeadingDocumentBlock, index: number): string => `${index}:${block.startLineNo}`;

const tab = ref<"diagrams" | "output">("diagrams");
const showLog = ref(false);
const copied = ref(false);

// A file of headings only (heading2diagram 1.1.0 input) can be wrapped in a block.
const canWrap = computed(() => run.value.blocks.length === 0 && /^#+[ \t]+\S/m.test(source.value));
const wrapInBlock = () => {
  const saved = headingPreview.get(props.previewKey);
  const typeId = saved?.typeId && isHeadingTypeId(saved.typeId) ? saved.typeId : suggestHeadingType(source.value);
  const info = buildHeadingInfo({ types: [typeId], options: saved?.options ?? {} });
  const body = props.markdown.replace(/\s+$/, "");
  emit("replace-markdown", `\`\`\`heading2diagram ${info}\n${body}\n\`\`\`\n`);
};

const copyOutput = async () => {
  try {
    await navigator.clipboard.writeText(run.value.outputText);
    copied.value = true;
    setTimeout(() => { copied.value = false; }, 1500);
  } catch {
    copied.value = false;
  }
};

// Rendering
const containers = new Map<string, HTMLElement>();
const setContainer = (key: string, el: unknown) => {
  if (el instanceof HTMLElement) containers.set(key, el);
  else containers.delete(key);
};
const renderErrors = ref<Record<string, string>>({});
const isDark = ref(isDocumentDark());
let renderToken = 0;

const render = async () => {
  const token = ++renderToken;
  renderErrors.value = {};
  await nextTick();
  if (tab.value !== "diagrams") return;
  ensureElkLayoutLoaders();
  initializeMermaidForEditor(isDark.value);
  for (const [index, block] of blocks.value.entries()) {
    if (token !== renderToken) return;
    const key = blockKey(block, index);
    const container = containers.get(key);
    if (!container) continue;
    if (!block.diagrams.length) {
      container.innerHTML = "";
      continue;
    }
    try {
      await renderHeadingDiagrams(container, block.diagrams, {
        idPrefix: `mermaid-heading-file-${token}-${index}`,
        isDark: isDark.value,
        plantumlNote: t.value.headingDiagramPlantumlNote,
        isCurrent: () => token === renderToken,
      });
    } catch (e: unknown) {
      if (token !== renderToken) return;
      container.innerHTML = "";
      renderErrors.value = { ...renderErrors.value, [key]: e instanceof Error ? e.message : t.value.diagramError };
    }
  }
};

watch(blocks, render);
watch(isDark, render);
watch(tab, (value) => { if (value === "diagrams") render(); });

let darkObserver: MutationObserver | null = null;
onMounted(() => {
  render();
  darkObserver = new MutationObserver(() => { isDark.value = isDocumentDark(); });
  darkObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
});
onUnmounted(() => {
  renderToken++;
  if (sourceTimeout) clearTimeout(sourceTimeout);
  darkObserver?.disconnect();
});
</script>

<template>
  <div class="heading-file-preview" data-testid="heading-file-preview">
    <div class="heading-file-toolbar">
      <div class="heading-file-tabs" role="tablist">
        <button
          role="tab"
          class="heading-file-tab"
          :class="{ active: tab === 'diagrams' }"
          :aria-selected="tab === 'diagrams'"
          data-testid="heading-file-tab-diagrams"
          @click="tab = 'diagrams'"
        >{{ t.headingPreviewTabDiagrams }}</button>
        <button
          role="tab"
          class="heading-file-tab"
          :class="{ active: tab === 'output' }"
          :aria-selected="tab === 'output'"
          data-testid="heading-file-tab-output"
          @click="tab = 'output'"
        >{{ t.headingPreviewTabOutput }}</button>
      </div>
      <button
        v-if="tab === 'output'"
        class="heading-file-btn"
        :disabled="run.exitCode !== 0"
        data-testid="heading-file-copy"
        @click="copyOutput"
      >{{ copied ? t.headingPreviewCopied : t.headingPreviewCopy }}</button>
      <button
        v-if="run.log.length"
        class="heading-file-btn heading-file-warning-btn"
        :class="{ active: showLog, error: run.exitCode !== 0 }"
        data-testid="heading-file-warnings-toggle"
        @click="showLog = !showLog"
      >{{ run.exitCode !== 0 ? '✖' : '⚠' }} {{ run.log.length }}</button>
      <span class="heading-file-note" :title="t.headingPreviewFileNote">{{ t.headingPreviewFileNote }}</span>
    </div>
    <ul v-if="showLog && run.log.length" class="heading-file-warnings" data-testid="heading-file-warnings">
      <li v-for="(line, index) in run.log" :key="index" :class="{ error: line.startsWith('error:') }">{{ line }}</li>
    </ul>

    <div v-if="tab === 'output'" class="heading-file-body">
      <div v-if="run.exitCode !== 0" class="heading-file-error" data-testid="heading-file-error">
        {{ t.headingPreviewOutputFailed }}<br />{{ run.errors.join('\n') }}
      </div>
      <pre v-else class="heading-file-code" data-testid="heading-file-output">{{ run.outputText }}</pre>
    </div>

    <div v-else class="heading-file-body">
      <div v-if="!blocks.length" class="heading-file-empty" data-testid="heading-file-empty">
        <p>{{ t.headingPreviewNoBlocks }}</p>
        <template v-if="canWrap">
          <p>{{ t.headingPreviewWrapHint }}</p>
          <button class="heading-file-btn" data-testid="heading-file-wrap" @click="wrapInBlock">{{ t.headingPreviewWrap }}</button>
        </template>
      </div>
      <section
        v-for="(block, index) in blocks"
        :key="blockKey(block, index)"
        class="heading-file-block"
        :class="{ 'not-processed': !block.processed }"
        data-testid="heading-file-block"
      >
        <header class="heading-file-block-header">
          <span class="heading-file-block-line">{{ t.headingPreviewBlock(block.startLineNo) }}</span>
          <code v-if="block.optionString.trim()" class="heading-file-block-info">{{ block.optionString.trim() }}</code>
        </header>
        <div v-if="!block.processed" class="heading-file-block-note">{{ t.headingPreviewNotProcessed }}</div>
        <div v-if="block.error || renderErrors[blockKey(block, index)]" class="heading-file-error" data-testid="heading-file-error">
          {{ block.error ?? renderErrors[blockKey(block, index)] }}
        </div>
        <div
          v-show="block.diagrams.length > 0"
          :ref="(el) => setContainer(blockKey(block, index), el)"
          class="heading-file-content"
          data-testid="heading-file-diagram"
        ></div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.heading-file-preview {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  background: var(--bg-primary);
}

.heading-file-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-width: 0;
  padding: 6px 12px;
  border-bottom: 1px solid var(--border-primary);
}

.heading-file-tabs {
  display: inline-flex;
  margin-right: 6px;
  border: 1px solid var(--border-primary);
  border-radius: 5px;
  overflow: hidden;
  flex-shrink: 0;
}

.heading-file-tab {
  padding: 3px 12px;
  font-size: 12px;
  color: var(--text-secondary);
  background: var(--bg-primary);
  border: none;
  cursor: pointer;
}

.heading-file-tab + .heading-file-tab {
  border-left: 1px solid var(--border-primary);
}

.heading-file-tab.active {
  color: #fff;
  background: var(--primary);
}

.heading-file-btn {
  flex-shrink: 0;
  padding: 3px 8px;
  font-size: 12px;
  color: var(--text-primary);
  background: var(--bg-primary);
  border: 1px solid var(--border-primary);
  border-radius: 4px;
  cursor: pointer;
}

.heading-file-btn.active {
  color: var(--primary);
  border-color: var(--primary);
}

.heading-file-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.heading-file-warning-btn {
  color: var(--warning-color, #b45309);
}

.heading-file-warning-btn.error {
  color: var(--error-color, #dc2626);
}

.heading-file-note {
  flex: 1 1 220px;
  min-width: 0;
  text-align: right;
  overflow: hidden;
  font-size: 11px;
  color: var(--text-muted);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.heading-file-warnings {
  flex-shrink: 0;
  max-height: 25%;
  margin: 0;
  overflow: auto;
  padding: 6px 12px 6px 30px;
  font-size: 12px;
  color: var(--warning-color, #b45309);
  background: var(--bg-secondary);
  border-bottom: 1px solid var(--border-primary);
  user-select: text;
}

.heading-file-warnings li.error {
  color: var(--error-color, #dc2626);
}

.heading-file-body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 12px;
}

.heading-file-empty {
  font-size: 13px;
  color: var(--text-secondary);
}

.heading-file-block + .heading-file-block {
  margin-top: 20px;
  padding-top: 16px;
  border-top: 1px dashed var(--border-primary);
}

.heading-file-block.not-processed {
  opacity: 0.7;
}

.heading-file-block-header {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 8px;
  font-size: 12px;
  color: var(--text-secondary);
}

.heading-file-block-info {
  font-family: "Fira Code", "Consolas", monospace;
  color: var(--text-primary);
}

.heading-file-block-note {
  margin-bottom: 8px;
  font-size: 12px;
  color: var(--text-muted);
}

.heading-file-error {
  margin-bottom: 8px;
  padding: 10px 12px;
  font-size: 13px;
  white-space: pre-wrap;
  color: var(--error-color, #dc2626);
  background: color-mix(in srgb, var(--error-color, #dc2626) 8%, transparent);
  border: 1px solid color-mix(in srgb, var(--error-color, #dc2626) 40%, transparent);
  border-radius: 6px;
  user-select: text;
}

.heading-file-code {
  margin: 0;
  padding: 12px;
  font-family: "Fira Code", "Consolas", monospace;
  font-size: 13px;
  line-height: 1.5;
  white-space: pre;
  color: var(--text-primary);
  background: var(--bg-secondary);
  border: 1px solid var(--border-primary);
  border-radius: 6px;
  user-select: text;
}

.heading-file-content {
  display: flex;
  justify-content: center;
}

.heading-file-content :deep(svg) {
  max-width: 100%;
  height: auto;
}
</style>
