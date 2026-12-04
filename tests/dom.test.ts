import { describe, expect, it } from 'vitest';
import { clearOnFocus } from '../src/dom';

/** A stand-in input box: just a value, a placeholder and events. */
function box(value: string, placeholder = 'kg') {
  const target = new EventTarget();
  const input = Object.assign(target, { value, placeholder }) as EventTarget & { value: string; placeholder: string };
  clearOnFocus(input as unknown as HTMLInputElement);
  const fire = (type: string) => input.dispatchEvent(new Event(type));
  return { input, fire };
}

describe('clearOnFocus', () => {
  it('empties the box on focus and shows the old value faintly', () => {
    const { input, fire } = box('80');
    fire('focus');
    expect(input.value).toBe('');
    expect(input.placeholder).toBe('80');
  });

  it('puts the old value back if nothing was typed', () => {
    const { input, fire } = box('80');
    fire('focus');
    fire('blur');
    expect(input.value).toBe('80');
    expect(input.placeholder).toBe('kg');
  });

  it('keeps what was typed', () => {
    const { input, fire } = box('80');
    fire('focus');
    input.value = '85';
    fire('input');
    fire('blur');
    expect(input.value).toBe('85');
    expect(input.placeholder).toBe('kg');
  });

  it('lets a box be emptied on purpose', () => {
    const { input, fire } = box('80');
    fire('focus');
    input.value = '8';
    fire('input');
    input.value = '';
    fire('input');
    fire('blur');
    expect(input.value).toBe('');
  });

  it('keeps a value set by + or − while the box had focus', () => {
    const { input, fire } = box('80');
    fire('focus');
    input.value = '82.5';
    fire('blur');
    expect(input.value).toBe('82.5');
  });

  it('leaves an empty box and its placeholder alone', () => {
    const { input, fire } = box('', 'reps');
    fire('focus');
    expect(input.placeholder).toBe('reps');
    fire('blur');
    expect(input.value).toBe('');
    expect(input.placeholder).toBe('reps');
  });
});
