import React, { createContext, useCallback, useMemo, useState } from "react";
import { formatAge } from "./utils/retrieverFailures";

/**
 * Collects the form elements whose retriever is failing and lists them in one bar above the form.
 * useRetriever reports here: report(id, {label, error, lastSuccessAt}) adds or updates an entry,
 * report(id, null) removes it. The function never changes, so a report only re-renders the bar.
 */
export const RetrieverFailuresContext = createContext(null);

export function RetrieverFailuresProvider({ children }) {
  const [failures, setFailures] = useState({});

  const report = useCallback((id, failure) => {
    setFailures((current) => {
      if (failure) return { ...current, [id]: failure };
      if (!(id in current)) return current;
      const { [id]: _removed, ...rest } = current;
      return rest;
    });
  }, []);

  const list = useMemo(() => Object.entries(failures), [failures]);

  return (
    <RetrieverFailuresContext.Provider value={report}>
      <RetrieverFailuresBar failures={list} />
      {children}
    </RetrieverFailuresContext.Provider>
  );
}

function RetrieverFailuresBar({ failures }) {
  if (failures.length === 0) return null;

  return (
    <details className="retriever-failures alert alert-warning" data-testid="retriever-failures">
      <summary role="status">
        ⚠ {failures.length === 1 ? "1 item can't be updated" : `${failures.length} items can't be updated`}
      </summary>
      <ul>
        {failures.map(([id, { label, error, lastSuccessAt }]) => (
          <li key={id}>
            <strong>{label}</strong>: {error.message}
            {lastSuccessAt ? ` (shows data from ${formatAge(lastSuccessAt)})` : ""}
            {error.details && Object.keys(error.details).length > 0 && (
              <details>
                <summary>Details</summary>
                <pre>{typeof error.details === "string" ? error.details : JSON.stringify(error.details, null, 2)}</pre>
              </details>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}
