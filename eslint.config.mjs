// i18n lint for the browser app (translation-quality and regional-formatting specs).
// Usage: npm run lint:i18n
//
// RULE_LEVEL is "warn" (report mode) while task group 8 migrates the app; task 8.7 switches it
// to "error" and makes the step blocking in CI.
const RULE_LEVEL = 'warn';
const APP = 'src/main/resources/META-INF/resources';

const FORMATTING_MESSAGE = 'Format through window.partyhubFormat (format.js), not directly with Intl or toLocale*.';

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
    languageOptions: { ecmaVersion: 'latest', sourceType: 'script' },
    rules: {
      'no-restricted-syntax': [RULE_LEVEL,
        { selector: "CallExpression[callee.property.name=/^toLocale(String|DateString|TimeString)$/]", message: FORMATTING_MESSAGE },
        { selector: "NewExpression[callee.object.name='Intl']", message: FORMATTING_MESSAGE },
        { selector: "CallExpression[callee.object.name='Intl']", message: FORMATTING_MESSAGE },
        { selector: "Literal[value=/^(de-AT|de-DE|en-GB|en-US)$/]", message: 'Hard-coded formatting locale. The locale comes from the i18n runtime.' },
      ],
    },
  },
  {
    // The formatting module and the i18n runtime are the only places that talk to Intl.
    files: [`${APP}/format.js`, `${APP}/i18n/**/*.js`],
    rules: { 'no-restricted-syntax': 'off' },
  },
];
