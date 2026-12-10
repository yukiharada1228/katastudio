// GraphView with the analyzer fixture goldens (tests/fixtures/analyzer, the analyzers' own expected GraphEnvelopes)
// and the synthetic 300/501-node graphs of the tests. No story reads anything outside the repository.
import type { Meta, StoryObj } from "@storybook/react-vite";
import { makeNodeId } from "@katastudio/graph-contract";
import { GraphView, type LayerAssignment } from "../src/index";
import { syntheticEnvelope } from "../test/synthetic";
import compositeFk from "../../../tests/fixtures/analyzer/composite-fk/expected/analyzer-db.graph.golden.json";
import contractMismatch from "../../../tests/fixtures/analyzer/cross-language-contract-mismatch/expected/analyzer-python.graph.golden.json";
import dynamicImport from "../../../tests/fixtures/analyzer/dynamic-import/expected/analyzer-ts.imports.golden.json";
import hugeFile from "../../../tests/fixtures/analyzer/huge-file/expected/analyzer-ts.imports.golden.json";
import importCycle from "../../../tests/fixtures/analyzer/import-cycle/expected/analyzer-ts.imports.golden.json";
import pythonOptional from "../../../tests/fixtures/analyzer/python-optional/expected/analyzer-python.graph.golden.json";
import reservationArchitecture from "../../../tests/fixtures/analyzer/reservation-domain/expected/analyzer-ts.architecture.golden.json";
import reservation from "../../../tests/fixtures/analyzer/reservation-domain/expected/analyzer-ts.imports.golden.json";
import typeOnly from "../../../tests/fixtures/analyzer/type-only-import/expected/analyzer-ts.imports.golden.json";

const meta = {
  title: "graph-ui/GraphView",
  component: GraphView,
  args: { graph: importCycle, label: "Graph" },
} satisfies Meta<typeof GraphView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ImportCycle: Story = { args: { graph: importCycle, label: "Imports (import-cycle fixture)" } };
export const TypeOnlyImports: Story = { args: { graph: typeOnly, label: "Imports (type-only-import fixture)" } };
export const DatabaseSchema: Story = { args: { graph: compositeFk, label: "Database (composite-fk fixture)" } };
export const PythonAndContract: Story = { args: { graph: contractMismatch, label: "Python and contract (cross-language fixture)" } };
export const NotDrawnRelations: Story = { args: { graph: dynamicImport, label: "Imports with an unknown dynamic import (dynamic-import fixture)" } };
export const PartialAndStale: Story = { args: { graph: { ...hugeFile, stale: true }, label: "Imports (huge-file fixture, partial, marked stale)" } };
export const Empty: Story = { args: { graph: pythonOptional, label: "Python (python-optional fixture, no nodes)" } };

const layers: LayerAssignment = {
  order: reservationArchitecture.layers.map((l) => l.layer),
  layerOf: Object.fromEntries(
    reservationArchitecture.layers.flatMap((l) => l.modules.flatMap((m) => m.files.map((f) => [makeNodeId({ kind: "file", path: f }), l.layer]))),
  ),
};
export const DesignRings: Story = { args: { graph: reservation, view: "concentric", layers, label: "Design (reservation-domain fixture)" } };
export const Hierarchy: Story = { args: { graph: reservation, label: "Imports (reservation-domain fixture)" } };

export const Large300: Story = { args: { graph: syntheticEnvelope(290, { isolated: 10 }), label: "300 nodes" } };
export const AboveLimit: Story = { args: { graph: syntheticEnvelope(501), label: "501 nodes (degraded)" } };
export const ContractViolation: Story = {
  args: { graph: { ...importCycle, nodes: importCycle.nodes.map((n, i) => (i === 0 ? { ...n, position: { x: 0, y: 0 } } : n)) }, label: "Invalid data" },
};
