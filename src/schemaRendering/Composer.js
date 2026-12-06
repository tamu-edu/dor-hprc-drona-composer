import React, { useState, useEffect, forwardRef, useImperativeHandle, useRef, useMemo } from "react";
import FieldRenderer from './FieldRenderer';
import { normalizeFields, updateFieldVisibility, updateFieldValue, getFieldValue, validateRequiredFields } from './utils/fieldUtils';
import { FormValuesContext } from './FormValuesContext';
import { evaluateCondition } from './utils/conditionEvaluator';

import { Containers } from "./schemaElements/index"
import { resolveButtonLabels } from './utils/buttonLabels';
import { fieldsByName, isResetAfterSubmit, isUserEvent, sameValue } from './utils/formChanges';

const Composer = forwardRef((props, ref) => {
  const [fields, setFields] = useState([]);
  const dictionaryRef = useRef(null);
  const isMounted = useRef(true);

  // Values of fields that were hidden (hidden fields are cleared, so they aren't submitted).
  // When a field shows again with no value, its kept value comes back: Create -> Manage -> Create
  // shows the Create form as it was. Set inside the visibility pass below.
  const keptRef = useRef({});
  // Fields the user changed since the last successful run (for "has changes": the confirm before
  // switching environment and the browser's leave prompt)
  const changedSinceRunRef = useRef(new Set());
  // The schema defaults, to tell a real change from a value put back to its default
  const defaults = useMemo(() => (props.fields ? fieldsByName(normalizeFields(props.fields)) : {}), [props.fields]);

  // Cleanup
  useEffect(() => {
    return () => {
      isMounted.current = false;
    };
  }, []);

  // Initial setup and field updates
  useEffect(() => {
    if (!props.fields) return;

    // console.log("FIELDS: ");
    // console.log(props.fields);

    //Initial setup of the environment so user did not choose any location, reset the flag
    props.setLocationPickedByUser?.(false);
    // console.log("INITIAL STATE: " + props.locationPickedByUser)

    const normalizedFields = normalizeFields(props.fields);

    // If we have a pending dictionary update
    if (dictionaryRef.current) {
      const dictionary = { ...dictionaryRef.current };
      dictionaryRef.current = null;

      try {
        // First update all fields with dictionary values
        const updateFieldsRecursively = (field) => {
          const updatedField = { ...field };

          if (dictionary[field.name] !== undefined) {
            updatedField.value = dictionary[field.name];
            if (field.type === "dynamicSelect" || field.type === "dynamicTable") {
              updatedField.isEvaluated = true;
              updatedField.isShown = true;
            }
          }

          // Recursively handle rowContainer elements
          if (Containers.includes(field.type) && field.elements) {
            updatedField.elements = field.elements.map(updateFieldsRecursively);
          }

          return updatedField;
        };

        // Update fields with values first
        const fieldsWithValues = normalizedFields.map(updateFieldsRecursively);

        // Then update visibility with the new values in context
        const fieldsWithDictionary = updateVisibilityAndClearHidden(fieldsWithValues);

        if (isMounted.current) {
          setFields(fieldsWithDictionary);
        }
      } catch (error) {
        console.error('Error updating fields with dictionary:', error);
        if (props.setError) {
          props.setError('Error updating form fields');
        }
        // Fallback to normalized fields without dictionary
        if (isMounted.current) {
          setFields(normalizedFields);
        }
      }
    } else {
      // Update visibility even without dictionary updates
      const fieldsWithVisibility = updateVisibilityAndClearHidden(normalizedFields);
      if (isMounted.current) {
        setFields(fieldsWithVisibility);
      }
    }
  }, [props.fields, props.setError]);




  // Values to apply as soon as their fields become visible (props.pendingValues). Unlike
  // setValues, which sets values once, this survives a schema reload and fields that only
  // appear after retrievers/conditions resolve (e.g. `mode` after `configured`, and
  // `allworkflows` after mode=manage), which would otherwise be cleared while hidden.
  const pendingRef = useRef(null);
  useEffect(() => {
    pendingRef.current = props.pendingValues ? { ...props.pendingValues } : null;
  }, [props.pendingValues]);

  useEffect(() => {
    const pending = pendingRef.current;
    if (!pending || fields.length === 0) return;

    let applied = false;
    const apply = (list) => list.map(field => {
      let next = field;
      if (field.isVisible !== false && Object.prototype.hasOwnProperty.call(pending, field.name)) {
        next = { ...field, value: pending[field.name] };
        delete pending[field.name];
        applied = true;
      }
      if (field.elements) {
        const elements = apply(field.elements);
        if (elements !== field.elements) next = { ...next, elements };
      }
      return next;
    });

    const updated = apply(fields);
    if (applied) setFields(updateVisibilityAndClearHidden(updated));
    if (Object.keys(pending).length === 0) {
      pendingRef.current = null;
      props.onPendingApplied?.();
    }
  }, [fields, props.pendingValues]);

  // Handle value changes
  const handleValueChange = (fieldName, value, { silent } = {}) => {

    // If user choose the location themselves, mark as user-picked
    console.log("Change " + fieldName + ": values: " + value);
    if (fieldName === "location" && !silent) {
      props.setLocationPickedByUser?.(true);
      props.onLocationPicked?.(value);
    }
    if (!silent && isUserEvent()) {
      changedSinceRunRef.current.add(fieldName);
    }


    setFields(prevFields => {
      try {
        const updatedFields = updateFieldValue(prevFields, fieldName, value);
        return updateVisibilityAndClearHidden(updatedFields);
      } catch (error) {
        console.error('Error updating field value:', error);
        if (props.setError) {
          props.setError('Error updating field value');
        }
        return prevFields;
      }
    });
  };

  // Helper to update visibility and clear hidden field values
  // Helper to update visibility and clear hidden field values
  //
  const updateVisibilityAndClearHidden = (fields) => {
    let hasChanged;
    let newFields = [...fields];

    do {
      const result = _updateVisibilityAndClearHidden(newFields, newFields);
      hasChanged = result.hasChanged;
      newFields = result.fields;
    } while (hasChanged);

    return newFields;
  };

  const _updateVisibilityAndClearHidden = (fields, fullFields) => {
    let hasChanged = false;
    const newFields = fields.map(field => {
      const wasVisible = field.isVisible;
      const isVisible = field.condition
        ? evaluateCondition(field.condition, fullFields)
        : true;

      // Only consider it a change if visibility switches from true to false
      const wouldChange = wasVisible !== isVisible;

      const keepsValue = field.type === "staticText" || field.type === "dynamicViewer";
      let value = (isVisible || keepsValue) ? field.value : "";
      if (!keepsValue && field.name) {
        const kept = keptRef.current;
        if (!isVisible && field.value !== "" && field.value != null) {
          // Hidden now: keep the value, so it can come back
          kept[field.name] = field.value;
        } else if (isVisible && wasVisible === false && (value === "" || value == null)
                   && Object.prototype.hasOwnProperty.call(kept, field.name)) {
          // Shown again with no value: put the kept one back
          value = kept[field.name];
        }
      }

      const processed = {
        ...field,
        isVisible,
        value
      };

      if (Containers.includes(field.type) && field.elements) {
        const result = _updateVisibilityAndClearHidden(field.elements, fullFields);
        processed.elements = result.fields;
        if (result.hasChanged) hasChanged = true;
      }

      if (wouldChange) {
        hasChanged = true;
      }

      return processed;
    });

    return { fields: newFields, hasChanged };
  };
  //
  //
  // Expose setValues method and getFields method
  useImperativeHandle(ref, () => ({
    setValues: (dictionary) => {
      if (!dictionary || typeof dictionary !== 'object') {
        console.error('Invalid dictionary provided to setValues');
        return;
      }

      dictionaryRef.current = dictionary;
      if (!props.fields) return;

      // Trigger a field update
      setFields(prevFields => {
        try {
          // First update all fields with new values
          const updateFieldsRecursively = (field) => {
            const updatedField = {
              ...field,
              value: dictionary[field.name] !== undefined ? dictionary[field.name] : field.value,
              ...(field.type === "dynamicSelect" || field.type === "dynamicTable" ? {
                isEvaluated: true,
                isShown: true
              } : {})
            };

            if (Containers.includes(field.type) && field.elements) {
              updatedField.elements = field.elements.map(updateFieldsRecursively);
            }

            return updatedField;
          };

          // Update values first
          const fieldsWithValues = prevFields.map(updateFieldsRecursively);

          // Then update visibility with new values in context
          return updateVisibilityAndClearHidden(fieldsWithValues);
        } catch (error) {
          console.error('Error in setValues:', error);
          if (props.setError) {
            props.setError('Error updating form values');
          }
          return prevFields;
        }
      });
    },
    getFields: () => {
      return fields;
    },
    // After a successful run: fields flagged `resetAfterSubmit` go back to their schema default
    // (e.g. an action select to "No Action", a destructive checkbox to unchecked), so the next
    // Generate can't repeat the action by accident. Returns how many fields were reset.
    resetAfterSubmit: () => {
      if (!props.fields) return 0;
      const defaults = {};
      const collect = (list) => (list || []).forEach((field) => {
        if (field.resetAfterSubmit === true || field.resetAfterSubmit === "true") defaults[field.name] = field.value;
        if (field.elements) collect(field.elements);
      });
      collect(normalizeFields(props.fields));
      const names = Object.keys(defaults);
      if (names.length === 0) return 0;
      // Their kept copies go too, so a reset action can't come back when its field shows again
      names.forEach((name) => { delete keptRef.current[name]; });
      const apply = (list) => list.map((field) => {
        let next = Object.prototype.hasOwnProperty.call(defaults, field.name) ? { ...field, value: defaults[field.name] } : field;
        if (field.elements) next = { ...next, elements: apply(field.elements) };
        return next;
      });
      setFields((prev) => updateVisibilityAndClearHidden(apply(prev)));
      return names.length;
    },
    // A successful run saved the values (in the workflow record): no unsaved changes now
    markSaved: () => {
      changedSinceRunRef.current = new Set();
      setChangesVersion((v) => v + 1);
    },
    hasChanges: () => hasChanges,
  }));

  // "Has changes": a field the user changed since the last successful run that differs from its
  // schema default (hidden fields count with their kept value). Reported to props.onChangesChange.
  const [changesVersion, setChangesVersion] = useState(0);
  const hasChanges = (() => {
    const byName = fieldsByName(fields);
    for (const name of changedSinceRunRef.current) {
      const field = byName[name];
      if (!field || isResetAfterSubmit(field)) continue;
      const value = field.isVisible === false ? keptRef.current[name] : field.value;
      const def = defaults[name] ? defaults[name].value : "";
      if (!sameValue(value ?? "", def ?? "")) return true;
    }
    return false;
  })();
  const { onChangesChange } = props;
  useEffect(() => {
    onChangesChange?.(hasChanges);
  }, [hasChanges, changesVersion, onChangesChange]);
  // A form that goes away (another environment, the start page) has nothing left to lose
  useEffect(() => () => onChangesChange?.(false), [onChangesChange]);
  // Report the workflow button labels; they follow whichever buttonLabels element is visible
  const { onButtonLabelsChange } = props;
  const buttonLabels = resolveButtonLabels(fields);
  useEffect(() => {
    onButtonLabelsChange?.(buttonLabels);
  }, [buttonLabels.preview, buttonLabels.submit, buttonLabels.title, buttonLabels.manage, onButtonLabelsChange]);

  // Report the values of the fields named in props.watchFields whenever one changes ({} until the
  // form has them). Option objects are reported as their value. Used to keep the URL in step
  // with the Manage mode and workflow picker.
  const { watchFields, onWatchedValuesChange } = props;
  const watched = {};
  (watchFields || []).forEach((name) => {
    let value = getFieldValue(fields, name);
    if (value && typeof value === "object" && !Array.isArray(value)) value = value.value;
    if (value !== undefined) watched[name] = value == null ? "" : String(value);
  });
  const watchedKey = JSON.stringify(watched);
  useEffect(() => {
    onWatchedValuesChange?.(JSON.parse(watchedKey));
  }, [watchedKey, onWatchedValuesChange]);

  // Report the visible required fields that are still empty ([{name, label, type}]) whenever the
  // list changes, for the Generate bar's "N required fields missing"
  const { onMissingRequiredChange } = props;
  const missingKey = JSON.stringify(validateRequiredFields(fields).missingFields);
  useEffect(() => {
    onMissingRequiredChange?.(JSON.parse(missingKey));
  }, [missingKey, onMissingRequiredChange]);

  const contextValue = {
    values: fields,
    updateValue: handleValueChange,
    environment: props.environment
  };

  return (
    <FormValuesContext.Provider value={contextValue}>
      <div className="drona-schema-form" style={{ display: "contents" }}>
      <FieldRenderer
        fields={fields}
        handleValueChange={handleValueChange}
        onFileChange={props.onFileChange}
        setError={props.setError}
        locationProps={{
          sync_job_name: props.sync_job_name,
          runLocation: props.runLocation,
          setRunLocation: props.setRunLocation,
          customRunLocation: props.customRunLocation,
          setBaseRunLocation: props.setBaseRunLocation,
          setLocationPickedByUser: props.setLocationPickedByUser,
          environment: props.environment,
          setFieldValue: handleValueChange,
          handleRerun: props.handleRerun,
          handleForm: props.handleForm,
        }}
      />
      </div>
    </FormValuesContext.Provider>
  );
});

export default Composer;
