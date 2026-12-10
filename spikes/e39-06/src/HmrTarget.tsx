// run.mjs rewrites the marker text below during the HMR check and restores it afterwards.
export function HmrTarget() {
  return <p data-testid="hmr">HMR-v1</p>;
}
