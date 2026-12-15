/**
 * JSON staticText ("format": "json"): the retriever prints data, a Mustache template turns it into HTML,
 * and DOMPurify cleans the result before it is shown.
 *
 * - template: inline text (contains "<" or "{{"), a file name looked up by the server (environment
 *   directory, then runtime_support templates), or "builtin:<name>". Files are fetched once and cached.
 * - Values are HTML-escaped by Mustache ({{name}}). {{{name}}}, {{&name}}, partials ({{>name}}) and
 *   delimiter changes ({{=...=}}) are refused, so data can never be inserted as HTML.
 * - DOMPurify removes scripts, event handlers (on*=), iframes and javascript: URLs; links keep target,
 *   and a link with target gets rel="noopener noreferrer".
 */
import Mustache from "mustache";
import DOMPurify from "dompurify";

const cache = new Map();

const UNSAFE_TAGS = [
  [/\{\{\{/, "{{{...}}} (unescaped value)"],
  [/\{\{\s*&/, "{{&...}} (unescaped value)"],
  [/\{\{\s*>/, "{{>...}} (partial)"],
  [/\{\{\s*=/, "{{=...=}} (delimiter change)"],
];

let hookAdded = false;
function addLinkHook() {
  if (hookAdded) return;
  hookAdded = true;
  DOMPurify.addHook("afterSanitizeAttributes", (node) => {
    if (node.hasAttribute && node.hasAttribute("target")) {
      node.setAttribute("rel", "noopener noreferrer");
    }
  });
}

export function isInlineTemplate(template) {
  return typeof template === "string" && (template.includes("<") || template.includes("{{"));
}

/** Throws if the template uses a tag that would insert data unescaped or pull in other files. */
export function checkTemplate(template) {
  for (const [re, what] of UNSAFE_TAGS) {
    if (re.test(template)) throw new Error(`Template uses ${what}, which is not allowed`);
  }
  return template;
}

/** Template text: inline as is, otherwise fetched from the server once per environment + name. */
export async function loadTemplate(template, environment) {
  if (!template || typeof template !== "string") throw new Error("No template given");
  if (isInlineTemplate(template)) return checkTemplate(template);

  const envDir = environment && environment.env && environment.src ? `${environment.src}/${environment.env}` : "";
  const key = `${envDir}\u0000${template}`;
  if (!cache.has(key)) {
    const params = new URLSearchParams({ template });
    if (envDir) params.append("DRONA_ENV_DIR", envDir);
    const curUrl = document.dashboard_url || window.APP_ROOT || "";
    const promise = fetch(`${curUrl}/jobs/composer/read_template?${params.toString()}`).then(async (response) => {
      if (!response.ok) {
        let errorData = {};
        try { errorData = await response.json(); } catch { /* not JSON */ }
        throw new Error(errorData.message || `Template not found: ${template}`);
      }
      return checkTemplate(await response.text());
    });
    // A failed fetch is not cached, so a refresh can try again
    promise.catch(() => cache.delete(key));
    cache.set(key, promise);
  }
  return cache.get(key);
}

/** Clean HTML: no scripts, event handlers, iframes or javascript: URLs. */
export function sanitizeHtml(html) {
  addLinkHook();
  return DOMPurify.sanitize(html, { ADD_ATTR: ["target"], FORCE_BODY: true });
}

/** data (object or JSON text) + template text -> clean HTML. Throws on invalid JSON. */
export function renderJsonTemplate(template, data) {
  const view = typeof data === "string" ? JSON.parse(data) : data;
  if (view === null || typeof view !== "object") throw new Error("Retriever output is not a JSON object or array");
  return sanitizeHtml(Mustache.render(checkTemplate(template), view));
}

// For tests
export function _clearTemplateCache() {
  cache.clear();
}
