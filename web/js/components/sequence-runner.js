// Run an ordered list of steps ({label, run: async (report) => void}), stopping at
// the first failure. A step may change its own `label` and call `report()` to
// re-render (e.g. to show retry attempts). `onProgress(html)` receives a rendered step list after every
// status change. Resolves on success; rejects with the failed step's error
// after a final progress render that includes the error.

export function renderSteps(steps, statuses, error = null) {
  const items = steps.map(({ label }, i) => {
    const detail = statuses[i] === "failed" && error ? `<div class="step-error">${error}</div>` : "";
    return `<li data-status="${statuses[i]}">${label}${detail}</li>`;
  });
  return `<ol class="steps">${items.join("")}</ol>`;
}

export async function runSequence(steps, onProgress) {
  const statuses = steps.map(() => "pending");
  for (let i = 0; i < steps.length; i++) {
    statuses[i] = "running";
    const report = () => onProgress(renderSteps(steps, statuses));
    report();
    try {
      await steps[i].run(report);
    } catch (err) {
      statuses[i] = "failed";
      onProgress(renderSteps(steps, statuses, err.message));
      throw err;
    }
    statuses[i] = "done";
  }
  onProgress(renderSteps(steps, statuses));
}
