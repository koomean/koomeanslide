// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import { Section } from '../src/ui';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('a section that folds', () => {
  const show = (title: string, defaultOpen: boolean) => {
    const host = document.createElement('div'), root = createRoot(host);
    act(() => root.render(<Section title={title} collapsible defaultOpen={defaultOpen}>inside</Section>));
    return { open: () => host.textContent!.includes('inside'), press: () => act(() => host.querySelector('button')!.click()), gone: () => act(() => root.unmount()) };
  };
  it('stays the way it was left when it is shown again', () => {
    let a = show('A', false);
    expect(a.open()).toBe(false);
    a.press();
    a.gone();
    a = show('A', false);
    expect(a.open()).toBe(true);
    a.press();
    a.gone();
    expect(show('A', true).open()).toBe(false);
  });
  it('follows its default until it is touched', () => {
    show('B', true).gone();
    expect(show('B', false).open()).toBe(false);
  });
});
