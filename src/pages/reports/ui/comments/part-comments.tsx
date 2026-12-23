import { useMutation } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { addReportComment, type ReportComment } from "@/entities/report";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Field } from "@/shared/ui/input";
import { Textarea } from "@/shared/ui/textarea";
import { openFirst } from "../../model/comments";
import { CommentCard, MAX_COMMENT } from "./comment-card";

type Props = {
  projectId: number;
  part: string;
  /** Komentar di bagian ini. */
  comments: ReportComment[];
  error?: string;
  canComment: boolean;
  onSaved: (comment: ReportComment) => void;
  /** Komentar yang belum dikirim di tiap bagian, supaya tidak hilang saat pindah bagian. */
  drafts: Map<string, string>;
};

/** Komentar satu bagian, di dalam editor. */
export function PartComments({ projectId, part, comments, error, canComment, onSaved, drafts }: Props) {
  const box = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState(drafts.get(part) ?? "");
  const write = (next: string) => { drafts.set(part, next); setText(next); };
  const add = useMutation({
    mutationFn: (body: string) => addReportComment(projectId, part, body),
    onSuccess: (saved) => { onSaved(saved); write(""); },
  });
  return (
    <div className="flex flex-col gap-4">
      {error ? <Alert tone="error" compact title="Could not load the comments">{error}</Alert>
        : comments.length === 0 ? <p className="text-body-sm text-ink-muted">No comments on this part yet.</p>
          : <div className="-mt-3.5">{openFirst(comments).map((c) => <CommentCard key={c.comment_id} comment={c} canComment={canComment} editor onSaved={onSaved} />)}</div>}
      {canComment ? (
        <form
          className="flex flex-col items-start gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (text.trim()) add.mutate(text.trim()); else box.current?.focus();
          }}
        >
          <Field label="Add a comment" error={add.error?.message} className="w-full">
            {(f) => <Textarea {...f} ref={box} rows={3} maxLength={MAX_COMMENT} value={text} onChange={(e) => write(e.target.value)} />}
          </Field>
          <Button type="submit" loading={add.isPending} disabled={add.isPending}>Add comment</Button>
        </form>
      ) : null}
    </div>
  );
}
