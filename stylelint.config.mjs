// Logical-CSS lint (translation-quality spec): physical directions break RTL layouts.
// Usage: npm run lint:css. Covers the Keycloak theme and the app CSS (vendored CSS excluded).
export default {
  extends: ['stylelint-plugin-logical-css/configs/recommended'],
  rules: {
    // overflow-inline/-block are not supported in Chromium yet; overflow-x/-y behave the same
    // in horizontal writing modes, which are the only ones PartyHub uses.
    // Visible text belongs in the catalogs: CSS content may only read it from an attribute
    // (content: attr(data-label)) that data-i18n-attr translates.
    'declaration-property-value-disallowed-list': [{ content: ['/^["\'][^"\']*[A-Za-z]{2}/'] }, { severity: 'error' }],
    'logical-css/require-logical-properties': [true, { ignore: ['overflow-x', 'overflow-y'], severity: 'error' }],
  },
};
