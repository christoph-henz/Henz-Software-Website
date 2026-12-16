<?php

declare(strict_types=1);

namespace App\Services;

use App\Core\Exceptions\ValidationHttpException;
use DateTimeImmutable;
use DateTimeZone;

final class FormRecordValidationService
{
    /**
     * @param array<string, mixed> $payload
     * @param array<int, mixed> $schema
     * @return array<string, mixed>
     */
    public function validateAndNormalizePayload(array $payload, array $schema, string $timezone, bool $requireRequiredFields): array
    {
        $fields = $this->flattenSchemaFields($schema);
        $displayFieldKeys = $this->flattenDisplayFieldKeys($schema);
        $errors = [];
        $normalized = [];

        foreach ($payload as $fieldKey => $value) {
            if (!is_string($fieldKey) || trim($fieldKey) === '') {
                continue;
            }

            if (isset($displayFieldKeys[$fieldKey])) {
                continue;
            }

            if (!isset($fields[$fieldKey])) {
                $errors[$fieldKey][] = 'field is not part of schema_json';
                continue;
            }

            if (!$this->conditionsSatisfied($fields[$fieldKey]['conditions'] ?? [], $payload)) {
                continue;
            }

            if (!((bool) ($fields[$fieldKey]['required'] ?? false)) && $this->isEmptyValue($fields[$fieldKey], $value)) {
                continue;
            }

            $fieldErrors = [];
            $normalizedValue = $this->normalizeValueForField($fields[$fieldKey], $value, $timezone, $fieldErrors);
            if ($fieldErrors !== []) {
                $errors[$fieldKey] = $fieldErrors;
                continue;
            }

            $normalized[$fieldKey] = $normalizedValue;
        }

        if ($requireRequiredFields) {
            foreach ($fields as $fieldKey => $definition) {
                if (!$this->conditionsSatisfied($definition['conditions'] ?? [], $payload)) {
                    continue;
                }
                $required = (bool) ($definition['required'] ?? false);
                if (!$required) {
                    continue;
                }

                if (!array_key_exists($fieldKey, $normalized) || $this->isEmptyValue($definition, $normalized[$fieldKey])) {
                    $errors[$fieldKey][] = 'required field is missing';
                }
            }
        }

        if ($errors !== []) {
            throw new ValidationHttpException($errors);
        }

        return $normalized;
    }

    /**
     * @param array<int, mixed> $schema
     * @return array<string, array<string, mixed>>
     */
    public function flattenSchemaFields(array $schema, array $inheritedConditions = []): array
    {
        $fields = [];

        foreach ($schema as $item) {
            if (!is_array($item)) {
                continue;
            }

            $type = strtolower(trim((string) ($item['type'] ?? '')));
            $conditions = array_merge($inheritedConditions, $this->visibilityConditions($item));
            if (in_array($type, ['section', 'group'], true)) {
                $sectionKey = trim((string) ($item['field_key'] ?? ''));
                if (!empty($item['optional']) && $sectionKey !== '') {
                    $fields[$sectionKey] = [
                        'field_key' => $sectionKey,
                        'type' => 'boolean',
                        'required' => false,
                        'options' => [],
                        'conditions' => $conditions,
                    ];
                    $conditions[] = [
                        'field_key' => $sectionKey,
                        'operator' => 'checked',
                        'value' => '',
                        'default' => (bool) ($item['enabled_by_default'] ?? false),
                    ];
                }

                $children = $item['items'] ?? null;
                if (is_array($children)) {
                    $fields = array_merge($fields, $this->flattenSchemaFields($children, $conditions));
                }
                continue;
            }

            $fieldKey = trim((string) ($item['field_key'] ?? ''));
            if ($type === 'static_text' && !empty($item['optional']) && $fieldKey !== '') {
                $activationKey = $fieldKey . '__enabled';
                $fields[$activationKey] = [
                    'field_key' => $activationKey,
                    'type' => 'boolean',
                    'required' => false,
                    'options' => [],
                    'conditions' => $conditions,
                ];
            }

            if (in_array($type, ['letterhead', 'static_text', 'payment_data', 'page_break', 'article_list', 'menu_list'], true)) {
                continue;
            }
            if ($fieldKey === '' || $type === '') {
                continue;
            }

            $activationKey = $fieldKey . '__enabled';
            if (!empty($item['optional'])) {
                $fields[$activationKey] = [
                    'field_key' => $activationKey,
                    'type' => 'boolean',
                    'required' => false,
                    'options' => [],
                    'conditions' => $conditions,
                ];
                $conditions[] = [
                    'field_key' => $activationKey,
                    'operator' => 'checked',
                    'value' => '',
                    'default' => (bool) ($item['enabled_by_default'] ?? false),
                ];
            }

            $fields[$fieldKey] = [
                'field_key' => $fieldKey,
                'type' => $type,
                'required' => (bool) ($item['required'] ?? false),
                'options' => is_array($item['options'] ?? null) ? array_values($item['options']) : [],
                'min' => $item['min'] ?? null,
                'max' => $item['max'] ?? null,
                'decimals' => $item['decimals'] ?? null,
                'conditions' => $conditions,
                'items' => is_array($item['items'] ?? null) ? $item['items'] : [],
                'min_items' => $item['min_items'] ?? null,
                'max_items' => $item['max_items'] ?? null,
            ];
        }

        return $fields;
    }

