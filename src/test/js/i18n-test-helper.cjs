// English i18n stand-in for VM tests of app scripts: the vendored i18next with the real `en`
// catalogs, exposing the parts of window.partyhubI18n that scripts use.
const fs = require('node:fs');
const path = require('node:path');

const web = path.resolve(__dirname, '../../main/resources/META-INF/resources');
const enDir = path.join(web, 'i18n/locales/en');

function englishI18n() {
  const i18next = require(path.join(web, 'vendor/i18next/i18next.min.js')).createInstance();
  const resources = { en: {} };
  for (const file of fs.readdirSync(enDir).filter(f => f.endsWith('.json'))) {
    resources.en[path.basename(file, '.json')] = JSON.parse(fs.readFileSync(path.join(enDir, file), 'utf8'));
  }
  const namespaces = Object.keys(resources.en);
  i18next.init({
    lng: 'en', fallbackLng: 'en', resources, ns: namespaces, defaultNS: 'common',
    fallbackNS: namespaces.filter(ns => ns !== 'common'), nsSeparator: false,
    interpolation: { escapeValue: false }, initAsync: false,
  });
  const t = (key, options) => i18next.t(key, options);
  const exists = key => i18next.exists(key);
  return {
    t,
    exists,
    ready: () => Promise.resolve(),
    language: () => 'en',
    bind(el, key, options) {
      el.setAttribute?.('data-i18n', key);
      el.textContent = t(key, options);
      return el;
    },
    clear(el) {
      el.removeAttribute?.('data-i18n');
      el.textContent = '';
      return el;
    },
    bindAttr(el, name, key, options) {
      el.setAttribute(name, t(key, options));
      return el;
    },
    errorText(source, fallbackKey = 'error.generic') {
      const code = source?.code ?? source?.body?.code;
      return code && exists(`error.${code}`) ? t(`error.${code}`) : t(fallbackKey);
    },
    fieldErrorText: code => (exists(`error.field.${code}`) ? t(`error.field.${code}`) : t('error.field.invalid')),
    onChange: () => () => {},
  };
}

module.exports = { englishI18n };
