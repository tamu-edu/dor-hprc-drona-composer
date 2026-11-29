/**
 * @name CollapsibleRowContainer
 * @description A collapsible container component that organizes form fields in a horizontal row.
 * Features a header with a toggle button to show/hide the content, making complex forms more
 * manageable. Each child element is rendered by the FieldRenderer component in a 100% width layout.
 *
 * While the container is collapsed, the retrievers of the elements inside it do not run: their
 * first fetch and any `refreshInterval` polling wait until the container is opened (one refresh
 * follows on opening). This applies to every dynamic element, including those in nested
 * containers. The fields themselves stay part of the form: their values are kept, validated and
 * submitted as usual. So an input that gets its value from its own retriever (for example a
 * `dynamicSelect` without a default `value`) is submitted empty if the container is never opened.
 *
 * @example
 * // Collapsible container with multiple form elements
 * {
 *   "type": "collapsibleRowContainer",
 *   "title": "Personal Information",
 *   "elements": {
 *     "firstName": {
 *       "type": "text",
 *       "name": "firstName",
 *       "label": "First Name",
 *       "placeholder": "Enter first name"
 *     },
 *     "lastName": {
 *       "type": "text",
 *       "name": "lastName",
 *       "label": "Last Name",
 *       "placeholder": "Enter last name"
 *     },
 *     "email": {
 *       "type": "text",
 *       "name": "email",
 *       "label": "Email Address",
 *       "placeholder": "Enter email address"
 *     }
 *   }
 * }
 *
 * @property {Object} elements - Object of field configuration objects to be rendered in the container
 * @property {string} [title="Collapsible Row Container"] - Title displayed in the container header
 * @property {('collapsed'|'expanded')} [default_state="expanded"] - Initial visibility state
 * @property {string|Object} [layout] - "card" (or { "preset": "card" }) draws a rounded card whose title pill is the toggle (chevron, no separate button). Unset keeps the default header and button.
 * @property {string} [layout.summary] - Card only: text shown in the folded strip instead of "Click to expand", with `$field` references replaced by the current values, e.g. "seed $seed · precision $precision". A part (separated by " · ") is left out when one of its fields is empty, so "$numgpu × $gpu" disappears without a GPU; if nothing is left the hint is shown.
 */

import React, { useState, useMemo } from "react";
import { CollapsedProvider } from "../CollapsedContext";
import FieldRenderer from "../FieldRenderer";
import LayoutFrame from "../utils/LayoutFrame";
import { resolveLayout } from "../utils/choiceStyles";
import { useRevealOnEvent } from "../utils/revealField";

// Wraps the content so a field inside can ask the container to open (revealField.js); no box of its own
const REVEAL_WRAPPER_STYLE = { display: "contents" };

const CARD_ONLY = ["card"];

function CollapsibleHeader({ title, isCollapsed, onToggle }) {
  return (
    <div style={{
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
      marginBottom: "1rem",
      paddingBottom: "0.75rem",
      borderBottom: "1px solid #dee2e6"
    }}>
      <span style={{ fontSize: "var(--drona-text-heading)", fontWeight: "var(--drona-weight-strong)" }}>{title}</span>
      <button
        onClick={onToggle}
        style={{
          padding: "0.5rem 1rem",
          backgroundColor: "#500000",
          color: "white",
          borderRadius: "0.25rem",
          border: "none",
          display: "flex",
          alignItems: "center",
          gap: "0.5rem",
          cursor: "pointer"
        }}
      >
        <span style={{ fontSize: "var(--drona-text-ui)" }}>
          {isCollapsed ? '▼' : '▲'}
        </span>
        <span>{isCollapsed ? 'Show' : 'Hide'} {title}</span>
      </button>
    </div>
  );
}

