import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { addReportComment, type ReportComment } from "@/entities/report";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Field } from "@/shared/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Textarea } from "@/shared/ui/textarea";
import { DETAILS, partLabel, type OutlineItem } from "../../model/parts";
import { Segmented } from "../segmented";
import { CommentCard, MAX_COMMENT } from "./comment-card";

type Props = {
  projectId: number;
  /** Bagian report yang sedang ditampilkan, urut seperti di dokumen. */
  items: OutlineItem[];
  comments: ReportComment[];
  error?: string;
  canComment: boolean;
  /** Bagian yang sedang dibaca: tujuan komentar berikutnya, selama belum ada yang diketik. */
  selected: string;
  onOpen: (part: string) => void;
  onSaved: (comment: ReportComment) => void;
  /** Tombol komentar di dokumen dipencet; objek baru berarti dipencet lagi. */
  request?: { part: string };
};

/** Semua komentar report di sebelah dokumennya, dan tempat menulis yang baru. */
export function CommentsPanel({ projectId, items, comments, error, canComment, selected, onOpen, onSaved, request }: Props) {
  const [show, setShow] = useState<"open" | "resolved">("open");
  const [text, setText] = useState("");
  /** Tujuan yang dipilih sendiri, atau yang dipegang selama mengetik. */
  const [pinned, setPinned] = useState<string>();
  const [marked, setMarked] = useState<number>();
  const box = useRef<HTMLTextAreaElement>(null);

  const order = new Map(items.map((i, at) => [i.part, at]));
  const here = comments.filter((c) => order.has(c.part)).sort((a, b) => order.get(a.part)! - order.get(b.part)!);
  const open = here.filter((c) => !c.resolved_at);
  const resolved = here.filter((c) => c.resolved_at);
  const shown = show === "open" ? open : resolved;
  const target = [pinned, selected, DETAILS].find((part) => part !== undefined && order.has(part))!;
  const labels = new Map(items.map((i) => [i.part, partLabel(i)]));

  const add = useMutation({
    mutationFn: ({ part, body }: { part: string; body: string }) => addReportComment(projectId, part, body),
    onSuccess: (saved) => {
      onSaved(saved);
      setText("");
      setPinned(undefined);
      setShow("open");
      setMarked(saved.comment_id);
    },
  });

  const handled = useRef<object>(undefined);
  useEffect(() => {
    if (!request || handled.current === request) return;
    handled.current = request;
    const first = open.find((c) => c.part === request.part);
    setPinned(request.part);
    if (first) {
      setShow("open");
      setMarked(first.comment_id);
    } else box.current?.focus();
  });
  useEffect(() => {
    if (marked === undefined) return;
    const timer = setTimeout(() => setMarked(undefined), 1500);
    return () => clearTimeout(timer);
  }, [marked]);

  return (
    <section aria-label="Comments" className="flex min-h-0 min-w-0 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2">
        <h3 className="text-title-sm text-ink">Comments</h3>
        <Segmented label="Show comments" value={show} options={[["open", `Open (${open.length})`], ["resolved", `Resolved (${resolved.length})`]]} onChange={setShow} />
      </header>
      <div className="min-h-0 flex-1 px-3 @min-[48rem]:overflow-y-auto">
        {error ? <Alert tone="error" compact title="Could not load the comments" className="my-3">{error}</Alert>
          : shown.length === 0 ? (
            <p className="px-1 py-5 text-body-sm text-ink-muted">
              {show === "resolved" ? "Nothing has been resolved yet." : canComment ? "No open comments. Choose a part below and write what should be changed." : "No open comments."}
            </p>
          ) : shown.map((c) => (
            <CommentCard key={c.comment_id} comment={c} place={labels.get(c.part)} onPlace={() => onOpen(c.part)} canComment={canComment} onSaved={onSaved} marked={marked === c.comment_id} />
          ))}
      </div>
      {canComment ? (
        <form
          // `relative`: di dalam form, Select memasang elemen tersembunyi yang tanpa ini memanjangkan seluruh halaman.
          className="relative flex flex-col items-start gap-3 border-t border-border p-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (text.trim()) add.mutate({ part: target, body: text.trim() }); else box.current?.focus();
          }}
        >
          <Field label="Comment on" className="w-full min-w-0 gap-1">
            {(f) => (
              <Select value={target} onValueChange={setPinned}>
                <SelectTrigger id={f.id} className="h-8 text-body-sm [&>span]:truncate"><SelectValue /></SelectTrigger>
                <SelectContent className="max-h-80">{items.map((i) => <SelectItem key={i.part} value={i.part}>{partLabel(i)}</SelectItem>)}</SelectContent>
              </Select>
            )}
          </Field>
          <Textarea
            ref={box}
            aria-label="Your comment"
            placeholder="What should be changed?"
            rows={3}
            className="text-body-sm"
            maxLength={MAX_COMMENT}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setPinned(e.target.value ? target : undefined);
            }}
          />
          {add.error ? <p role="alert" className="text-caption text-error">{add.error.message}</p> : null}
          <Button type="submit" variant="solid" loading={add.isPending} disabled={add.isPending}>Add comment</Button>
        </form>
      ) : null}
    </section>
  );
}
