// Logical-CSS lint (translation-quality spec): physical directions break RTL layouts.
// Usage: npm run lint:css. Covers the Keycloak theme and the app CSS (vendored CSS excluded).
export default {
  extends: ['stylelint-plugin-logical-css/configs/recommended'],
  rules: {
    // overflow-inline/-block are not supported in Chromium yet; overflow-x/-y behave the same
    // in horizontal writing modes, which are the only ones PartyHub uses.
    'logical-css/require-logical-properties': [true, { ignore: ['overflow-x', 'overflow-y'], severity: 'error' }],
  },
};
