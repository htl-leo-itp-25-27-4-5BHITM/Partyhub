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
  image.clientWidth = 200;
  window.applyImageFocus(image, { x: .375, y: .625, zoom: 2 });
  assert.equal(image.style.objectPosition, '25% 75%');
  assert.equal(image.style.scale, '2');
  assert.equal(image.style.transformOrigin, '25% 75%');
  window.applyImageFocus(image, null);
  assert.equal(image.style.scale, '1');
  assert.equal(image.style.clipPath, '');
  assert.equal(image.style.objectPosition, '50% 50%');
});

test('rotated crop fills the frame and can reset to the original', () => {
  const window = {};
  class ResizeObserver { observe() {} disconnect() {} }
  vm.runInNewContext(source, { window, ResizeObserver });
  const image = { style: {}, naturalWidth: 400, naturalHeight: 200, clientWidth: 320, clientHeight: 180 };
  for (const rotation of [90, -90, 180, 13, -32]) {
    const focus = { x: .2, y: .8, zoom: 1.1, rotation };
    window.applyImageFocus(image, focus);
    const [a,b,c,d,e,f] = image.style.transform.slice(7,-1).split(',').map(Number);
    const points = image.style.clipPath.match(/[-+.0-9e]+%/g).map(v => parseFloat(v) / 100);
    for (let i = 0; i < 4; i++) {
      const x = points[i*2] * 320, y = points[i*2+1] * 180;
      assert.ok(x >= -1e-6 && x <= 320.000001 && y >= -1e-6 && y <= 180.000001);
      assert.ok(Math.abs(a*x+c*y+e-[0,320,320,0][i]) < 1e-6);
      assert.ok(Math.abs(b*x+d*y+f-[0,0,180,180][i]) < 1e-6);
    }
  }
  window.applyImageFocus(image, null);
  assert.equal(image.style.transform, '');
  assert.equal(image.style.objectFit, '');
});
