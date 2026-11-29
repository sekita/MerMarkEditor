<script setup lang="ts">
/**
 * Block option editor for heading-format (heading2diagram) diagrams. The
 * model is the block option string written after `heading2diagram` on the
 * opening fence line (`-t hier-flow --direction LR`):
 *
 * - type picker: `auto` (no `-t`: every type the input satisfies), or one
 *   type; several `-t` types are shown as such and kept until another
 *   choice is made. Types the source cannot be drawn as are marked.
 * - option pickers: only the options the selected types understand. The
 *   numeric `star` options are free text inputs with presets; an invalid
 *   number is marked and not applied.
 * - the option line itself, editable as text (applied on Enter / blur).
 *   Errors are shown by the preview, as heading2diagram would report them.
 */
import { computed, ref, watch } from "vue";
import { useI18n } from "../i18n";
import {
  buildHeadingInfo,
  defaultHeadingOptions,
  headingTypesLabel,
  isNumericHeadingOption,
  isValidHeadingOptionValue,
  meaningfulOptionsFor,
  mermaidHeadingTypeIds,
  optionChoices,
  parseHeadingSettings,
  plantumlTypeIds,
  typeIdList,
  validHeadingTypes,
  type HeadingOptionName,
  type HeadingSettings,
} from "../utils/heading2diagram";

const props = defineProps<{
  source: string;
  /** Block options (text after `heading2diagram`). */
  info: string;
}>();

const emit = defineEmits<{
  "update:info": [info: string];
}>();

const { t } = useI18n();

const AUTO = "__auto__";
const MULTIPLE = "__multiple__";

const parsed = computed(() => parseHeadingSettings(props.info));
const settings = computed<HeadingSettings>(() => parsed.value.settings ?? { types: null, options: {} });
const disabled = computed(() => parsed.value.settings === null);

const plantumlHeadingTypeIds = typeIdList.filter((id) => plantumlTypeIds.has(id));
const optionNames = computed<readonly HeadingOptionName[]>(() => meaningfulOptionsFor(settings.value.types));
const applicableTypes = computed(() => new Set(validHeadingTypes(props.source)));
const typeLabel = (typeId: string): string =>
  applicableTypes.value.has(typeId) ? typeId : `${typeId} (${t.value.headingDiagramNotApplicable})`;

const typeValue = computed(() => {
  const types = settings.value.types;
  if (!types) return AUTO;
  return types.length === 1 ? types[0] : MULTIPLE;
});

const emitSettings = (next: HeadingSettings) => emit("update:info", buildHeadingInfo(next));

const setType = (value: string) => {
  if (value === MULTIPLE) return;
  emitSettings({ ...settings.value, types: value === AUTO ? null : [value] });
};

const optionValue = (name: HeadingOptionName): string => settings.value.options[name] ?? defaultHeadingOptions[name];

const setOption = (name: HeadingOptionName, value: string) => {
  const options = { ...settings.value.options };
  if (value === defaultHeadingOptions[name]) delete options[name];
  else options[name] = value;
  emitSettings({ ...settings.value, options });
};

// Numeric options: the text being typed, kept until it is a valid number.
const numericDrafts = ref<Partial<Record<HeadingOptionName, string>>>({});
watch(() => props.info, () => { numericDrafts.value = {}; });
const numericText = (name: HeadingOptionName): string => numericDrafts.value[name] ?? optionValue(name);
const isNumericInvalid = (name: HeadingOptionName): boolean => {
  const text = numericText(name).trim();
  return text !== "" && !isValidHeadingOptionValue(name, text);
};
const setNumericOption = (name: HeadingOptionName, raw: string) => {
  const text = raw.trim();
  numericDrafts.value = { ...numericDrafts.value, [name]: raw };
  if (text === "") setOption(name, defaultHeadingOptions[name]);
  else if (isValidHeadingOptionValue(name, text)) setOption(name, text);
};
const numericPlaceholder = (name: HeadingOptionName): string =>
  defaultHeadingOptions[name] === "" ? t.value.headingDiagramAuto : defaultHeadingOptions[name];

// The option line as text.
const infoDraft = ref(props.info);
watch(() => props.info, (value) => { infoDraft.value = value; });
const commitInfo = () => {
  const value = infoDraft.value.trim();
  if (value !== props.info) emit("update:info", value);
};
</script>

<template>
  <label class="heading-control">
    <span>{{ t.headingDiagramType }}</span>
    <select
      class="heading-select"
      :value="typeValue"
      :disabled="disabled"
      data-testid="heading-type-select"
      @change="setType(($event.target as HTMLSelectElement).value)"
    >
      <option :value="AUTO" :title="t.headingDiagramTypeAutoHint">{{ t.headingDiagramTypeAuto }}</option>
      <option v-if="typeValue === MULTIPLE" :value="MULTIPLE" disabled>{{ headingTypesLabel(settings.types) }}</option>
      <optgroup label="Mermaid">
        <option v-for="id in mermaidHeadingTypeIds" :key="id" :value="id">{{ typeLabel(id) }}</option>
      </optgroup>
      <optgroup label="PlantUML">
        <option v-for="id in plantumlHeadingTypeIds" :key="id" :value="id">{{ typeLabel(id) }}</option>
      </optgroup>
    </select>
  </label>
  <template v-if="!disabled">
    <label v-for="name in optionNames" :key="name" class="heading-control">
      <span>{{ name }}</span>
      <template v-if="isNumericHeadingOption(name)">
        <input
          class="heading-select heading-number"
          :class="{ invalid: isNumericInvalid(name) }"
          type="text"
          inputmode="decimal"
          :value="numericText(name)"
          :placeholder="numericPlaceholder(name)"
          :title="isNumericInvalid(name) ? t.headingDiagramInvalidNumber : ''"
          :list="`heading-option-presets-${name}`"
          :data-testid="`heading-option-${name}`"
          @change="setNumericOption(name, ($event.target as HTMLInputElement).value)"
        />
        <datalist :id="`heading-option-presets-${name}`">
          <option v-for="choice in optionChoices[name]" :key="choice" :value="choice" />
        </datalist>
      </template>
      <select
        v-else
        class="heading-select"
        :value="optionValue(name)"
        :data-testid="`heading-option-${name}`"
        @change="setOption(name, ($event.target as HTMLSelectElement).value)"
      >
        <option v-for="choice in optionChoices[name]" :key="choice" :value="choice">{{ choice }}</option>
      </select>
    </label>
  </template>
  <label class="heading-control heading-info-control" :title="t.headingDiagramBlockOptionsHint">
    <span>{{ t.headingDiagramBlockOptions }}</span>
    <input
      v-model="infoDraft"
      class="heading-select heading-info"
      :class="{ invalid: disabled }"
      type="text"
      spellcheck="false"
      placeholder="-t hier-flow --direction LR"
      data-testid="heading-info-input"
      @change="commitInfo"
      @keydown.enter.prevent="commitInfo"
    />
  </label>
</template>

<style scoped>
.heading-control {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  color: var(--text-secondary);
  white-space: nowrap;
}

.heading-select {
  padding: 3px 6px;
  font-size: 12px;
  color: var(--text-primary);
  background: var(--bg-input);
  border: 1px solid var(--border-primary);
  border-radius: 4px;
}

.heading-number {
  width: 64px;
}

.heading-info {
  width: 320px;
  font-family: var(--font-mono, monospace);
}

.heading-number.invalid,
.heading-info.invalid {
  border-color: var(--danger);
}
</style>
