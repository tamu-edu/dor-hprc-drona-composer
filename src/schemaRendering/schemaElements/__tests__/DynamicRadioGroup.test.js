import React from 'react';
import { render, screen, act } from '@testing-library/react';
import DynamicRadioGroup from '../DynamicRadioGroup';
import { FormValuesContext } from '../../FormValuesContext';
import { executeScript } from '../../utils/utils';

jest.mock('../../utils/FormElementWrapper', () => ({ children }) => <div>{children}</div>);
jest.mock('../../utils/utils', () => ({ executeScript: jest.fn() }));

const ctx = { values: [{ name: 'job', value: '101' }], updateValue: () => {}, environment: 'e' };

async function run(options, extra, onChange = jest.fn()) {
  executeScript.mockResolvedValue(options);
  const { container } = render(
    <FormValuesContext.Provider value={ctx}>
      <DynamicRadioGroup name="node" retriever="x.sh" index={4} onChange={onChange}
        retrieverParams={{ JOBID: '$job' }} {...extra} />
    </FormValuesContext.Provider>);
  await act(async () => { await new Promise((r) => setTimeout(r, 700)); });
  return { onChange, container };
}

describe('DynamicRadioGroup stale and empty option lists', () => {
  test('stale value warns while other options exist', async () => {
    await run([{ value: 'n1', label: 'n1' }, { value: 'n2', label: 'n2' }], { value: 'old' });
    expect(screen.getByText(/no longer available/)).toBeInTheDocument();
  });

  test('stale value does not warn when the list is empty', async () => {
    await run([], { value: 'old' });
    expect(screen.queryByText(/no longer available/)).toBeNull();
    expect(screen.getByText('No options available')).toBeInTheDocument();
  });

  test('hideWhenEmpty renders nothing and clears the value', async () => {
    const { onChange, container } = await run([], { value: 'old', hideWhenEmpty: true });
    expect(container).toBeEmptyDOMElement();
    expect(onChange).toHaveBeenCalledWith(4, '');
  });

  test('hideWhenEmpty still shows a non-empty list', async () => {
    await run([{ value: 'n1', label: 'n1' }, { value: 'n2', label: 'n2' }], { hideWhenEmpty: true });
    expect(screen.getByLabelText('n1')).toBeInTheDocument();
  });
});

describe('DynamicRadioGroup hideWhenSingle', () => {
  test('true shows the only option in a read-only box', async () => {
    await run([{ value: '2435736', label: 'Job 2435736' }], { hideWhenSingle: true });
    expect(screen.getByText('Job 2435736')).toBeInTheDocument();
    expect(screen.getByText('only option')).toBeInTheDocument();
  });

  test('"hide" shows nothing, keeps the value, and drops a bar layout with it', async () => {
    const { onChange, container } = await run([{ value: '2435736', label: 'Job 2435736' }],
      { hideWhenSingle: 'hide', layout: [{ preset: 'bar', title: 'Job:' }] });
    expect(screen.queryByText('Job 2435736')).toBeNull();
    expect(screen.queryByText('Job:')).toBeNull();
    const hidden = container.querySelector('input[type="hidden"][name="node"]');
    expect(hidden.value).toBe('2435736');
    expect(onChange).toHaveBeenCalledWith(4, '2435736');
  });

  test('"hide" still shows the picker with two options', async () => {
    await run([{ value: '1', label: 'Job 1' }, { value: '2', label: 'Job 2' }],
      { hideWhenSingle: 'hide', layout: [{ preset: 'bar', title: 'Job:' }] });
    expect(screen.getByText('Job:')).toBeInTheDocument();
    expect(screen.getByLabelText('Job 2')).toBeInTheDocument();
  });
});

describe('DynamicRadioGroup autoSelect "active"', () => {
  test('selects the waiting job, not the first one', async () => {
    const { onChange } = await run([{ value: '1', label: 'MSA (CPU)', state: 'completed' },
                                    { value: '2', label: 'Prediction (GPU)', state: 'pending' }],
                                   { autoSelect: 'active' });
    expect(onChange).toHaveBeenCalledWith(4, '2');
  });

  test('keeps a job the user picked', async () => {
    const { onChange } = await run([{ value: '1', label: 'MSA (CPU)', state: 'completed' },
                                    { value: '2', label: 'Prediction (GPU)', state: 'running' }],
                                   { autoSelect: 'active', value: '1' });
    expect(onChange).not.toHaveBeenCalled();
  });
});
