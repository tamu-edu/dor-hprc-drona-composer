/**
 * @name DynamicRadioGroup
 * @description A radio button group that dynamically loads its options from a retriever script.
 * Allows single selection and automatically refreshes options when dependent form values change.
 * Warns when the previously selected option becomes unavailable (only while there are other
 * options to choose from).
 *
 * @example
 * // Basic dynamic radio group
 * {
 *   "type": "dynamicRadioGroup",
 *   "name": "selectedOption",
 *   "label": "Choose One",
 *   "retriever": "retrievers/options_list.sh",
 *   "value": "option1",
 *   "help": "Select one option (options loaded dynamically)"
 * }
 *
 * @example
 * // Dynamic radio group with parameters from form values
 * {
 *   "type": "dynamicRadioGroup",
 *   "name": "deployment",
 *   "label": "Deployment Target",
 *   "retriever": "retrievers/deployments_by_env.sh",
 *   "retrieverParams": { "environment": "$selectedEnv" },
 *   "help": "Deployment targets update based on selected environment"
 * }
 *
 * @property {string} name - Input field name, used for form submission
 * @property {string} [label] - Display label for the field
 * @property {string} retriever - Path to the script that retrieves radio options
 * @property {Object} [retrieverParams] - Parameters passed to the retriever script, values with $ prefix are replaced with form values
 * @property {string} [value] - Default/initial selected value
 * @property {Array} [options] - Initial options array, overridden by retriever results
 * @property {string} [style] - Option appearance: "default" or "button"
 * @property {string|Object|Array} [layout] - Group layout: "inline" | "list" | "grid" | "boxed", a preset with params, a CSS object, or an array of these
 * @property {number} [refreshInterval] - Re-fetch the options every this many seconds. Omit/0 to
 * fetch only when shown and when a `$field` in `retrieverParams` changes. Paused while the browser
 * tab is hidden; a poll is skipped if the previous one is still running, and a failed poll keeps
 * the current options.
 * @property {string} [refreshWhile] - Condition (same syntax as `condition`); polling only runs while
 * it is true, with one final fetch when it turns false, e.g. "!drona_status.DONE"
 * @property {boolean|"single"|"first"|"active"} [autoSelect] - When the current value is empty or no longer
 * available once the options load: true/"single" selects the only option, "first" selects the first one,
 * "active" the first running option (option `state`), else the first pending one, else the last one
 * @property {boolean|"hide"} [hideWhenSingle] - When the retriever returns exactly one option, show its label
 * as plain text instead of the radio group (the value is still set and submitted). Implies autoSelect.
 * "hide": show nothing at all (label and layout frame included), e.g. a job picker for a workflow with one job;
 * the value is still set and submitted.
 * @property {boolean} [hideWhenEmpty] - When the retriever returns no options, render nothing (no
 * "No options available" text) and clear the current value, so elements that depend on it hide too.
 * E.g. the node picker while the selected job is still pending.
 * @property {string} [help] - Help text displayed below the radio buttons
 */

import React, { useState, useEffect, useMemo } from "react";
import FormElementWrapper from "../utils/FormElementWrapper";
import ChoiceOptions from "../utils/ChoiceOptions";
import SingleOptionValue from "../utils/SingleOptionValue";
import { useRetriever, usePolling, useAutoSelect } from "../hooks";

function DynamicRadioGroup(props) {
    const [value, setValue] = useState(props.value || "");
    const [isValueInvalid, setIsValueInvalid] = useState(false); // current value no longer present

    const isShown = props.isShown ?? true;
    const retrieverPath = props.retrieverPath || props.retriever;

    const { data, isLoading, isRefreshing, isEvaluated, refetch } = useRetriever({
        retrieverPath,
        retrieverParams: props.retrieverParams,
        initialData: props.options || [],
        parseJSON: true,
        isShown,
        failureLabel: props.label || props.name,
    });

    // Background polls update the options quietly; only other fetches show the busy state
    const showLoading = isLoading && !isRefreshing;

    const options = useMemo(() => (Array.isArray(data) ? data : []), [data]);

    useEffect(() => {
        setValue(props.value || "");
    }, [props.value]);

    useEffect(() => {
        if (isShown && retrieverPath == null) {
            props.setError?.({
                message: "Retriever path is not set",
                status_code: 400,
                details: ""
            });
        }
    }, [isShown, retrieverPath]); // eslint-disable-line react-hooks/exhaustive-deps

    // Periodic refresh. A failed poll keeps the previous options.
    usePolling(() => refetch({ background: true }), props.refreshInterval, {
        enabled: !!retrieverPath,
        refreshWhile: props.refreshWhile,
    });

    // After options change, mark prior selection as invalid if missing (do NOT append it).
    // With no options at all there is nothing to switch to, so no warning.
    useEffect(() => {
        if (!isEvaluated) return;
        const optionValues = new Set(options.map((o) => o.value));
        setIsValueInvalid(!!value && options.length > 0 && !optionValues.has(value));
    }, [options, value, isEvaluated]);

    const selectValue = (newValue) => {
        setValue(newValue);
        setIsValueInvalid(false);
        props.onChange?.(props.index, newValue);
    };

    const hideEmpty = !!props.hideWhenEmpty && isEvaluated && options.length === 0;

    // hideWhenEmpty: a hidden, empty picker must not keep a value from an earlier option list
    useEffect(() => {
        if (hideEmpty && value) selectValue("");
    }, [hideEmpty, value]); // eslint-disable-line react-hooks/exhaustive-deps

    // User selects a new option -> clear invalid flag, emit value
    const handleValueChange = (event) => selectValue(event.target.value);

    useAutoSelect({
        options,
        isEvaluated,
        mode: props.autoSelect || (props.hideWhenSingle ? "single" : false),
        current: value,
        select: (option) => selectValue(option.value),
    });

    const showSingle = props.hideWhenSingle && isEvaluated && options.length === 1;

    if (hideEmpty) return null;
    // One option and hideWhenSingle "hide": nothing to choose or show; keep the value in the form
    if (showSingle && props.hideWhenSingle === "hide") {
        return <input type="hidden" name={props.name} value={options[0].value} />;
    }

    return (
        <FormElementWrapper
            labelOnTop={props.labelOnTop}
            useLabel={props.useLabel}
            name={props.name}
            label={props.label}
            help={props.help}
        >
            {showLoading && !isEvaluated ? (
                <div>Loading options...</div>
            ) : options.length === 0 && isEvaluated ? (
                <div>No options available</div>
            ) : showSingle ? (
                <SingleOptionValue name={props.name} option={options[0]} />
            ) : (
                <>
                    <span className="sr-only" role="status">
                        {showLoading ? "Updating options..." : ""}
                    </span>
                    <div
                        aria-busy={showLoading}
                        inert={showLoading ? "" : undefined}
                        style={showLoading ? { opacity: 0.5 } : undefined}
                    >
                        <ChoiceOptions
                            type="radio"
                            name={props.name}
                            options={options}
                            selected={value}
                            onChange={handleValueChange}
                            style={props.style}
                            layout={props.layout}
                        />
                    </div>
                </>
            )}
            {isValueInvalid && (
                <div className="text-danger" style={{ fontSize: "var(--drona-text-ui)", marginTop: "0.25rem" }}>
                    The previously selected option is no longer available
                </div>
            )}
        </FormElementWrapper>
    );
}

export default DynamicRadioGroup;
