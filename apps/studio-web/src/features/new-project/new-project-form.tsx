// The new-project form: a name (optional; the server gives a provisional name when it is empty) and an idea
// (optional). No technology choice is asked for (UX-01). The idea is saved as project information
// (project.create `idea`); nothing is sent to Claude Code from here: that is always the user's own action.
import { IdeaSchema, ProjectNameSchema, type ProcedureInput } from "@katastudio/control-contracts";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Heading } from "@astryxdesign/core/Heading";
import { TextArea } from "@astryxdesign/core/TextArea";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useState, type FormEvent, type ReactNode } from "react";
import { errorText } from "../../app/error-text";

export type NewProjectRequest = Omit<ProcedureInput<"project.create">, "idempotencyKey">;

export interface NewProjectFormProps {
  /** Called on every submit, including a repeated one; the caller attaches the idempotency key. */
  readonly onSubmit: (request: NewProjectRequest) => void;
  readonly isSubmitting: boolean;
  readonly error: unknown;
}

/** The request for the form values: empty fields are left out. */
export function toCreateRequest(name: string, idea: string): NewProjectRequest {
  return {
    ...(name.trim() === "" ? {} : { name }),
    ...(idea.trim() === "" ? {} : { idea }),
  };
}

export function NewProjectForm({ onSubmit, isSubmitting, error }: NewProjectFormProps): ReactNode {
  const [name, setName] = useState("");
  const [idea, setIdea] = useState("");
  const [nameProblem, setNameProblem] = useState<string | null>(null);
  const [ideaProblem, setIdeaProblem] = useState<string | null>(null);

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    const request = toCreateRequest(name, idea);
    const nameOk = request.name === undefined || ProjectNameSchema.safeParse(request.name).success;
    const ideaOk = request.idea === undefined || IdeaSchema.safeParse(request.idea).success;
    setNameProblem(nameOk ? null : "名前は100文字以内の1行で入力してください。");
    setIdeaProblem(ideaOk ? null : "アイデアは4000文字以内で入力してください。");
    if (nameOk && ideaOk) onSubmit(request);
  };

  const failure = error === null || error === undefined ? null : errorText(error, "プロジェクトを作成");

  return (
    <section aria-labelledby="new-project-title" className="mx-auto flex max-w-2xl flex-col gap-6">
      <Heading level={1} id="new-project-title">
        新しいプロジェクト
      </Heading>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <TextInput
          label="名前"
          isOptional
          description="空のままでも作成できます（仮の名前が付きます。あとで変更できます）。"
          value={name}
          onChange={(v) => setName(v)}
          {...(nameProblem === null ? {} : { status: { type: "error" as const, message: nameProblem } })}
        />
        <TextArea
          label="作りたいもののアイデア"
          isOptional
          description="プロジェクトの情報として保存します。Claude Codeへは送りません（送るのは、あなたが自分で操作したときだけです）。"
          value={idea}
          onChange={(v) => setIdea(v)}
          rows={5}
          {...(ideaProblem === null ? {} : { status: { type: "error" as const, message: ideaProblem } })}
        />
        {failure === null ? null : (
          <div role="alert" className="flex flex-col gap-1">
            <Banner status="error" title={failure.title} description={`${failure.description} もう一度「作成」を押すと、同じ内容で再送します（二重には作成されません）。`} />
            {failure.requestId === null ? null : <p className="text-sm opacity-70">要求ID: {failure.requestId}</p>}
          </div>
        )}
        <div className="flex gap-2">
          <Button type="submit" label="作成" variant="primary" isLoading={isSubmitting} />
          <Button label="キャンセル" variant="ghost" href="/" />
        </div>
      </form>
    </section>
  );
}
