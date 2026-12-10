import { Button } from '@astryxdesign/core/Button';

// Elements whose computed style tells whether the cascade layer order is right.
// - probe-utility: a plain element with Tailwind utilities that Astryx reset.css also sets (padding, margin,
//   border-width). With the contract order the utilities win; with a reversed order reset.css wins.
// - probe-bridge: a Tailwind utility from the Astryx bridge (tailwind-theme.css) that must resolve to the
//   theme token (bg-surface -> var(--color-background-surface)).
// - probe-button: an Astryx Button with a Tailwind utility className; utilities must beat astryx-base.
export function Probe() {
  return (
    <div className="flex flex-col gap-2">
      <div data-testid="probe-utility" className="p-6 m-3 border-4">
        utility probe
      </div>
      <div data-testid="probe-bridge" className="bg-surface text-primary p-2">
        bridge probe
      </div>
      <Button label="probe" className="rounded-none" data-testid="probe-button" />
    </div>
  );
}
