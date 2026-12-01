/**
 * Ref-counted `#root` inert manager for custom React portal overlays
 * (Modal, RoomChatPanel) so background content cannot be focused or interacted
 * with by keyboard/assistive tech while an overlay is open, without breaking
 * stacked overlays.
 */
let activeOverlayCount = 0;

export function acquireOverlayInert(): () => void {
  if (typeof document === 'undefined') return () => {};

  const root = document.getElementById('root') as (HTMLElement & { inert?: boolean }) | null;
  activeOverlayCount += 1;
  if (root && activeOverlayCount === 1) {
    root.inert = true;
    root.setAttribute('aria-hidden', 'true');
  }

  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeOverlayCount = Math.max(0, activeOverlayCount - 1);
    if (root && activeOverlayCount === 0) {
      root.inert = false;
      root.removeAttribute('aria-hidden');
    }
  };
}
