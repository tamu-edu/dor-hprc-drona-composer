/**
 * @name Hidden
 * @description Executes dynamic scripts without any visual output. Takes no space and displays nothing,
 * but can execute retriever scripts in the background for side effects.
 *
 * @example
 * // Execute a script when form values change
 * {
 *   "type": "hidden",
 *   "name": "backgroundProcess",
 *   "retriever": "retrievers/update_location.sh",
 *   "retrieverParams": { "jobName": "$name" },
 *   "refreshInterval": 5
 * }
 *
 * @example
 * // Static value execution (no dynamic script)
 * {
 *   "type": "hidden",
 *   "name": "staticAction",
 *   "value": "some_static_value"
 * }
 *
 * @example
 * // One request that fills several fields: the script prints {"job": "RUNNING", "workflow": "RUNNING"}.
 * // Every field needs an element of its own, e.g. { "type": "hidden", "name": "drona_workflow_status" }
 * {
 *   "type": "hidden",
 *   "name": "drona_status",
 *   "retriever": "retrievers/states.sh",
 *   "refreshInterval": 30,
 *   "outputs": { "drona_status": "job", "drona_workflow_status": "workflow" }
 * }
 *
 * @property {string} name - Component name (required but not visible)
 * @property {string} [value] - Static value (used when no retriever is specified)
 * @property {string} [retriever] - Path to the script file to execute (for dynamic execution). Its output
 * is the field value, without trailing whitespace (so `echo h100` gives "h100").
 * @property {Object} [outputs] - The retriever prints a JSON object; each entry is a form field and the key of its
 * value (text or number). Fields the form does not have are skipped. A failure leaves all of them as they are.
 * @property {Object} [retrieverParams] - Parameters passed to the script as environment variables
 * @property {number} [refreshInterval] - Auto-execution interval in seconds. Paused while the
 * browser tab is hidden; a poll is skipped if the previous one is still running.
 * @property {string} [refreshWhile] - Condition (same syntax as `condition`); periodic refresh only
 * runs while it is true, with one final refresh when it turns false, e.g. "!drona_status.DONE"
 * @property {string} [failureNotice] - Text of a small inline warning shown while the retriever is
 * failing (e.g. "Job status cannot be updated right now"), with the age of the last good value when
 * there is one. Setting it replaces the entry in the bar above the form for this element: failures are only
 * logged, the last good value is kept, and the next poll clears the warning.
 * @property {function} [setError] - Function to handle errors during script execution
 */

import React, { useEffect, useRef, useContext, useMemo } from "react";
import { FormValuesContext } from "../FormValuesContext";
import { useRetriever, usePolling } from "../hooks";
import { getFieldValue } from "../utils/fieldUtils";
import { formatAge } from "../utils/retrieverFailures";

const isObject = (data) => data !== null && typeof data === "object" && !Array.isArray(data);

// Text of one key of the retriever's JSON object; before the first answer the current value
const outputText = (data, key, current = "") => {
  if (!isObject(data)) return current || "";
  const value = data[key];
  return value === null || value === undefined || typeof value === "object" ? "" : String(value);
};

function Hidden(props) {
  const { values: formValues, updateValue } = useContext(FormValuesContext);

  // Get retriever config from props
  const retrieverPath = props.retrieverPath || props.retriever;

  // Memoize retrieverParams to avoid creating new object on every render
  const retrieverParams = useMemo(() => {
    return props.retrieverParams || null;
  }, [props.retrieverParams]);

  // Use retriever hook for dynamic data fetching
  const {
    data: dynamicData,
    isEvaluated,
    error,
    refreshError,
    lastSuccessAt,
    refetch,
  } = useRetriever({
    retrieverPath,
    retrieverParams,
    initialData: null,
    parseJSON: false, // Hidden typically returns raw text
    isShown: true, // Always shown (it's hidden but active)
    fetchOnMount: !!retrieverPath,
    failureLabel: props.failureNotice ? undefined : props.name,
  });

  const { outputs } = props;

  // Determine the current value
  const value = useMemo(() => {
    if (outputs) return outputText(dynamicData, outputs[props.name], props.value);
    if (!retrieverPath) {
      // No retriever - use static value
      return props.value || "";
    }
    // Use dynamic data if available, otherwise fall back to static value.
    // Retriever output is raw stdout: drop the trailing newline/whitespace so
    // map.json and env functions get "h100", not "h100\n" (inner newlines stay).
    if (dynamicData === null) return props.value || "";
    return typeof dynamicData === "string" ? dynamicData.replace(/\s+$/, "") : dynamicData;
  }, [retrieverPath, dynamicData, props.value, outputs, props.name]);

  // Refs for stable callbacks
  const updateValueRef = useRef(updateValue);
  const prevValueRef = useRef(null);

  useEffect(() => {
    updateValueRef.current = updateValue;
  }, [updateValue]);

  // Update form context whenever value changes (for conditional logic)
  useEffect(() => {
    // Only update if value actually changed to prevent infinite loops
    if (updateValueRef.current && props.name && prevValueRef.current !== value) {
      prevValueRef.current = value;
      updateValueRef.current(props.name, value);
    }
  }, [value, props.name]);

  // The other fields of `outputs`, after every answer. Compared with the form, not with the previous answer:
  // another element can have changed the field since.
  const formValuesRef = useRef(formValues);
  formValuesRef.current = formValues;
  useEffect(() => {
    if (!outputs || !isObject(dynamicData)) return;
    Object.entries(outputs).forEach(([field, key]) => {
      const text = outputText(dynamicData, key);
      const current = getFieldValue(formValuesRef.current || [], field);
      if (current !== undefined && current !== text) updateValueRef.current?.(field, text);
    });
  }, [dynamicData, outputs]);

  // Periodic re-fetching. A failed poll keeps the previous value, so conditions
  // based on it don't flip because of a transient error.
  usePolling(() => refetch({ background: true }), props.refreshInterval, {
    enabled: !!retrieverPath,
    refreshWhile: props.refreshWhile,
  });

  const failure = props.failureNotice ? refreshError || error : null;

  // The input of type hidden is what gets parsed and mapped in map.json. Its value is the form's: the
  // `outputs` of another element may have set it.
  return (
    <>
      <input type="hidden" name={props.name} value={(retrieverPath && props.value) || value} />
      {failure && (
        <div
          className="text-warning mt-1"
          style={{ fontSize: "var(--drona-text-caption)" }}
          title={failure.message}
          role="status"
        >
          ⚠ {props.failureNotice}
          {lastSuccessAt ? `, showing status from ${formatAge(lastSuccessAt)}` : ""}
        </div>
      )}
    </>
  ); 
}

export default Hidden;
