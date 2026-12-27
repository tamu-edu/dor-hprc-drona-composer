/**
 * @name StaticText
 * @description Displays static or dynamically fetched text content. Can show plain text or HTML content
 * with options for dynamic content retrieval using script files, auto-refreshing, and manual refresh controls.
 *
 * @example
 * // Basic static text
 * {
 *   "type": "staticText",
 *   "name": "infoText",
 *   "label": "Information",
 *   "value": "This is some static text",
 *   "help": "Simple static text display"
 * }
 *
 * @example
 * // Dynamic text that fetches from a script retriever
 * {
 *   "type": "staticText",
 *   "name": "dynamicContent",
 *   "label": "Script Output",
 *   "isDynamic": true,
 *   "retriever": "retrievers/text_retriever.sh",
 *   "retrieverParams": { "id": "$userId" },
 *   "showRefreshButton": true
 * }
 *
 * @example
 * // Dynamic HTML content with auto-refresh
 * {
 *   "type": "staticText",
 *   "name": "liveHtmlContent",
 *   "label": "Server Status",
 *   "isDynamic": true,
 *   "retriever": "retrievers/server_status.sh",
 *   "allowHtml": true,
 *   "refreshInterval": 30
 * }
 *
 *
 * @property {string} name - Input field name
 * @property {string} [label] - Display label for the field
 * @property {boolean} [labelOnTop=false] - Whether to display label above the content
 * @property {string} [help] - Help text displayed below the content
 * @property {string} [value] - Static text content (used when isDynamic is false)
 * @property {boolean} [isDynamic=false] - Whether content should be fetched from a script retriever
 * @property {string} [retriever] - Path to the script file that will generate dynamic content
 * @property {Object} [retrieverParams] - Parameters passed to the script as environment variables, values with $ prefix will be replaced with form values
 * @property {boolean} [allowHtml=false] - Whether to render content as HTML using dangerouslySetInnerHTML. A <details> the user opened or
 * closed keeps that state when a refresh replaces the HTML (matched by id, else by its <summary> text). The HTML is cleaned with
 * DOMPurify like the JSON path (no scripts, event handlers or iframes) unless the site sets sanitize_html: false
 * @property {boolean} [showRefreshButton=false] - Whether to show a manual refresh button for dynamic content
 * @property {number} [refreshInterval] - Auto-refresh interval in seconds. Paused while the browser
 * tab is hidden; a poll is skipped if the previous one is still running. A failed poll keeps the
 * previous content with an inline "Data from ... ago" note, and is listed in the bar above the form
 * after several failures in a row.
 * @property {string} [refreshWhile] - Condition (same syntax as `condition`); auto-refresh only runs
 * while it is true, with one final refresh when it turns false, e.g. "!drona_status.DONE"
 * @property {string} [format] - "json": the retriever prints JSON and `template` turns it into HTML
 * (opt-in; without it the retriever's text or HTML is shown as before). Values are HTML-escaped, the
 * result is cleaned with DOMPurify (no scripts, event handlers or iframes), and when the JSON is the
 * same as the last poll nothing is redrawn. A static `value` may also be a JSON object or JSON text.
 * @property {string} [template] - With format "json": the Mustache template, either inline
 * (e.g. "<b>{{state}}</b> {{elapsed}}") or a file name looked up in the environment directory, then in
 * runtime_support templates (e.g. "slurm-jobs-json-template.html"), or "builtin:<name>". {{{x}}}, {{&x}},
 * partials and delimiter changes are refused. Built-in templates (runtime_support/templates/builtin/):
 * "builtin:downloads" - the retriever prints {"files":[{"path","label","note","ready"}], "folder":{"path",
 * "label","note"}, "empty", "footnote"} with paths in the workflow's directory; the server adds size, date
 * and download links (files not there yet are greyed "not yet"). Needs
 * "DRONA_WORKFLOW_ID": "$drona_create_manage_allworkflows" in retrieverParams.
 * "builtin:service-frame" - a web server running in the job (TensorBoard, Jupyter, ...): the retriever
 * prints {"state","title","job_id","node","port","height","note"}; the server checks that the job belongs to
 * the workflow and runs on that node and builds the URL (config service_url). The only template whose
 * output may contain an iframe. Also needs DRONA_WORKFLOW_ID.
 * Buttons in retrieved HTML (any format): data-drona-set="field" [data-drona-value] [data-drona-confirm]
 * set a form value when clicked.
 * @property {boolean} [isHeading=false] - Whether to style the text as a heading with larger, bold font
 * @property {string|Object|Array} [layout] - Optional frame: "card" (rounded card with a title pill and green dot) or "boxed", e.g. { "preset": "card", "title": "Job Efficiency" }; a CSS object applies to the content area. The title may reference form fields as `$fieldName`, e.g. "Resource Usage · Job $jobs". Unset renders no frame.
 * @property {boolean} [layout.collapsible] - Card layouts only: the title pill toggles the content (chevron before the title)
 * @property {boolean} [layout.collapsed] - Card layouts only: initial state folded (implies collapsible); the retriever and
 * polling are held back while folded, e.g. { "preset": "card", "title": "Job Logs", "collapsible": true, "collapsed": true }
 * @property {function} [setError] - Function to handle errors during content fetching
 */

