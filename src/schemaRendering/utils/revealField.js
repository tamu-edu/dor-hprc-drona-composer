import { useEffect, useRef } from "react";

// Showing a field that may sit inside folded cards (e.g. "jump to the first missing required
// field"). revealField() fires REVEAL_EVENT on the field's input; the event bubbles up the DOM, and
// every folded container it passes opens (useRevealOnEvent). Then the field is scrolled into view
// and focused. Any container that hides its content (cards, later tabs) can listen to the event.
export const REVEAL_EVENT = "drona:reveal";

// For a collapsible container: returns a ref for a wrapper element (display: contents, so the
// layout doesn't change) and calls onReveal when a field inside asks to be shown.
export function useRevealOnEvent(onReveal) {
  const ref = useRef(null);
  const callback = useRef(onReveal);
  callback.current = onReveal;
  useEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    const listener = () => callback.current();
    node.addEventListener(REVEAL_EVENT, listener);
    return () => node.removeEventListener(REVEAL_EVENT, listener);
  }, []);
  return ref;
}

const FOCUSABLE = 'input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), [contenteditable="true"], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

function cssEscape(value) {
  return window.CSS && window.CSS.escape ? window.CSS.escape(value) : String(value).replace(/["\\]/g, "\\$&");
}

// Open the folded containers around field `name` inside `root`, then scroll to it and focus it.
// Returns false when the form has no input with that name.
export function revealField(root, name) {
  if (!root || !name) return false;
  const input = root.querySelector(`[name="${cssEscape(name)}"]`);
  if (!input) return false;
  input.dispatchEvent(new CustomEvent(REVEAL_EVENT, { bubbles: true }));

  // After the containers re-render open: the field's own control, or the first control of its
  // form group (select-style fields keep their value in a hidden input)
  const focusLater = () => {
    const group = input.closest(".form-group") || input.parentElement;
    const target = input.matches(FOCUSABLE) ? input : (group && group.querySelector(FOCUSABLE)) || group || input;
    if (target.scrollIntoView) target.scrollIntoView({ block: "center", behavior: "smooth" });
    if (target.focus) target.focus({ preventScroll: true });
  };
  if (window.requestAnimationFrame) window.requestAnimationFrame(() => setTimeout(focusLater, 0));
  else setTimeout(focusLater, 0);
  return true;
}
