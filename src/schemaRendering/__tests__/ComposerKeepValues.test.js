import React, { createRef } from 'react';
import { render, act, fireEvent } from '@testing-library/react';
import Composer from '../Composer';

// Hidden fields keep their value and get it back when shown again; "has changes" only counts
// what the user changed

const fields = {
  mode: { type: 'radioGroup', name: 'mode', value: 'create',
          options: [{ label: 'Create', value: 'create' }, { label: 'Manage', value: 'manage' }] },
  jobName: { type: 'text', name: 'jobName', label: 'Job name', condition: 'mode.create' },
  action: { type: 'select', name: 'action', condition: 'mode.manage', resetAfterSubmit: true,
            options: [{ value: 'none', label: 'No Action' }, { value: 'delete', label: 'Delete' }],
            value: { value: 'none', label: 'No Action' } },
};

const renderComposer = async (extra = {}) => {
  const ref = createRef();
  await act(async () => {
    render(<Composer ref={ref} fields={fields} environment={{ env: 'T', src: '/e' }} setError={() => {}} {...extra} />);
  });
  return ref;
};
const input = () => document.querySelector('input[name="jobName"]');
const radio = (value) => document.querySelector(`input[type="radio"][value="${value}"]`);

test('Create -> Manage -> Create brings the typed job name back', async () => {
  await renderComposer();
  await act(async () => { fireEvent.change(input(), { target: { value: 'run-1' } }); });
  await act(async () => { fireEvent.click(radio('manage')); });
  expect(input()).toBeNull();
  await act(async () => { fireEvent.click(radio('create')); });
  expect(input().value).toBe('run-1');
});

test('has changes: reported after a user change, cleared by markSaved', async () => {
  const onChanges = jest.fn();
  const ref = await renderComposer({ onChangesChange: onChanges });
  expect(onChanges).toHaveBeenLastCalledWith(false);

  await act(async () => { fireEvent.change(input(), { target: { value: 'run-1' } }); });
  expect(onChanges).toHaveBeenLastCalledWith(true);

  await act(async () => { ref.current.markSaved(); });
  expect(onChanges).toHaveBeenLastCalledWith(false);
});

test('values set by the program (not during a user event) are not changes', async () => {
  const onChanges = jest.fn();
  const ref = await renderComposer({ onChangesChange: onChanges });
  await act(async () => { ref.current.setValues({ jobName: 'from-a-link' }); });
  expect(onChanges).toHaveBeenLastCalledWith(false);
});
