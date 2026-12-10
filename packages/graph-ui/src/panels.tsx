// The parts around the canvas: analysis state (stale / partial / failed / not verified), legend, detail panel frame,
// degraded summary and the contract-error message. All text is rendered as React text (escaped); nothing from the
// envelope is used as HTML, a URL or a style. States are told apart by words, not by colour alone.
import type { ContractIssue, GraphEdge, GraphNode } from "@katastudio/graph-contract";
import { useEffect, useRef, type ReactNode } from "react";
import { KIND_LABELS, type GraphLimits, type RenderModel, type RenderNode } from "./model";

const shortRevision = (r: string): string => r.replace(/^sha256:/, "").slice(0, 12);

export function AnalysisState({ model }: { model: RenderModel }): ReactNode {
  const c = model.coverage;
  const marks: { key: string; text: string }[] = [];
  if (model.status === "partial")
    marks.push({ key: "partial", text: `Partial result: ${c.filesAnalyzed} of ${c.filesTotal} files analyzed (${c.filesFailed} failed, ${c.filesSkipped} skipped).` });
  if (model.status === "failed") marks.push({ key: "failed", text: "Analysis failed: no graph for this revision." });
  if (model.stale) marks.push({ key: "stale", text: "Stale: a newer revision exists; this is the last good result." });
  if (!model.verified) marks.push({ key: "unverified", text: "Not verified: this revision has not passed independent verification." });
  return (
    <div className="kgraph-state" role="status">
      <p className="kgraph-revision">
        {`Revision ${shortRevision(model.revision)} · ${model.analyzerVersion} · ${model.nodes.length} nodes, ${model.edges.length} drawn relations`}
      </p>
      {marks.length ? (
        <ul className="kgraph-marks">
          {marks.map((m) => (
            <li key={m.key} data-mark={m.key}>
              {m.text}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function Legend({ model }: { model: RenderModel }): ReactNode {
  const kinds = new Map<string, number>();
  for (const n of model.nodes) kinds.set(n.kind, (kinds.get(n.kind) ?? 0) + 1);
  const hasTypeOnly = model.edges.some((e) => e.typeOnly);
  return (
    <section className="kgraph-legend" aria-label="Legend">
      <ul>
        {[...kinds].map(([kind, count]) => (
          <li key={kind} data-kind={kind}>
            <span className="kgraph-legend-swatch" data-kind={kind} aria-hidden="true" />
            {`${KIND_LABELS[kind as RenderNode["kind"]]} (${count})`}
          </li>
        ))}
        <li>
          <span className="kgraph-legend-line" aria-hidden="true" />
          Solid arrow: resolved relation
        </li>
        {hasTypeOnly ? (
          <li>
            <span className="kgraph-legend-line kgraph-legend-line-dashed" aria-hidden="true" />
            Dashed arrow: type-only import
          </li>
        ) : null}
        <li>“! n”: relations not drawn (unresolved, unknown or ambiguous; see details)</li>
      </ul>
    </section>
  );
}

function attributeText(v: unknown): string {
  if (v === null) return "unknown (not determinable statically)";
  if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") return String(v);
  return JSON.stringify(v);
}

function nodeFacts(n: GraphNode): [string, string][] {
  const facts: [string, string][] = [
    ["Kind", KIND_LABELS[n.kind]],
    ["ID", n.id],
  ];
  if ("path" in n) facts.push(["Path", n.path]);
  if ("qualifiedName" in n) facts.push(["Qualified name", n.qualifiedName]);
  for (const [k, v] of Object.entries(n.attributes)) facts.push([k, attributeText(v)]);
  return facts;
}

function edgeTarget(e: GraphEdge, label: (id: string) => string): string {
  if (e.resolutionStatus === "resolved") return label(e.to);
  const t = [e.target.specifier, e.target.symbol].filter((x) => x !== undefined).join(" ");
  if (e.resolutionStatus === "ambiguous") return `${t} (candidates: ${e.candidates.map(label).join(", ")})`;
  return t;
}

export interface DetailPanelProps {
  readonly id: string;
  readonly model: RenderModel;
  readonly node: RenderNode;
  readonly onClose: () => void;
}

export function DetailPanel({ id, model, node, onClose }: DetailPanelProps): ReactNode {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, [node.id]);
  const label = (nid: string) => model.byId.get(nid)?.label ?? nid;
  const outgoing = model.allEdges.filter((e) => e.from === node.id);
  const incoming = model.allEdges.filter((e) => e.resolutionStatus === "resolved" && e.to === node.id);
  const diagnostics = model.diagnostics.filter((d) => d.relatedIds.includes(node.id));
  const evidence = node.node.sources;
  return (
    <aside
      id={id}
      className="kgraph-detail"
      aria-labelledby={`${id}-title`}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          onClose();
        }
      }}
    >
      <header className="kgraph-detail-header">
        <h2 id={`${id}-title`} ref={heading} tabIndex={-1}>
          {node.label}
        </h2>
        <button type="button" onClick={onClose}>
          Close details
        </button>
      </header>
      <dl className="kgraph-facts">
        {nodeFacts(node.node).map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <h3>Evidence</h3>
      {evidence.length ? (
        <ul>
          {evidence.map((e, i) => (
            <li key={i}>{`${e.path}:${e.range.startLine} (${e.kind}${e.symbol ? ` ${e.symbol}` : ""})`}</li>
          ))}
        </ul>
      ) : (
        <p>No source evidence for this node.</p>
      )}
      <h3>Outgoing relations</h3>
      {outgoing.length ? (
        <ul>
          {outgoing.map((e) => (
            <li key={e.id} data-status={e.resolutionStatus}>
              {`${e.kind} → ${edgeTarget(e, label)} [${e.resolutionStatus}${e.resolutionStatus === "resolved" ? "" : `: ${e.reason}`}]`}
            </li>
          ))}
        </ul>
      ) : (
        <p>None.</p>
      )}
      <h3>Incoming relations</h3>
      {incoming.length ? (
        <ul>
          {incoming.map((e) => (
            <li key={e.id}>{`${e.kind} ← ${label(e.from)}`}</li>
          ))}
        </ul>
      ) : (
        <p>None.</p>
      )}
      {diagnostics.length ? (
        <>
          <h3>Diagnostics</h3>
          <ul>
            {diagnostics.map((d, i) => (
              <li key={i}>{`${d.severity}: ${d.code}: ${d.message}`}</li>
            ))}
          </ul>
        </>
      ) : null}
    </aside>
  );
}

export function DegradedView({ model, limits }: { model: RenderModel; limits: GraphLimits }): ReactNode {
  const kinds = new Map<string, number>();
  for (const n of model.nodes) kinds.set(n.kind, (kinds.get(n.kind) ?? 0) + 1);
  const notDrawn = model.allEdges.length - model.edges.length;
  return (
    <div className="kgraph-degraded" data-degraded="true">
      <p role="note">
        {`This graph has ${model.nodes.length} nodes and ${model.edges.length} drawn relations, above the drawing limit (${limits.maxNodes} nodes, ${limits.maxEdges} relations). A summary is shown instead of the diagram.`}
      </p>
      <table>
        <caption>Nodes by kind</caption>
        <thead>
          <tr>
            <th scope="col">Kind</th>
            <th scope="col">Nodes</th>
          </tr>
        </thead>
        <tbody>
          {[...kinds].map(([kind, count]) => (
            <tr key={kind}>
              <td>{KIND_LABELS[kind as RenderNode["kind"]]}</td>
              <td>{count}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>{`Relations: ${model.edges.length} resolved, ${notDrawn} unresolved, unknown or ambiguous.`}</p>
    </div>
  );
}

/** At most this many issues are listed; the rest are counted. Messages are the validator's, not the input's values. */
const MAX_ISSUES_SHOWN = 20;

export function ContractError({ issues }: { issues: readonly ContractIssue[] }): ReactNode {
  return (
    <div className="kgraph-error" role="alert">
      <p>The graph was not drawn: the data does not satisfy the graph contract.</p>
      <ul>
        {issues.slice(0, MAX_ISSUES_SHOWN).map((i, k) => (
          <li key={k}>{`${i.code} at ${i.path.length ? i.path.join(".") : "(root)"}`}</li>
        ))}
      </ul>
      {issues.length > MAX_ISSUES_SHOWN ? <p>{`and ${issues.length - MAX_ISSUES_SHOWN} more issues.`}</p> : null}
    </div>
  );
}
