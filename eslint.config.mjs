// i18n lint for the browser app (translation-quality and regional-formatting specs).
// Usage: npm run lint:i18n
//
// Two rules:
// - i18next/no-literal-string: user-facing text must come from the catalogs (partyhubI18n.t).
//   Technical strings (identifiers, CSS classes and selectors, event names, keys, URLs, MIME
//   types, markup without text) are exempt through the documented patterns below, never through
//   per-line suppressions.
// - no-restricted-syntax: formatting goes through format.js, never toLocale* or Intl directly.
//
// RULE_LEVEL is "warn" (report mode) while task group 8 migrates the app; task 8.7 switches it
// to "error" and makes the step blocking in CI.
import i18next from 'eslint-plugin-i18next';

const RULE_LEVEL = 'warn';
const APP = 'src/main/resources/META-INF/resources';

const FORMATTING_MESSAGE = 'Format through window.partyhubFormat (format.js), not directly with Intl or toLocale*.';
/**
 * Markup (template literal parts) without visible text: an optional attribute tail of a tag
 * opened in an earlier part, then only tags, entities and characters without letters. Text
 * attributes with a literal value never count as markup.
 */
const MARKUP_WITHOUT_TEXT = String.raw`(?![\s\S]*\b(?:aria-label|aria-description|title|alt|placeholder)\s*=\s*["'][^"'$]*[A-Za-z])(?:[^<>]*>)?(?:[^A-Za-z<>&]|&[a-z]+;|&|<[^>]*>|<[^>]*$)*`;

const TECHNICAL_WORDS = [
  '[0-9!-/:-@[-`{-~\\s]+', // no letters at all
  '[A-Z0-9_-]+', // enum values, constants, HTTP methods
  '[A-Z][a-z]?', // two-letter identifier parts such as "Id"
  '\\d+[a-z]{1,2}', // technical ranges and sizes such as "30d"
  'var\\(--[\\w-]+\\)', // CSS custom property references
  'openid(?:\\s+[a-z]+)*', // OIDC scope lists
  '[a-z]+(?:start|end|move)(?:\\s+[a-z]+(?:start|end|move))+', // event name lists such as "dragstart zoomstart"
  'T[\\d:.]+Z?', // ISO time suffixes
  '[a-z_][a-zA-Z0-9_:./+-]*', // identifiers, CSS classes, keys, event names, MIME types
  '(?=\\S*[-_])[a-z][a-zA-Z0-9_-]*(?:\\s+[a-z][a-zA-Z0-9_-]*)+', // class lists such as "btn btn-primary" (a hyphenated or underscored first class)
  '(?:[.#[:>*~+]|[a-z][a-z0-9-]*[.#[:]).*', // CSS selectors
  '(?:https?:|mailto:|tel:|data:|blob:|/|\\.\\.?/|\\?|#|&).*', // URLs, paths, query strings
  '(?:Bearer|Content-Type|Authorization|Accept|Cache-Control|Location|PartyHub|DOMContentLoaded)\\s*', // headers, brand, events
  '=?(?:;\\s*(?:Path|SameSite|Max-Age|Secure|Expires|Domain)(?:=[^;]*)?)+', // cookie attributes
  MARKUP_WITHOUT_TEXT,
  '(?=.*[="\'])[\\s"\'=a-z-]*', // attribute fragments between template expressions (contain = or a quote)
];

const TECHNICAL_CALLEES = [
  // Only callees whose arguments are technical: an excluded callee exempts its whole argument
  // subtree, so callees that take callbacks or nested content (addEventListener, then, append,
  // Error, …) stay checked.
  'i18n(ext)?', 't', 'partyhubI18n\\.t', 'require', 'CustomEvent', 'Event',
  'getElementById', 'querySelector(All)?', 'closest', 'matches', 'getElementsBy\\w+',
  'getAttribute', 'removeAttribute', 'hasAttribute', 'toggleAttribute',
  'createElement(NS)?', 'classList\\.\\w+', 'setProperty', 'getPropertyValue', 'matchMedia',
  'includes', 'indexOf', 'lastIndexOf', 'endsWith', 'startsWith', 'split', 'padStart', 'padEnd',
  'getItem', 'setItem', 'removeItem', 'fetch', 'apiCall', 'URL', 'URLSearchParams',
  'encodeURIComponent', 'decodeURIComponent', 'RegExp', 'Date', 'Number', 'parseInt', 'parseFloat',
  'console\\.\\w+', 'scrollTo', 'replaceState', 'pushState', 'assign', 'open', 'importScripts',
  // Error messages are developer text for logs. They are never shown: ERROR_MESSAGE_SHOWN below
  // forbids reading error.message outside console calls, so the UI uses keys or errorText().
  'Error', '[A-Z]\\w*Error',
];