import React, { useState, useEffect, useLayoutEffect, useContext, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { CollapsedProvider, CollapsedContext } from "../CollapsedContext";
import FormElementWrapper from "../utils/FormElementWrapper";
import LayoutFrame from "../utils/LayoutFrame";
import { resolveLayout } from "../utils/choiceStyles";
import { FormValuesContext } from "../FormValuesContext";
import { getFieldValue } from "../utils/fieldUtils";
import { useRetriever, usePolling } from "../hooks";
import { RefreshFailedNotice } from "../utils/retrieverFailures";
import { loadTemplate, renderJsonTemplate, IFRAME_TEMPLATES, cleanEnvHtml } from "../utils/jsonTemplate";

const FRAME_PRESETS = ["boxed", "card"];

// Key of a <details> in retrieved HTML: its id, else its summary text plus which one with that text it is
function detailsKeys(root) {
  const seen = {};
  return Array.from(root.querySelectorAll("details")).map((el) => {
    if (el.id) return [el, `#${el.id}`];
    const summary = el.querySelector("summary");
    const text = (summary ? summary.textContent : "").trim();
    seen[text] = (seen[text] || 0) + 1;
    return [el, `${text}\u0000${seen[text]}`];
  });
}

// A refresh replaces the HTML, which would close every <details> the user opened (and reopen the ones
// they closed). Remember what the user toggled and apply it again after each update.
function useKeepDetailsState(ref, content, enabled) {
  const userState = useRef(new Map());

  useEffect(() => {
    const root = ref.current;
    if (!enabled || !root) return undefined;
    const onToggle = (e) => {
      if (e.target.tagName !== "DETAILS") return;
      const entry = detailsKeys(root).find(([el]) => el === e.target);
      if (entry) userState.current.set(entry[1], e.target.open);
    };
    // toggle does not bubble: listen in the capture phase
    root.addEventListener("toggle", onToggle, true);
    return () => root.removeEventListener("toggle", onToggle, true);
  }, [ref, enabled]);

  useLayoutEffect(() => {
    const root = ref.current;
    if (!enabled || !root || userState.current.size === 0) return;
    // Setting .open fires toggle later; the handler then records the same state again
    detailsKeys(root).forEach(([el, key]) => {
      if (userState.current.has(key)) el.open = userState.current.get(key);
    });
  }, [ref, content, enabled]);
}

// <button data-drona-set="field" data-drona-value="v" data-drona-confirm="Stop it?"> in retrieved HTML sets
// a form value when clicked (no inline onclick needed). Without data-drona-value the value is the current
// time, so every click is a change. It can only set a value; what that triggers is up to the form.
const FIELD_NAME = /^[\w.-]+$/;
function useDronaSetButtons(ref, updateValue, enabled) {
  const updateRef = useRef(updateValue);
  updateRef.current = updateValue;
  useEffect(() => {
    const root = ref.current;
    if (!enabled || !root) return undefined;
    const onClick = (e) => {
      const el = e.target.closest ? e.target.closest("[data-drona-set]") : null;
      if (!el || !root.contains(el)) return;
      e.preventDefault();
      const name = el.getAttribute("data-drona-set");
      if (!FIELD_NAME.test(name || "") || !updateRef.current) return;
      const question = el.getAttribute("data-drona-confirm");
      if (question && !window.confirm(question)) return;
      const value = el.hasAttribute("data-drona-value") ? el.getAttribute("data-drona-value") : String(Date.now());
      updateRef.current(name, value);
    };
    root.addEventListener("click", onClick);
    return () => root.removeEventListener("click", onClick);
  }, [ref, enabled]);
}

// Outer shell: label wrapper and frame. With a collapsible card the title pill toggles the content, and
// CollapsedProvider holds back the retriever and polling (StaticTextContent) while it is collapsed.
function StaticText(props) {
  const resolved = useMemo(() => resolveLayout(props.layout, { only: FRAME_PRESETS }), [props.layout]);
  const [isCollapsed, setIsCollapsed] = useState(resolved.collapsed);
  // Card frames get a slot on the top border for the refresh button; other frames keep it in the content
  const [actionTarget, setActionTarget] = useState(null);
  const collapse = resolved.collapsible && resolved.frame
    ? {
        isCollapsed,
        onToggle: (e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsCollapsed((prev) => !prev);
        },
      }
    : undefined;

  return (
    <FormElementWrapper
      labelOnTop={props.labelOnTop}
      name={props.name}
      label={props.label}
      help={props.help}
      useLabel={props.useLabel}
    >
      <LayoutFrame resolved={resolved} collapse={collapse} actionRef={resolved.frame ? setActionTarget : undefined}>
        <CollapsedProvider collapsed={!!collapse && isCollapsed}>
          <StaticTextContent {...props} actionTarget={resolved.frame ? actionTarget : null} />
        </CollapsedProvider>
      </LayoutFrame>
    </FormElementWrapper>
  );
}

function StaticTextContent(props) {
  const [staticContent, setStaticContent] = useState(props.value || "");

  const { values: formValues, updateValue, environment } = useContext(FormValuesContext);
  const isCollapsed = useContext(CollapsedContext);

  const retrieverPath = props.isDynamic ? props.retrieverPath : undefined;

  // A built-in template is sent along as DRONA_TEMPLATE: some (builtin:downloads) need the server to
  // check files and add URLs before the JSON reaches the browser
  const builtinTemplate = props.format === "json" && typeof props.template === "string"
    && props.template.startsWith("builtin:") ? props.template : null;
  const retrieverParams = useMemo(
    () => (builtinTemplate ? { ...(props.retrieverParams || {}), DRONA_TEMPLATE: builtinTemplate } : props.retrieverParams),
    [props.retrieverParams, builtinTemplate]
  );

  const { data, isLoading, isRefreshing, error, refreshError, lastSuccessAt, refetch } = useRetriever({
    retrieverPath,
    retrieverParams,
    initialData: props.value || "",
    parseJSON: false,
    failureLabel: props.label || props.name,
  });

  const content = props.isDynamic ? data : staticContent;
  const isJson = props.format === "json";

  // format "json": load the template once (cached per environment + name)
  const [template, setTemplate] = useState(null);
  const [templateError, setTemplateError] = useState(null);
  const envKey = environment ? `${environment.src}/${environment.env}` : "";
  useEffect(() => {
    if (!isJson) return undefined;
    let cancelled = false;
    setTemplateError(null);
    loadTemplate(props.template, environment)
      .then((t) => { if (!cancelled) setTemplate(t); })
      .catch((e) => { if (!cancelled) { setTemplate(null); setTemplateError(e.message || String(e)); } });
    return () => { cancelled = true; };
    // environment is compared by its path
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isJson, props.template, envKey]);

  // Rendered only when the template or the retriever text changes: the same JSON as the last poll
  // gives the same string, so React leaves the DOM alone (no flicker, open <details> stay open)
  const jsonView = useMemo(() => {
    if (!isJson || template === null) return { html: "", error: null };
    const empty = content === undefined || content === null || (typeof content === "string" && content.trim() === "");
    if (empty) return { html: "", error: null };
    try {
      return {
        html: renderJsonTemplate(template, content, { allowIframe: IFRAME_TEMPLATES.includes(props.template) }),
        error: null,
      };
    } catch (e) {
      return { html: "", error: e.message || String(e) };
    }
  }, [isJson, template, content, props.template]);
  const jsonError = isJson ? templateError || jsonView.error : null;

  // allowHtml content is cleaned too (site setting sanitize_html, default on); memoized so an unchanged
  // poll gives the same string and React leaves the DOM alone
  const cleanHtml = useMemo(() => (props.allowHtml && !isJson ? cleanEnvHtml(content) : ""),
    [props.allowHtml, isJson, content]);

  const htmlRef = useRef(null);
  useKeepDetailsState(htmlRef, isJson ? jsonView.html : content, !!props.allowHtml || isJson);
  useDronaSetButtons(htmlRef, updateValue, !!props.allowHtml || isJson);

  // Background polls update the content quietly; only other fetches show the spinner
  const showLoading = isLoading && !isRefreshing;

  // Update form context whenever content changes (for conditional logic)
  useEffect(() => {
    const currentContextValue = getFieldValue(formValues, props.name);

    if (updateValue && props.name && currentContextValue != content) {
      updateValue(props.name, content);
    }
  }, [content, updateValue, props.name, formValues]);

  const createMarkup = (html) => {
    return { __html: html };
  };

  // Handle static content value changes
  useEffect(() => {
    if (!props.isDynamic) {
      setStaticContent(props.value || "");
    }
  }, [props.isDynamic, props.value]);

  usePolling(() => refetch({ background: true }), props.refreshInterval, {
    enabled: !!retrieverPath,
    refreshWhile: props.refreshWhile,
  });

  const handleRefresh = (e) => {
    e.preventDefault();
    refetch();
  };

  // In the content (top-right, over the text) or, with a card frame, on the top border at the right corner
  const refreshButton = (onBorder) => (
    <button
      onClick={handleRefresh}
      className={`btn btn-primary maroon-button btn-sm${onBorder ? "" : " position-absolute"}`}
      style={
        onBorder
          ? { padding: "2px 12px", lineHeight: 1.2, borderRadius: "999px" }
          : {
              right: showLoading ? '30px' : '0',
              // Retrieved HTML (rendered below via dangerouslySetInnerHTML)
              // often uses position:relative internally (e.g. for a
              // floating title badge), which puts it in this same
              // stacking layer and, being later in the DOM, would
              // otherwise paint its background over this button.
              zIndex: 10,
            }
      }
      aria-label="Refresh content"
    >
      <svg
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <polyline points="23 4 23 10 17 10" />
        <polyline points="1 20 1 14 7 14" />
        <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
      </svg>
    </button>
  );

  return (
      <div className="py-2 position-relative">
        {props.isDynamic && props.showRefreshButton && props.actionTarget && !isCollapsed &&
          createPortal(refreshButton(true), props.actionTarget)}
        {showLoading && (
          <div className="position-absolute" style={{ top: '0', right: '0', zIndex: 10 }}>
            <div className="spinner-border spinner-border-sm text-primary" role="status">
              <span className="sr-only">Loading...</span>
            </div>
          </div>
        )}

        {props.isDynamic && props.showRefreshButton && !props.actionTarget && refreshButton(false)}

        {isJson ? (
          <div
            ref={htmlRef}
            className={`${props.isHeading ? 'text-xl font-bold' : ''}`}
            dangerouslySetInnerHTML={createMarkup(jsonView.html)}
          />
        ) : props.allowHtml ? (
          <div
            ref={htmlRef}
            className={`${props.isHeading ? 'text-xl font-bold' : ''}`}
            dangerouslySetInnerHTML={createMarkup(cleanHtml)}
          />
        ) : (
          <span className={`${props.isHeading ? 'text-xl font-bold' : ''}`} style={{ whiteSpace: 'pre-line' }}>
            {content}
          </span>
        )}

        {error && (
          <div
            className="text-muted mt-2"
            style={{ fontSize: "var(--drona-text-ui)" }}
            title={[error.status_code ? `HTTP ${error.status_code}` : null, error.message].filter(Boolean).join(': ')}
            role="status"
          >
            {error.status_code === 504 ? "Timed out loading this content" : "Unable to load this content"}
          </div>
        )}

        {jsonError && !error && (
          <div className="text-muted mt-2" style={{ fontSize: "var(--drona-text-ui)" }} title={jsonError} role="status">
            Unable to show this content
          </div>
        )}

        <RefreshFailedNotice error={refreshError} lastSuccessAt={lastSuccessAt} />
      </div>
  );
}

export default StaticText;
