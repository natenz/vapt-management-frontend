import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { replyToReportComment, resolveReportComment, type ReportComment, type ReportCommentText } from "@/entities/report";
import { roleLabel } from "@/shared/config/roles";
import { cn } from "@/shared/lib/cn";
import { formatActivityTime } from "@/shared/lib/format-activity-time";
import { Button } from "@/shared/ui/button";
import { Textarea } from "@/shared/ui/textarea";

/** Batas yang sama dengan server. */
export const MAX_COMMENT = 4000;

const fullTime = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });

type Props = {
  comment: ReportComment;
  /** Nama bagiannya, kalau daftarnya memuat beberapa bagian. */
  place?: string;
  onPlace?: () => void;
  canComment: boolean;
  /** Punya editor: komentar di bagian yang boleh ia ubah tetap bisa diselesaikan tanpa hak menulis komentar. */
  editor?: boolean;
  onSaved: (comment: ReportComment) => void;
  /** Baru ditambahkan atau baru dituju dari dokumen. */
  marked?: boolean;
};

export function CommentCard({ comment, place, onPlace, canComment, editor = false, onSaved, marked = false }: Props) {
  const [reply, setReply] = useState<string>();
  const box = useRef<HTMLTextAreaElement>(null);
  const card = useRef<HTMLElement>(null);
  const replying = reply !== undefined;
  useEffect(() => { if (replying) box.current?.focus(); }, [replying]);
  useEffect(() => { if (marked) card.current?.scrollIntoView({ block: "nearest" }); }, [marked]);

  const send = useMutation({
    mutationFn: (text: string) => replyToReportComment(comment.comment_id, text),
    onSuccess: (saved) => { onSaved(saved); setReply(undefined); },
  });
  const resolve = useMutation({ mutationFn: (resolved: boolean) => resolveReportComment(comment.comment_id, resolved), onSuccess: onSaved });
  const resolved = Boolean(comment.resolved_at);
  const canResolve = (canComment || editor) && comment.can_resolve;
  const error = send.error ?? resolve.error;

  return (
    <article ref={card} className={cn("flex flex-col items-start gap-1.5 border-b border-border px-1 py-3.5 transition-colors duration-700 last:border-b-0 motion-reduce:transition-none", marked && "bg-brand-soft")}>
      {place ? (
        <button type="button" onClick={onPlace} className="max-w-full truncate rounded-xs text-left text-caption font-medium text-brand hover:underline focus-ring">{place}</button>
      ) : null}
      <Said said={comment} />
      {comment.replies.map((r) => (
        <div key={r.comment_id} className="ml-3 flex w-[calc(100%-0.75rem)] flex-col gap-1.5 border-t border-border pt-2"><Said said={r} /></div>
      ))}
      {resolved && comment.resolved_at ? (
        <p className="text-caption text-ink-muted">Resolved{comment.resolved_by ? ` by ${comment.resolved_by}` : ""} · {formatActivityTime(comment.resolved_at)}</p>
      ) : null}

      {replying ? (
        <form
          className="flex w-full flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (reply.trim()) send.mutate(reply.trim()); else box.current?.focus();
          }}
        >
          <Textarea ref={box} rows={2} aria-label="Your reply" className="min-h-16 text-body-sm" maxLength={MAX_COMMENT} value={reply} onChange={(e) => setReply(e.target.value)} />
          <div className="flex gap-2">
            <Button type="submit" size="sm" loading={send.isPending} disabled={send.isPending}>Send reply</Button>
            <Button type="button" variant="quiet" size="sm" disabled={send.isPending} onClick={() => { setReply(undefined); send.reset(); }}>Cancel</Button>
          </div>
        </form>
      ) : canComment && !resolved || canResolve ? (
        <div className="-ml-2.5 flex gap-1">
          {canComment && !resolved ? <Button type="button" variant="quiet" size="sm" onClick={() => setReply("")}>Reply</Button> : null}
          {canResolve ? <Button type="button" variant="quiet" size="sm" loading={resolve.isPending} disabled={resolve.isPending} onClick={() => resolve.mutate(!resolved)}>{resolved ? "Reopen" : "Resolve"}</Button> : null}
        </div>
      ) : null}
      {error ? <p role="alert" className="text-caption text-error">{error.message}</p> : null}
    </article>
  );
}

function Said({ said }: { said: ReportCommentText }) {
  return (
    <>
      <p className="text-caption text-ink-secondary">
        <span className="font-medium text-ink">{said.author_name}</span> <span>{roleLabel(said.author_role)}</span> · <time dateTime={said.created_at} title={fullTime.format(new Date(said.created_at))}>{formatActivityTime(said.created_at)}</time>
      </p>
      <p className="w-full text-body-sm wrap-anywhere whitespace-pre-wrap text-ink">{said.text}</p>
    </>
  );
}
