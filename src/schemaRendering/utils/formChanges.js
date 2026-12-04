// Helpers for "has this form been changed by the user?" and for keeping the values of hidden
// fields. Generic: no field names, modes or environments are special.
import { Containers } from "../schemaElements/index";

// Event types a person causes directly. A value change that happens while one of these is being
// handled comes from the user; one set by a retriever, an auto-select or a timer does not.
const USER_EVENT_TYPES = new Set([
  "input", "change", "click", "dblclick", "keydown", "keyup", "keypress", "mousedown", "mouseup",
  "pointerdown", "pointerup", "touchstart", "touchend", "drop", "paste", "cut", "blur", "focusout",
]);

// True while the browser is handling an event the user caused. Tests dispatch untrusted events,
// so isTrusted is only required outside tests.
export const isUserEvent = () => {
  const ev = typeof window !== "undefined" ? window.event : undefined;
  if (!ev || !USER_EVENT_TYPES.has(ev.type)) return false;
  return ev.isTrusted !== false || process.env.NODE_ENV === "test";
};

// Values as the form keeps them: strings, option objects ({value, label}), arrays
const normalizeValue = (v) => {
  if (v === undefined || v === null) return "";
  if (typeof v === "object" && !Array.isArray(v) && "value" in v) return String(v.value ?? "");
  if (Array.isArray(v)) return JSON.stringify(v.map(normalizeValue));
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
};
export const sameValue = (a, b) => normalizeValue(a) === normalizeValue(b);

// {name: field} for every field in a normalized field list, containers included
export const fieldsByName = (list, out = {}) => {
  (list || []).forEach((field) => {
    if (field.name) out[field.name] = field;
    if (Containers.includes(field.type) && field.elements) fieldsByName(field.elements, out);
  });
  return out;
};

export const isResetAfterSubmit = (field) => field && (field.resetAfterSubmit === true || field.resetAfterSubmit === "true");
