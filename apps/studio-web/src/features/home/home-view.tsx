// The home screen as a function of its state (used by the page, the tests and Storybook). States: loading, error
// (with retry; never shown as an empty list), empty (with the create action; no sample project is ever shown as the
// user's), and the list of the projects Studio created (threat model §5: the list comes from Studio's own records,
// not from folders on the PC).
import type { Project } from "@katastudio/control-contracts";
import { ProjectNameSchema } from "@katastudio/control-contracts";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Heading } from "@astryxdesign/core/Heading";
import { Spinner } from "@astryxdesign/core/Spinner";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { errorText } from "../../app/error-text";

export const NEW_PROJECT_PATH = "/projects/new";

export type HomeState =
  | { readonly kind: "loading" }
  | { readonly kind: "error"; readonly error: unknown; readonly onRetry: () => void; readonly isRetrying: boolean }
  | {
      readonly kind: "ready";
      readonly projects: readonly Project[];
      readonly hasMore: boolean;
      readonly onLoadMore: () => void;
      readonly isLoadingMore: boolean;
      readonly loadMoreError: unknown;
      /** The latest re-read of the list failed; `projects` are the last ones read (shown with the error and retry). */
      readonly refreshError: unknown;
      readonly onRetry: () => void;
      readonly isRetrying: boolean;
    };

export interface HomeViewProps {
  readonly state: HomeState;
  /** Resolves when renamed; rejects with the API error. */
  readonly onRename: (project: Project, name: string) => Promise<void>;
  /** A one-line status after an action elsewhere (e.g. "created"). */
  readonly notice?: string | null;
}

export function HomeView({ state, onRename, notice = null }: HomeViewProps): ReactNode {
  const showCreate = state.kind === "ready" && state.projects.length > 0;
  return (
    <section aria-labelledby="home-title" className="mx-auto flex max-w-4xl flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Heading level={1} id="home-title">
          プロジェクト
        </Heading>
        {showCreate ? <Button label="新しいプロジェクト" variant="primary" href={NEW_PROJECT_PATH} /> : null}
      </div>
      {notice === null ? null : (
        <div role="status">
          <Banner status="success" title={notice} />
        </div>
      )}
      <HomeBody state={state} onRename={onRename} />
    </section>
  );
}

function HomeBody({ state, onRename }: Pick<HomeViewProps, "state" | "onRename">): ReactNode {
  switch (state.kind) {
    case "loading":
      return (
        <div role="status" aria-live="polite" className="flex items-center gap-2">
          <Spinner size="sm" />
          <span>プロジェクトを読み込んでいます</span>
        </div>
      );
    case "error":
      return <LoadError error={state.error} onRetry={state.onRetry} isRetrying={state.isRetrying} />;
    case "ready": {
      const failed = state.refreshError !== null && state.refreshError !== undefined;
      // Never the empty state while the read failed: "no projects" would be a claim the failed read cannot make.
      if (failed && state.projects.length === 0)
        return <LoadError error={state.refreshError} onRetry={state.onRetry} isRetrying={state.isRetrying} />;
      if (state.projects.length === 0)
        return (
          <EmptyState
            headingLevel={2}
            title="まだプロジェクトがありません"
            description="名前と、作りたいもののアイデアだけで始められます。技術の選択は不要です。"
            actions={<Button label="新しいプロジェクトを作る" variant="primary" href={NEW_PROJECT_PATH} />}
          />
        );
      return (
        <div className="flex flex-col gap-4">
          {failed ? (
            <LoadError
              error={state.refreshError}
              onRetry={state.onRetry}
              isRetrying={state.isRetrying}
              note="下の一覧は前回読み込んだときのもので、最新ではない可能性があります。"
            />
          ) : null}
          <p className="text-sm opacity-70">このStudioで作成したプロジェクトだけが表示されます。</p>
          <ul aria-label="プロジェクトの一覧" className="flex flex-col divide-y divide-current/10 border-y border-current/10">
            {state.projects.map((p) => (
              <ProjectRow key={p.projectId} project={p} onRename={onRename} />
            ))}
          </ul>
          {state.loadMoreError === null || state.loadMoreError === undefined ? null : (
            <div role="alert">
              <Banner status="error" title={errorText(state.loadMoreError, "続きを読み込み").title} />
            </div>
          )}
          {state.hasMore ? (
            <div>
              <Button label="さらに表示" variant="secondary" isLoading={state.isLoadingMore} onClick={state.onLoadMore} />
            </div>
          ) : null}
        </div>
      );
    }
  }
}

function LoadError({
  error,
  onRetry,
  isRetrying,
  note = null,
}: {
  error: unknown;
  onRetry: () => void;
  isRetrying: boolean;
  note?: string | null;
}): ReactNode {
  const t = errorText(error, "プロジェクトの一覧を読み込み");
  return (
    <div role="alert" className="flex flex-col gap-3">
      <Banner status="error" title={t.title} description={t.description} />
      {note === null ? null : <p className="text-sm">{note}</p>}
      {t.requestId === null ? null : <p className="text-sm opacity-70">要求ID: {t.requestId}</p>}
      <div>
        <Button label="再試行" variant="primary" isLoading={isRetrying} onClick={onRetry} />
      </div>
    </div>
  );
}

const dateFormat = new Intl.DateTimeFormat("ja-JP", { dateStyle: "medium", timeStyle: "short" });

const INITIALIZATION_LABEL: Record<Project["initialization"]["state"], string | null> = {
  pending: "準備待ち",
  running: "準備中",
  ready: null,
  failed: "準備に失敗しました",
};

function ProjectRow({ project, onRename }: { project: Project; onRename: HomeViewProps["onRename"] }): ReactNode {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(project.name);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const titleId = useId();
  const status = INITIALIZATION_LABEL[project.initialization.state];

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    if (!ProjectNameSchema.safeParse(name).success) {
      setProblem("名前は1〜100文字の1行で入力してください。");
      return;
    }
    if (name === project.name) {
      setEditing(false);
      return;
    }
    setSaving(true);
    setProblem(null);
    onRename(project, name).then(
      () => {
        setSaving(false);
        setEditing(false);
      },
      (err: unknown) => {
        setSaving(false);
        const t = errorText(err, "名前を変更");
        setProblem(`${t.title}。${t.description}`);
      },
    );
  };

  return (
    <li aria-labelledby={titleId} className="flex flex-col gap-2 py-3">
      {editing ? (
        <form onSubmit={submit} aria-label={`「${project.name}」の名前を変更`} className="flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1">
            <TextInput
              label="新しい名前"
              value={name}
              onChange={(v) => setName(v)}
              hasAutoFocus
              {...(problem === null ? {} : { status: { type: "error" as const, message: problem } })}
            />
          </div>
          <Button type="submit" label="保存" variant="primary" isLoading={saving} />
          <Button
            label="キャンセル"
            variant="ghost"
            onClick={() => {
              setEditing(false);
              setName(project.name);
              setProblem(null);
            }}
          />
          <span id={titleId} className="sr-only">
            {project.name}
          </span>
        </form>
      ) : (
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex min-w-0 flex-1 flex-col">
            <h2 id={titleId} className="truncate font-medium" title={project.name}>
              {project.name}
            </h2>
            <p className="text-sm opacity-70">
              作成: <time dateTime={new Date(project.createdAt).toISOString()}>{dateFormat.format(project.createdAt)}</time>
              {status === null ? null : <span> ・ {status}</span>}
            </p>
          </div>
          <Button label="名前を変更" variant="ghost" size="sm" onClick={() => setEditing(true)} />
        </div>
      )}
    </li>
  );
}