    /** @return array<string, true> */
    private function flattenDisplayFieldKeys(array $schema): array
    {
        $keys = [];
        foreach ($schema as $item) {
            if (!is_array($item)) {
                continue;
            }
            $type = strtolower(trim((string) ($item['type'] ?? '')));
            $fieldKey = trim((string) ($item['field_key'] ?? ''));
            if ($type === 'page_break' && $fieldKey !== '') {
                $keys[$fieldKey] = true;
            }
            if (is_array($item['items'] ?? null)) {
                $keys = array_merge($keys, $this->flattenDisplayFieldKeys($item['items']));
            }
        }
        return $keys;
    }

    /**
     * @param array<string, mixed> $definition
     * @param array<int, string> $errors
     */
    private function normalizeValueForField(array $definition, mixed $value, string $timezone, array &$errors): mixed
    {
        $type = (string) ($definition['type'] ?? 'text');

        return match ($type) {
            'text' => $this->normalizeText($value, 4000, $errors),
            'textarea' => $this->normalizeText($value, 10000, $errors),
            'number' => $this->normalizeNumber($value, $definition, $errors),
            'date' => $this->normalizeDate($value, $timezone, $errors),
            'radio', 'checkbox_single', 'select' => $this->normalizeSingleOption($value, $definition, $errors),
            'checkbox_multiple' => $this->normalizeMultiOption($value, $definition, $errors),
            'boolean' => $this->normalizeBoolean($value, $errors),
            'repeater' => $this->normalizeRepeater($value, $definition, $timezone, $errors),
            default => $value,
        };
    }

    /** @return array<int, array<string, mixed>> */
    private function visibilityConditions(array $item): array
    {
        $rules = [];
        $fieldKey = trim((string) ($item['visibility_field_key'] ?? ''));
        if ($fieldKey !== '') {
            $rules[] = [
                'field_key' => $fieldKey,
                'operator' => strtolower(trim((string) ($item['visibility_operator'] ?? 'equals'))),
                'value' => $item['visibility_value'] ?? '',
            ];
        }

        $legacyRules = $item['visibility_rules'] ?? [];
        if (is_array($legacyRules)) {
            $legacyRules = array_is_list($legacyRules) ? $legacyRules : [$legacyRules];
            foreach ($legacyRules as $rule) {
                if (!is_array($rule) || trim((string) ($rule['field_key'] ?? '')) === '') {
                    continue;
                }
                $rules[] = [
                    'field_key' => trim((string) $rule['field_key']),
                    'operator' => strtolower(trim((string) ($rule['operator'] ?? 'equals'))),
                    'value' => $rule['value'] ?? '',
                ];
            }
        }

        return $rules;
    }

