import React, { useState, useEffect, forwardRef, useImperativeHandle, useRef } from "react";
import FieldRenderer from './FieldRenderer';
import { normalizeFields, updateFieldVisibility, updateFieldValue, getFieldValue, validateRequiredFields } from './utils/fieldUtils';
import { FormValuesContext } from './FormValuesContext';
import { evaluateCondition } from './utils/conditionEvaluator';

import { Containers } from "./schemaElements/index"
import { resolveButtonLabels } from './utils/buttonLabels';

const Composer = forwardRef((props, ref) => {
  const [fields, setFields] = useState([]);
  const dictionaryRef = useRef(null);
  const isMounted = useRef(true);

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

      const processed = {
        ...field,
        isVisible,
        value: ((isVisible || field.type === "staticText" || field.type === "dynamicViewer") ? field.value : "")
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
      const apply = (list) => list.map((field) => {
        let next = Object.prototype.hasOwnProperty.call(defaults, field.name) ? { ...field, value: defaults[field.name] } : field;
        if (field.elements) next = { ...next, elements: apply(field.elements) };
        return next;
      });
      setFields((prev) => updateVisibilityAndClearHidden(apply(prev)));
      return names.length;
    }
  }));
  // Report the workflow button labels; they follow whichever buttonLabels element is visible
  const { onButtonLabelsChange } = props;
  const buttonLabels = resolveButtonLabels(fields);
  useEffect(() => {
    onButtonLabelsChange?.(buttonLabels);
  }, [buttonLabels.preview, buttonLabels.submit, buttonLabels.title, onButtonLabelsChange]);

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
