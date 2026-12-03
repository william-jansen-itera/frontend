import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createTranslator } from 'next-intl';
import { loadBindings, transform } from 'next/dist/build/swc/index.js';
import { validateInteractionDescriptor } from '../../shared/interactions.js';

const componentUrl = new URL('./InteractionCard.js', import.meta.url);
await loadBindings();
const { code } = await transform(await readFile(componentUrl, 'utf8'), {
  filename: componentUrl.pathname,
  jsc: { parser: { syntax: 'ecmascript', jsx: true }, transform: { react: { runtime: 'automatic' } }, target: 'es2022' },
  module: { type: 'es6' },
});
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '@/shared/interactions') {
      return nextResolve(new URL('../../shared/interactions.js', import.meta.url).href, context);
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === componentUrl.href) return { format: 'module', source: code, shortCircuit: true };
    if (url === new URL('./page.module.css', import.meta.url).href) {
      return { format: 'module', source: 'export default {};', shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});
const { default: InteractionCard } = await import(componentUrl.href);
hooks.deregister();

const card = {
  schemaVersion: 1, workflow: 'quiz', interactionId: 'quiz-test', stepId: 'question-2', version: 3,
  title: 'Animal quiz', prompt: 'What covers birds?', summary: 'One skipped.',
  status: 'active', progress: { current: 2, total: 2 }, allowedActions: ['submit', 'reveal'],
  values: { answer: '' }, fields: [{ id: 'answer', label: 'Your answer', type: 'text', required: true, options: [] }],
  review: { title: 'Answer explanations', details: ['Where do fish live?', 'Fish live in water.'], items: [] },
};

test('one collapsed answer review renders at the top before progress, the next question and its input', () => {
  const html = renderToStaticMarkup(createElement(InteractionCard, {
    interaction: validateInteractionDescriptor(card), translate: (key) => key, onAction: () => {},
  }));
  const questionAt = html.indexOf(card.review.details[0]);
  const answerAt = html.indexOf(card.review.details[1]);
  const nextAt = html.indexOf(card.prompt);
  assert.ok(questionAt >= 0 && questionAt < answerAt && answerAt < html.indexOf('Interaction.Question') &&
    answerAt < nextAt && nextAt < html.indexOf('<form'));
  assert.equal(html.split(card.review.details[1]).length - 1, 1);
  assert.equal(html.split('<details>').length - 1, 1);
  assert.doesNotMatch(html, /<details open|Revealed answer/);
  const withoutReview = { ...card };
  delete withoutReview.review;
  assert.doesNotMatch(renderToStaticMarkup(createElement(InteractionCard, {
    interaction: withoutReview, translate: (key) => key, onAction: () => {},
  })), /<details|Fish live in water/);
});

test('quiz progress names questions while structured collections retain steps in both languages', async () => {
  for (const [language, questionLabel, stepLabel] of [
    ['en', 'Question 1 of 5', 'Step 1 of 5'],
    ['da', 'Spørgsmål 1 af 5', 'Trin 1 af 5'],
  ]) {
    const messages = JSON.parse(await readFile(new URL(`../language/${language}.json`, import.meta.url), 'utf8'));
    const translate = createTranslator({ locale: language, messages, namespace: 'Pages.Chat' });
    for (const workflow of ['quiz', 'structured-input']) {
      const html = renderToStaticMarkup(createElement(InteractionCard, {
        interaction: validateInteractionDescriptor({
          ...card, workflow, progress: { current: 1, total: 5 }, allowedActions: ['submit', 'cancel'],
        }),
        translate, onAction: () => {},
      }));
      assert.ok(html.includes(`<p>${workflow === 'quiz' ? questionLabel : stepLabel}</p>`));
      assert.ok(!html.includes(`<p>${workflow === 'quiz' ? stepLabel : questionLabel}</p>`));
    }
  }
});

test('the skipped-question notice ends the answer review after the revealed answer and option explanations', () => {
  for (const footer of ['Svaret er vist; spørgsmålet er sprunget over.', 'Answer revealed; question skipped.']) {
    const review = {
      ...card.review, footer,
      items: [{ id: 'option-1', text: 'Water - Correct: Fish live in water.' }],
    };
    const html = renderToStaticMarkup(createElement(InteractionCard, {
      interaction: validateInteractionDescriptor({ ...card, review }),
      translate: (key) => key, onAction: () => {},
    }));
    const answerAt = html.indexOf(review.details[1]);
    const explanationAt = html.indexOf(review.items[0].text);
    const footerAt = html.indexOf(footer);
    assert.ok(answerAt >= 0 && answerAt < explanationAt && explanationAt < footerAt);
    assert.ok(html.includes(`<p>${footer}</p></details>`));
    assert.equal(html.split(footer).length - 1, 1);
  }
});
