// Probe of the web quality setup (E38-03): a small accessible component that the jsdom test (Testing Library),
// the Storybook story (addon-a11y, addon-vitest in Chromium) and Tailwind through PostCSS all exercise.
// Not part of the app. The app's own components live in apps/web/src and are picked up the same way.
import { useId, useState } from "react";
import "./probe.css";

export interface CounterProps {
  readonly label: string;
  readonly initial?: number;
  readonly max?: number;
}

export function Counter({ label, initial = 0, max = Number.POSITIVE_INFINITY }: CounterProps) {
  const [count, setCount] = useState(initial);
  const id = useId();
  const atMax = count >= max;
  return (
    <div className="flex items-center gap-2">
      <span id={id} className="font-bold">
        {label}
      </span>
      <output aria-labelledby={id} aria-live="polite">
        {count}
      </output>
      <button
        type="button"
        className="rounded px-2"
        disabled={atMax}
        onClick={() => {
          setCount((n) => Math.min(n + 1, max));
        }}
      >
        Add one
      </button>
    </div>
  );
}