const ERROR_MESSAGE_SHOWN = {
  selector: "MemberExpression[property.name='message'][object.name=/^(e|err|error|failure|ex|reason|cause)$/]:not(CallExpression[callee.object.name='console'] *)",
  message: 'Error messages are developer text. Show a translated key or partyhubI18n.errorText(error) instead.',
};

const TECHNICAL_PROPERTIES = [
  // Not the plugin's default '[A-Z_-]+': enum-keyed maps such as { LINK_EXPIRED: "…" } hold text.
  'method', 'mode', 'credentials', 'cache', 'headers', 'Content-Type', 'Accept',
  'type', 'className', 'id', 'name', 'key', 'href', 'src', 'rel', 'target', 'role', 'behavior',
  'block', 'inline', 'event', 'icon', 'variant', 'kind', 'status', 'tone', 'field', 'code', 'path',
  'url', 'endpoint', 'selector', 'storageKey', 'dateStyle', 'timeStyle', 'style', 'currency',
  'currencyDisplay', 'unit', 'numeric', 'weekday', 'month', 'day', 'year', 'hour', 'minute',
  'second', 'timeZone', 'hourCycle', 'loading', 'decoding', 'accept', 'autocomplete', 'inputmode',
  'sort', 'order', 'filter', 'view', 'tab', 'scope', 'visibility', 'privacy', 'layout', 'prompt',
  'max_age', 'kc_action', 'response_type', 'i18nKey', 'labelKey', 'titleKey', 'hintKey', 'textKey',
  'messageKey', 'ns', 'namespace', 'dateFormat', 'altFormat', 'locale',
];

export default [
  {
    ignores: [`${APP}/vendor/**`, `${APP}/**/*.generated.js`],
  },
  {
    // Existing code carries eslint-disable comments for rules this config does not enable.
    linterOptions: { reportUnusedDisableDirectives: 'off' },
  },
  {
    files: [`${APP}/**/*.js`],
    plugins: { i18next },
    languageOptions: { ecmaVersion: 'latest', sourceType: 'script' },
    rules: {
      'i18next/no-literal-string': [RULE_LEVEL, {
        mode: 'all',
        'should-validate-template': true,
        message: 'User-facing text must come from the i18n catalogs (partyhubI18n.t)',
        words: { exclude: TECHNICAL_WORDS },
        callees: { exclude: TECHNICAL_CALLEES },
        'object-properties': { exclude: TECHNICAL_PROPERTIES },
      }],
      'no-restricted-syntax': [RULE_LEVEL,
        { selector: "CallExpression[callee.property.name=/^toLocale(String|DateString|TimeString)$/]", message: FORMATTING_MESSAGE },
        { selector: "NewExpression[callee.object.name='Intl']", message: FORMATTING_MESSAGE },
        { selector: "CallExpression[callee.object.name='Intl']", message: FORMATTING_MESSAGE },
        { selector: "Literal[value=/^(de-AT|de-DE|en-GB|en-US)$/]", message: 'Hard-coded formatting locale. The locale comes from the i18n runtime.' },
        ERROR_MESSAGE_SHOWN,
      ],
    },
  },
  {
    // The formatting module and the i18n runtime are the only places that talk to Intl; their
    // remaining strings are technical (registry codes, storage keys, dev-only warnings).
    files: [`${APP}/format.js`, `${APP}/i18n/**/*.js`],
    rules: { 'no-restricted-syntax': 'off', 'i18next/no-literal-string': 'off' },
  },
];