function CollapsibleRowContainer({
  elements,
  index,
  onChange,
  onFileChange,
  startingIndex,
  onSizeChange,
  currentValues,
  setError,
  title = "Collapsible Row Container",
  layout,
  default_state = "expanded",
  locationProps = {},
  ...props
}) {
  const [isCollapsed, setIsCollapsed] = useState(default_state === "collapsed");
  const revealRef = useRevealOnEvent(() => setIsCollapsed(false));
  
  function toggleCollapse(e) {
    e.preventDefault();
    e.stopPropagation();
    setIsCollapsed(prev => !prev);
  }
  
  const resolved = useMemo(() => resolveLayout(layout, { only: CARD_ONLY }), [layout]);

  if (resolved.frame) {
    return (
      <LayoutFrame resolved={resolved} title={title} collapse={{ isCollapsed, onToggle: toggleCollapse }}>
        <CollapsedProvider collapsed={isCollapsed}><div ref={revealRef} style={REVEAL_WRAPPER_STYLE}>
          <FieldRenderer
            fields={elements}
            handleValueChange={onChange}
            onFileChange={onFileChange}
            labelOnTop
            fieldStyles="width: 100%"
            startingIndex={startingIndex}
            currentValues={currentValues}
            setError={setError}
            locationProps={locationProps}
          />
        </div></CollapsedProvider>
      </LayoutFrame>
    );
  }

  return (
    <div style={{
      border: "1px solid #dee2e6",
      borderRadius: "0.25rem",
      padding: "1rem",
      marginBottom: "1rem"
    }}>
      <CollapsibleHeader
        title={title}
        isCollapsed={isCollapsed}
        onToggle={toggleCollapse}
      />
      
      <div style={{ display: isCollapsed ? 'none' : 'block' }}>
        <div style={{ marginTop: "1rem" }}>
          <CollapsedProvider collapsed={isCollapsed}><div ref={revealRef} style={REVEAL_WRAPPER_STYLE}>
            <FieldRenderer
              fields={elements}
              handleValueChange={onChange}
              onFileChange={onFileChange}
              labelOnTop
              fieldStyles="width: 100%"
              startingIndex={startingIndex}
              currentValues={currentValues}
              setError={setError}
              locationProps={locationProps}
            />
          </div></CollapsedProvider>
        </div>
      </div>
    </div>
  );
}

function CollapsibleColContainer({
  elements,
  index,
  onChange,
  onFileChange,
  startingIndex,
  onSizeChange,
  currentValues,
  setError,
  title = "Collapsible Column Container",
  layout,
  default_state = "expanded",
  locationProps = {},
}) {
  const [isCollapsed, setIsCollapsed] = useState(default_state === "collapsed");
  const revealRef = useRevealOnEvent(() => setIsCollapsed(false));
  
  function toggleCollapse(e) {
    e.preventDefault();
    e.stopPropagation();
    setIsCollapsed(prev => !prev);
  }
  
  const resolved = useMemo(() => resolveLayout(layout, { only: CARD_ONLY }), [layout]);

  if (resolved.frame) {
    return (
      <LayoutFrame resolved={resolved} title={title} collapse={{ isCollapsed, onToggle: toggleCollapse }}>
        <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
        <CollapsedProvider collapsed={isCollapsed}><div ref={revealRef} style={REVEAL_WRAPPER_STYLE}>
          <FieldRenderer
            fields={elements}
            handleValueChange={onChange}
            onFileChange={onFileChange}
            labelOnTop
            fieldStyles="width: 100%"
            startingIndex={startingIndex}
            currentValues={currentValues}
            setError={setError}
            locationProps={locationProps}
          />
        </div></CollapsedProvider>
        </div>
      </LayoutFrame>
    );
  }

  return (
    <div style={{
      border: "1px solid #dee2e6",
      borderRadius: "0.25rem",
      padding: "1rem",
      marginBottom: "1rem"
    }}>
      <CollapsibleHeader
        title={title}
        isCollapsed={isCollapsed}
        onToggle={toggleCollapse}
      />
      
      <div style={{ display: isCollapsed ? 'none' : 'block' }}>
        <div style={{ 
          display: "flex", 
          flexDirection: "column", 
          gap: "1rem",
          marginTop: "1rem"
        }}>
          <CollapsedProvider collapsed={isCollapsed}><div ref={revealRef} style={REVEAL_WRAPPER_STYLE}>
            <FieldRenderer
              fields={elements}
              handleValueChange={onChange}
              onFileChange={onFileChange}
              labelOnTop
              fieldStyles="width: 100%"
              startingIndex={startingIndex}
              currentValues={currentValues}
              setError={setError}
              locationProps={locationProps}
            />
          </div></CollapsedProvider>
        </div>
      </div>
    </div>
  );
}

export { CollapsibleRowContainer, CollapsibleColContainer };
