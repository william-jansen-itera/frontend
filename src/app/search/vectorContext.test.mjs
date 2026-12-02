import assert from 'node:assert/strict';
import test from 'node:test';
import { getDistinctVectorContext, splitVectorContext } from './vectorContext.js';

test('vector context highlights query substrings case-insensitively, including Danish word forms', () => {
  const parts = splitVectorContext('Softbaits og sandartens BYTTESTØRRELSE.', 'softbait sandart størrelse');
  assert.deepEqual(parts.filter((part) => part.highlighted).map((part) => part.text), [
    'Softbait', 'sandart', 'STØRRELSE',
  ]);
  assert.equal(parts.map((part) => part.text).join(''), 'Softbaits og sandartens BYTTESTØRRELSE.');
});

test('literal regex characters and overlapping matches preserve the original text', () => {
  assert.deepEqual(splitVectorContext('a+b [fish] .*', 'a+b [fish] .*').filter((part) => part.highlighted)
    .map((part) => part.text), ['a+b', '[fish]', '.*']);
  assert.deepEqual(splitVectorContext('ababa', 'aba bab'), [{ text: 'ababa', highlighted: true }]);
  const html = '<img src=x onerror=alert(1)>';
  assert.equal(splitVectorContext(html, 'img').map((part) => part.text).join(''), html);
});

test('vector context remains available without token overlap and skips only fully repeated passages', () => {
  const context = 'Zander prefer small prey.';
  assert.deepEqual(splitVectorContext(context, 'sandart'), [{ text: context, highlighted: false }]);
  assert.deepEqual(splitVectorContext(context, ''), [{ text: context, highlighted: false }]);
  assert.equal(getDistinctVectorContext(context, 'Zander [[H]]prefer[[/H]] small prey.'), null);
  assert.equal(getDistinctVectorContext(context, 'Zander prefer small prey. More evidence.'), null);
  assert.equal(getDistinctVectorContext(context, 'Zander prefer...'), context);
  assert.equal(getDistinctVectorContext(context, 'Topic > Zander'), context);
  assert.equal(getDistinctVectorContext('', 'Topic'), null);
});