    /** @param array<int, array<string, mixed>> $conditions @param array<string, mixed> $payload */
    private function conditionsSatisfied(array $conditions, array $payload): bool
    {
        foreach ($conditions as $condition) {
            $fieldKey = trim((string) ($condition['field_key'] ?? ''));
            if ($fieldKey === '') {
                continue;
            }

            $hasValue = array_key_exists($fieldKey, $payload);
            $value = $hasValue ? $payload[$fieldKey] : null;
            $operator = strtolower(trim((string) ($condition['operator'] ?? 'equals')));
            if (in_array($operator, ['optional_enabled', 'optional_disabled'], true) && !str_ends_with($fieldKey, '__enabled')) {
                $fieldKey .= '__enabled';
                $hasValue = array_key_exists($fieldKey, $payload);
                $value = $hasValue ? $payload[$fieldKey] : null;
            }
            $expected = (string) ($condition['value'] ?? '');
            if (!$hasValue && array_key_exists('default', $condition)) {
                $value = (bool) $condition['default'];
                $hasValue = true;
            }

            $values = is_array($value) ? array_map('strval', $value) : [(string) $value];
            $nonEmpty = $hasValue && $values !== [''] && $values !== [];
            $checked = $hasValue && (is_bool($value) ? $value : !in_array(strtolower(trim((string) (is_array($value) ? '' : $value))), ['', '0', 'false', 'no', 'off'], true));
            $matches = match ($operator) {
                'checked', 'optional_enabled' => $checked,
                'unchecked', 'optional_disabled' => !$checked,
                'not_empty' => $nonEmpty,
                'empty' => !$nonEmpty,
                'contains' => array_filter($values, static fn (string $current): bool => str_contains($current, $expected)) !== [],
                'not_equals' => !in_array($expected, $values, true),
                default => in_array($expected, $values, true),
            };

            if (!$matches) {
                return false;
            }
        }

        return true;
    }

    /** @param array<int, string> $errors */
    private function normalizeBoolean(mixed $value, array &$errors): bool
    {
        if (is_bool($value)) {
            return $value;
        }
        $normalized = strtolower(trim((string) $value));
        if (in_array($normalized, ['1', 'true', 'yes', 'on'], true)) {
            return true;
        }
        if (in_array($normalized, ['', '0', 'false', 'no', 'off'], true)) {
            return false;
        }

        $errors[] = 'must be a boolean';
        return false;
    }

    /** @param array<string, mixed> $definition @param array<int, string> $errors */
    private function normalizeRepeater(mixed $value, array $definition, string $timezone, array &$errors): array
    {
        if (!is_array($value) || !array_is_list($value)) {
            $errors[] = 'must be a list';
            return [];
        }

        $minItems = max(0, (int) ($definition['min_items'] ?? 0));
        $maxItems = max(0, (int) ($definition['max_items'] ?? 0));
        if (count($value) < $minItems) {
            $errors[] = 'must contain at least ' . $minItems . ' items';
        }
        if ($maxItems > 0 && count($value) > $maxItems) {
            $errors[] = 'must contain at most ' . $maxItems . ' items';
        }

        $children = is_array($definition['items'] ?? null) ? $definition['items'] : [];
        $normalized = [];
        foreach ($value as $index => $row) {
            if (!is_array($row)) {
                $errors[] = 'item ' . ($index + 1) . ' must be an object';
                continue;
            }

            try {
                $normalized[] = $this->validateAndNormalizePayload($row, $children, $timezone, true);
            } catch (ValidationHttpException $exception) {
                foreach ($exception->errors() as $fieldErrors) {
                    foreach ((array) $fieldErrors as $fieldError) {
                        $errors[] = 'item ' . ($index + 1) . ': ' . (string) $fieldError;
                    }
                }
            }
        }

        return $normalized;
    }

    /** @param array<int, string> $errors */
    private function normalizeText(mixed $value, int $maxLength, array &$errors): string
    {
        if (!is_scalar($value)) {
            $errors[] = 'must be a string';
            return '';
        }

        $normalized = trim((string) $value);
        if ($normalized === '') {
            $errors[] = 'must not be empty';
            return '';
        }

        if (mb_strlen($normalized) > $maxLength) {
            $errors[] = 'must not exceed ' . $maxLength . ' characters';
        }

        return $normalized;
    }

    /**
     * @param array<string, mixed> $definition
     * @param array<int, string> $errors
     */
    private function normalizeNumber(mixed $value, array $definition, array &$errors): int|float|null
    {
        if (!is_int($value) && !is_float($value) && !is_string($value)) {
            $errors[] = 'must be numeric';
            return null;
        }

        $raw = str_replace(',', '.', trim((string) $value));
        if ($raw === '' || !is_numeric($raw)) {
            $errors[] = 'must be numeric';
            return null;
        }

        $number = strpos($raw, '.') === false ? (int) $raw : (float) $raw;

        $min = $this->toNullableFloat($definition['min'] ?? null);
        $max = $this->toNullableFloat($definition['max'] ?? null);
        if ($min !== null && (float) $number < $min) {
            $errors[] = 'must be >= ' . $min;
        }

        if ($max !== null && (float) $number > $max) {
            $errors[] = 'must be <= ' . $max;
        }

        $decimals = $definition['decimals'] ?? null;
        if ($decimals !== null) {
            if ($decimals === false || $decimals === 0 || $decimals === '0') {
                if (floor((float) $number) !== (float) $number) {
                    $errors[] = 'must be an integer';
                }
            } elseif (is_int($decimals) || (is_string($decimals) && ctype_digit(trim($decimals)))) {
                $maxScale = (int) $decimals;
                $parts = explode('.', $raw, 2);
                $scale = isset($parts[1]) ? strlen(rtrim($parts[1], '0')) : 0;
                if ($scale > $maxScale) {
                    $errors[] = 'must have at most ' . $maxScale . ' decimal places';
                }
            }
        }

        return $number;
    }

