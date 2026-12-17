const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const source = readFileSync(join(__dirname, '..', 'public', 'ui', '_assets', 'js', 'admin-form-templates.js'), 'utf8');
const classSource = source.slice(0, source.indexOf("document.addEventListener('DOMContentLoaded'"));
const context = {
  Intl,
  console,
  window: {},
  document: {},
  HTMLInputElement: function () {},
  HTMLTextAreaElement: function () {},
  HTMLSelectElement: function () {},
  HTMLElement: function () {},
};
vm.createContext(context);
vm.runInContext(classSource + '\nthis.AdminSessionTemplatesUI = AdminSessionTemplatesUI;', context);

function editor() {
  const instance = Object.create(context.AdminSessionTemplatesUI.prototype);
  instance.editorIdCounter = 0;
  instance.elements = {};
  instance.catalogs = { articles: [], menus: [], media: [] };
  return instance;
}

test('normalizer preserves the final empty section and alternate child arrays', () => {
  const ui = editor();
  const state = ui.normalizeSchema([
    { type: 'letterhead', form_title: 'Vertrag' },
    { type: 'Section', field_key: 'first', label: 'Erste', fields: [{ type: 'text', field_key: 'name' }] },
    { type: 'section', field_key: 'last', label: 'Letzte', children: [] },
  ]);

  assert.deepEqual(Array.from(state.sections, (section) => section.id), ['first', 'last']);
  assert.equal(state.sections[1].label, 'Letzte');
  assert.equal(state.sections[1].items.length, 0);
  assert.equal(state.sections[0].items[0].field_key, 'name');
});

test('JSON edits are applied to the visual editor without being overwritten', () => {
  const ui = editor();
  ui.editorMode = 'json';
  ui.elements = {
    schemaJsonInput: { value: JSON.stringify([
      { type: 'letterhead', form_title: 'Vertrag' },
      { type: 'section', field_key: 'first', label: 'Erste', items: [] },
      { type: 'section', field_key: 'last', label: 'Letzte', items: [] },
    ]) },
    visualView: { hidden: true },
    jsonView: { hidden: false },
    btnEditorModeVisual: { classList: { toggle() {} }, setAttribute() {} },
    btnEditorModeJson: { classList: { toggle() {} }, setAttribute() {} },
    btnAddSection: { hidden: false },
  };
  const shellClasses = new Set();
  ui.elements.visualView.closest = () => ({
    classList: { toggle: (name, enabled) => enabled ? shellClasses.add(name) : shellClasses.delete(name) },
  });
  ui.renderEditor = () => {};
  ui.saveEditorDraft = () => {};
  ui.clearFieldError = () => {};
  ui.setFieldError = () => {};
  ui.showNotification = () => {};

  assert.equal(ui.setEditorMode('visual'), true);
  assert.deepEqual(Array.from(ui.editorState.sections, (section) => section.id), ['first', 'last']);
  assert.equal(JSON.parse(ui.elements.schemaJsonInput.value).at(-1).field_key, 'last');
  assert.equal(shellClasses.has('is-json-mode'), false);
  assert.equal(ui.elements.btnAddSection.hidden, false);

  ui.editorMode = 'visual';
  ui.setEditorMode('json');
  assert.equal(shellClasses.has('is-json-mode'), true);
  assert.equal(ui.elements.btnAddSection.hidden, true);
});

test('schema roundtrip keeps every top-level section in the JSON view', () => {
  const ui = editor();
  ui.editorState = ui.normalizeSchema([
    { type: 'letterhead', form_title: 'Vertrag' },
    { type: 'section', field_key: 'first', label: 'Erste', items: [{ type: 'text', field_key: 'name' }] },
    { type: 'section', field_key: 'last', label: 'Letzte', items: [{ type: 'static_text', field_key: 'end', content: 'Ende' }] },
  ]);

  const schema = ui.buildSchemaFromEditor();
  assert.equal(schema.filter((item) => item.type === 'section').length, 2);
  assert.equal(schema.at(-1).field_key, 'last');
  assert.equal(schema.at(-1).items[0].field_key, 'end');
});

test('repeater default items survive the editor roundtrip', () => {
  const ui = editor();
  ui.editorState = ui.normalizeSchema([
    { type: 'letterhead', form_title: 'Vertrag' },
    {
      type: 'section',
      field_key: 'services',
      label: 'Leistungen',
      items: [
        { type: 'text', field_key: 'intro', label: 'Einleitung', default_value: 'Vorgefertigter Text' },
        { type: 'textarea', field_key: 'notes', label: 'Notizen', default_value: 'Zeile 1\nZeile 2' },
        { type: 'number', field_key: 'quantity', label: 'Menge', default_value: '3,5', bold: true, underline: true },
        { type: 'payment_data', field_key: 'payment_data', label: 'Zahlungsdaten' },
        {
          type: 'repeater',
          field_key: 'service_items',
          items: [{ type: 'text', field_key: 'description' }],
          default_items: [{ description: 'Hosting der Website' }, { description: 'Wartung' }],
        },
      ],
    },
  ]);

  const schema = ui.buildSchemaFromEditor();
  assert.equal(schema[1].items[0].default_value, 'Vorgefertigter Text');
  assert.equal(schema[1].items[1].default_value, 'Zeile 1\nZeile 2');
  assert.equal(schema[1].items[2].default_value, '3,5');
  assert.equal(schema[1].items[2].bold, true);
  assert.equal(schema[1].items[2].underline, true);
  assert.equal(schema[1].items[3].type, 'payment_data');
  assert.deepEqual(Array.from(schema[1].items[4].default_items), [
    { description: 'Hosting der Website' },
    { description: 'Wartung' },
  ]);
  assert.equal(ui.defaultItemsToText(schema[1].items[4]), 'Hosting der Website\nWartung');

  const sectionId = ui.editorState.sections[0].id;
  const fieldId = ui.editorState.sections[0].items[4].id;
  ui.renderEditor = () => {};
  ui.moveDefaultItem(sectionId, fieldId, 1, 0);
  assert.deepEqual(Array.from(ui.editorState.sections[0].items[4].default_items), [
    { description: 'Wartung' },
    { description: 'Hosting der Website' },
  ]);
});
