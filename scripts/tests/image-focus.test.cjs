const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require.resolve('../../src/main/resources/META-INF/resources/image-focus.js'), 'utf8');

test('centers subject within available crop and recalculates on resize', () => {
  const window = {};
  let resize;
  class ResizeObserver {
    constructor(callback) { resize = callback; }
    observe() {}
    disconnect() {}
  }
  vm.runInNewContext(source, { window, ResizeObserver });
  const image = { style: {}, naturalWidth: 400, naturalHeight: 200, clientWidth: 100, clientHeight: 100 };
  window.applyImageFocus(image, { x: .375, y: .9 });
  assert.equal(image.style.objectPosition, '25% 50%');
  image.clientWidth = 300;
  resize();
  assert.equal(image.style.objectPosition, '50% 100%');
  window.applyImageFocus(image, null);
  assert.equal(image.style.objectPosition, '50% 50%');
});
