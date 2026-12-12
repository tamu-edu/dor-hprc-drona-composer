import React, { createRef } from 'react';
import { render, act } from '@testing-library/react';
import Composer from '../Composer';

// resetAfterSubmit: after a successful run, flagged fields go back to their schema default;
// other fields keep what the user set

const fields = {
  action: {
    type: 'select', name: 'action', resetAfterSubmit: true,
    options: [{ value: 'none', label: 'No Action' }, { value: 'delete', label: 'Delete' }],
    value: { value: 'none', label: 'No Action' },
  },
  card: {
    type: 'container',
    elements: {
      wipe: { type: 'checkbox', name: 'wipe', label: 'Also delete files', value: 'yes', condition: 'action.delete', resetAfterSubmit: true },
    },
  },
  cpus: { type: 'number', name: 'cpus', value: '4' },
};

const find = (list, name) => {
  for (const f of list) {
    if (f.name === name) return f;
    if (f.elements) { const hit = find(f.elements, name); if (hit) return hit; }
  }
  return null;
};

test('flagged fields reset to their defaults, the others keep their values', async () => {
  const ref = createRef();
  await act(async () => {
    render(<Composer ref={ref} fields={fields} environment={{ env: 'T', src: '/e' }} setError={() => {}} />);
  });
  await act(async () => {
    ref.current.setValues({ action: { value: 'delete', label: 'Delete' }, wipe: 'yes', cpus: '16' });
  });
  expect(find(ref.current.getFields(), 'wipe').value).toBe('yes');

  let count;
  await act(async () => { count = ref.current.resetAfterSubmit(); });
  expect(count).toBe(2);
  const after = ref.current.getFields();
  expect(find(after, 'action').value).toEqual({ value: 'none', label: 'No Action' });
  expect(find(after, 'wipe').value).toBe('');
  expect(find(after, 'wipe').isVisible).toBe(false);
  expect(find(after, 'cpus').value).toBe('16');
});

test('a schema without flags: nothing changes', async () => {
  const ref = createRef();
  await act(async () => {
    render(<Composer ref={ref} fields={{ cpus: { type: 'number', name: 'cpus', value: '4' } }} environment={{ env: 'T', src: '/e' }} setError={() => {}} />);
  });
  let count;
  await act(async () => { count = ref.current.resetAfterSubmit(); });
  expect(count).toBe(0);
});
