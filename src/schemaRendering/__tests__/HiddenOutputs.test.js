import React from 'react';
import { render, act } from '@testing-library/react';
import Composer from '../Composer';

const okResponse = (payload) => ({
  ok: true,
  json: () => Promise.resolve(payload),
  text: () => Promise.resolve(payload),
});

const errorResponse = () => ({
  ok: false,
  status: 500,
  json: () => Promise.resolve({ message: 'squeue failed' }),
});

// Advance time and let the mocked fetch settle
async function poll(ms) {
  await act(async () => { jest.advanceTimersByTime(ms); });
  await act(async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); });
}

beforeEach(() => {
  jest.useFakeTimers();
  global.document.dashboard_url = 'http://test.com';
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('Hidden outputs', () => {
  const fields = {
    both: {
      type: 'hidden', name: 'job', retriever: 'states.sh', refreshInterval: 10, failureNotice: 'No status',
      outputs: { job: 'j', workflow: 'w', count: 'n', absent: 'j' },
    },
    box: {
      type: 'container',
      elements: {
        workflow: { type: 'hidden', name: 'workflow', retriever: 'workflow.sh' },
        count: { type: 'hidden', name: 'count' },
      },
    },
    shown: { type: 'hidden', name: 'shown', value: 'yes', condition: 'workflow.DONE' },
  };
  const environment = { env: 'Test', src: '/envs' };
  const value = (container, name) => container.querySelector(`input[name="${name}"]`)?.value;

  async function renderForm(answers) {
    global.fetch = jest.fn((url) => Promise.resolve(answers[url.includes('workflow.sh') ? 'workflow' : 'both']));
    jest.spyOn(console, 'log').mockImplementation(() => {});
    let container;
    await act(async () => {
      ({ container } = render(<Composer fields={fields} environment={environment} setError={() => {}} />));
    });
    await poll(500);
    return container;
  }
  const json = (data) => okResponse(JSON.stringify(data));

  it('fills every field of the form from one answer, also one with a retriever of its own', async () => {
    const answers = { both: json({ j: 'RUNNING', w: 'RUNNING', n: 2 }), workflow: okResponse('RUNNING') };
    const container = await renderForm(answers);
    expect(['job', 'workflow', 'count', 'shown', 'absent'].map((name) => value(container, name)))
      .toEqual(['RUNNING', 'RUNNING', '2', undefined, undefined]);

    const requests = global.fetch.mock.calls.length;
    answers.both = json({ j: 'DONE', w: 'DONE' });
    await poll(10000);
    expect(global.fetch.mock.calls.length).toBe(requests + 1);
    // the value sent with the form follows, and so do conditions; a key that is missing gives an empty field
    expect(['job', 'workflow', 'count', 'shown'].map((name) => value(container, name))).toEqual(['DONE', 'DONE', '', 'yes']);
  });

  it('keeps all fields when the retriever fails or prints no object', async () => {
    const answers = { both: json({ j: 'RUNNING', w: 'RUNNING', n: 1 }), workflow: okResponse('RUNNING') };
    const container = await renderForm(answers);
    for (const answer of [errorResponse(), okResponse('oops')]) {
      answers.both = answer;
      await poll(10000);
      expect(['job', 'workflow', 'count'].map((name) => value(container, name))).toEqual(['RUNNING', 'RUNNING', '1']);
    }
  });
});