    /** @param array<int, string> $errors */
    private function normalizeDate(mixed $value, string $timezone, array &$errors): ?int
    {
        if (is_int($value) || is_float($value)) {
            return (int) $value;
        }

        if (is_string($value) && ctype_digit(trim($value))) {
            return (int) trim($value);
        }

        if (!is_string($value)) {
            $errors[] = 'must be a string with format dd.mm.yyyy or dd.mm.yyyy hh:mm';
            return null;
        }

        $input = trim($value);
        if ($input === '') {
            $errors[] = 'must not be empty';
            return null;
        }

        $zone = new DateTimeZone($timezone);
        $format = 'd.m.Y';
        $candidate = DateTimeImmutable::createFromFormat('!d.m.Y H:i', $input, $zone);
        if ($candidate !== false) {
            $format = 'd.m.Y H:i';
        } else {
            $candidate = DateTimeImmutable::createFromFormat('!d.m.Y', $input, $zone);
        }
        if ($candidate === false) {
            $candidate = DateTimeImmutable::createFromFormat('!Y-m-d', $input, $zone);
            $format = 'Y-m-d';
        }

        if ($candidate === false) {
            $errors[] = 'invalid date format, expected yyyy-mm-dd, dd.mm.yyyy or dd.mm.yyyy hh:mm';
            return null;
        }

        $formatCheck = $candidate->format($format);
        if ($formatCheck !== $input) {
            $errors[] = 'invalid date value';
            return null;
        }

        return $candidate->getTimestamp();
    }

    /**
     * @param array<string, mixed> $definition
     * @param array<int, string> $errors
     */
    private function normalizeSingleOption(mixed $value, array $definition, array &$errors): ?string
    {
        if (!is_scalar($value)) {
            $errors[] = 'must be a scalar option value';
            return null;
        }

        $normalized = trim((string) $value);
        if ($normalized === '') {
            $errors[] = 'must not be empty';
            return null;
        }

        $options = array_map(static fn (mixed $option): string => trim((string) $option), $definition['options'] ?? []);
        if ($options !== [] && !in_array($normalized, $options, true)) {
            $errors[] = 'must be one of schema options';
            return null;
        }

        return $normalized;
    }

    /**
     * @param array<string, mixed> $definition
     * @param array<int, string> $errors
     * @return array<int, string>|null
     */
    private function normalizeMultiOption(mixed $value, array $definition, array &$errors): ?array
    {
        if (!is_array($value)) {
            $errors[] = 'must be an array of option values';
            return null;
        }

        $options = array_map(static fn (mixed $option): string => trim((string) $option), $definition['options'] ?? []);
        $normalized = [];

        foreach ($value as $entry) {
            $item = trim((string) $entry);
            if ($item === '') {
                continue;
            }

            if ($options !== [] && !in_array($item, $options, true)) {
                $errors[] = 'contains value outside schema options';
                return null;
            }

            $normalized[] = $item;
        }

        $normalized = array_values(array_unique($normalized));
        if ($normalized === []) {
            $errors[] = 'must contain at least one selected option';
            return null;
        }

        return $normalized;
    }

    /** @param array<string, mixed> $definition */
    private function isEmptyValue(array $definition, mixed $value): bool
    {
        $type = (string) ($definition['type'] ?? 'text');
        if (in_array($type, ['checkbox_multiple', 'repeater'], true)) {
            return !is_array($value) || $value === [];
        }

        if (is_string($value)) {
            return trim($value) === '';
        }

        return $value === null;
    }

    private function toNullableFloat(mixed $value): ?float
    {
        if ($value === null || $value === '') {
            return null;
        }

        if (is_int($value) || is_float($value)) {
            return (float) $value;
        }

        if (is_string($value)) {
            $normalized = str_replace(',', '.', trim($value));
            if (is_numeric($normalized)) {
                return (float) $normalized;
            }
        }

        return null;
    }
}