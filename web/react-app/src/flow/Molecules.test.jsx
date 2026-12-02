// jsdom draws no WebGL: this is the page in a browser without it, such as
// the Tor Browser at its safest level. The drawing itself is tested end to
// end, in Chrome (e2e/motion.spec.js).
import { render } from '@testing-library/react';
import Molecules from './Molecules';
import { FRAGMENT, webglAvailable } from './molecules/shader';

test('jsdom has no WebGL, like a browser that refuses it', () => {
  expect(webglAvailable()).toBe(false);
});

test('without WebGL the page is told so, and nothing asks for a context', () => {
  const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext');
  const onDrawing = vi.fn();
  const { container } = render(<Molecules stage={{ current: null }} progress={0} forming={false} onFormed={() => {}} onDrawing={onDrawing} />);
  expect(onDrawing).toHaveBeenLastCalledWith(false);
  expect(getContext).not.toHaveBeenCalled();
  // A backdrop, hidden from readers and from the pointer.
  expect(container.firstChild).toHaveClass('molecules');
  expect(container.firstChild).toHaveAttribute('aria-hidden', 'true');
  // A canvas that draws nothing is taken off the page.
  expect(container.querySelector('canvas')).toHaveClass('is-off');
  getContext.mockRestore();
});

test('without WebGL a shield asked for is made at once', () => {
  const onFormed = vi.fn();
  const props = { stage: { current: null }, progress: 1, onFormed, onDrawing: () => {} };
  const { rerender } = render(<Molecules {...props} forming={false} />);
  expect(onFormed).not.toHaveBeenCalled();
  rerender(<Molecules {...props} forming />);
  expect(onFormed).toHaveBeenCalledTimes(1);
});

// A texture read inside the marching loop makes Direct3D's compiler, used by
// Chrome and Brave on Windows, unroll the loop until Windows resets the
// graphics card. The mark is drawn as a distance field instead.
test('the shader reads no texture', () => {
  expect(FRAGMENT).not.toMatch(/texture|sampler/);
});