import { useEffect } from "react";

/**
 * Picks an option for a dynamic choice element once its options have loaded, when the current value
 * is empty or no longer among them.
 *
 * @param {Object} args
 * @param {Array}  args.options - loaded options ({value, label})
 * @param {boolean} args.isEvaluated - true once the retriever has returned at least once
 * @param {boolean|"single"|"first"|"active"} [args.mode] - true/"single": only when exactly one option exists;
 *   "first": the first option; "active": the first running option, else the first pending one, else the
 *   last option (options carry a lowercase `state`, e.g. a job list). Falsy disables.
 * @param {*} args.current - the currently selected option value ("" or undefined when none)
 * @param {Function} args.select - called with the option to select
 */
// Job states that count as running / waiting for "active"
const RUNNING = new Set(["running", "completing", "configuring"]);
const WAITING = new Set(["pending", "suspended", "requeued", "resizing"]);

// The option "active" picks: running, else waiting, else the last one
export function activeOption(options) {
  const state = (o) => String(o.state || "").toLowerCase();
  return options.find((o) => RUNNING.has(state(o))) || options.find((o) => WAITING.has(state(o)))
    || options[options.length - 1];
}

export function useAutoSelect({ options, isEvaluated, mode, current, select }) {
  useEffect(() => {
    if (!mode || !isEvaluated || options.length === 0) return;
    if (options.some((o) => o.value === current)) return;
    if (mode === "active") select(activeOption(options));
    else if (mode === "first" || options.length === 1) select(options[0]);
  }, [options, isEvaluated, mode, current]); // eslint-disable-line react-hooks/exhaustive-deps
}
