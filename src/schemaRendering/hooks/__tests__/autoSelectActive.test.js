import { activeOption } from '../useAutoSelect';

// autoSelect "active": running job first, else a pending one, else the last job

const job = (value, state) => ({ value, label: `Job ${value}`, state });

test('a running job wins over pending and finished ones', () => {
  expect(activeOption([job('1', 'completed'), job('2', 'pending'), job('3', 'running')]).value).toBe('3');
});

test('without a running job, the first pending one (AlphaFold: CPU done, GPU waiting)', () => {
  expect(activeOption([job('1', 'completed'), job('2', 'pending')]).value).toBe('2');
});

test('all finished: the last job', () => {
  expect(activeOption([job('1', 'completed'), job('2', 'failed')]).value).toBe('2');
});

test('options without a state: the last one', () => {
  expect(activeOption([{ value: 'a' }, { value: 'b' }]).value).toBe('b');
});
