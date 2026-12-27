'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { buildExamples, listExampleSources } = require('../tools/build-examples');

test('every example has a current, self-contained single-file copy', () => {
  const report = buildExamples({ check: true });
  assert.deepEqual(report.problems, [], report.problems.join('\n'));
  assert.deepEqual(report.examples.map((example) => example.name), listExampleSources());
  assert.deepEqual(listExampleSources(), ['minimal-3p', 'motion-lab', 'product-launch']);
  for (const example of report.examples) {
    assert.ok(example.bytes > 20000, example.name + ' should include runtime and payload');
    assert.ok(example.pages >= 3);
  }
});
