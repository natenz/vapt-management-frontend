import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, BookCheck, Check, Eye, ShieldAlert, UserRound, Wrench, X } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { catalogCvssSummary, reviewCatalog, type CatalogVulna } from "@/entities/catalog";
import { SeverityBadge } from "@/entities/finding";
import { toUserProfileInfo, UserProfilePopover } from "@/entities/user";
import { toSeverityKey } from "@/shared/lib/format";
import { plainText } from "@/shared/lib/rich-text";
import { BentoCard } from "@/shared/ui/bento-grid";
import { Button } from "@/shared/ui/button";
import { Avatar, AvatarFallback } from "@/shared/ui/avatar";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { EmptyState } from "@/shared/ui/empty-state";
import { RichText } from "@/shared/ui/rich-text";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import { notify } from "@/shared/ui/toast";
import { severityCounts } from "../../model/techlead-metrics";
import { CardSkeleton, ColumnLabel } from "../superadmin/card-states";

export function CatalogReviewCard({
  queue,
  approvedCount,
  isLoading,
}: {
  queue: readonly CatalogVulna[];
  approvedCount: number | null;
  isLoading: boolean;
}) {
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<CatalogVulna | null>(null);
  const review = useMutation({
    mutationFn: ({ id, status }: { id: number; status: "approved" | "rejected" }) => reviewCatalog(id, status),
    onSuccess: (_, vars) => {
      void queryClient.invalidateQueries({ queryKey: ["catalog"] });
      notify.success(
        vars.status === "approved"
          ? "Proposed vulnerability approved and added to the standard catalog"
          : "Proposed vulnerability rejected",
      );
      if (selected?.vulna_id === vars.id) setSelected(null);
    },
  });
  const decide = (id: number, status: "approved" | "rejected") => review.mutate({ id, status });
  const counts = severityCounts(queue);

  return (
    <BentoCard
      colSpan={12}
      role="region"
      aria-label="Vulnerability Catalog Approvals"
      title="Vulnerability Catalog Approvals"
      description={`Validate pentester proposals before they enter the standard catalog${
        approvedCount !== null ? ` · ${approvedCount} vulnerabilities standardized` : ""
      }.`}
      icon={<BookCheck />}
      action={
        <Button asChild variant="link" trailingIcon={<ArrowRight />} className="h-auto p-0 text-xs">
          <Link to="/catalog">Manage catalog</Link>
        </Button>
      }
    >
      {isLoading ? (
        <CardSkeleton rows={4} />
      ) : queue.length === 0 ? (
        <EmptyState
          icon={<BookCheck />}
          title="No pending vulnerability proposals"
          description="All proposals from the pentest team have been reviewed."
          action={
            <Button asChild variant="outline">
              <Link to="/catalog">Manage the standard catalog</Link>
            </Button>
          }
        />
      ) : (
        <div className="flex flex-col gap-3">
          <ul className="flex flex-wrap items-center gap-3" aria-label="Severity of proposals">
            {Object.entries(counts)
              .filter(([, n]) => n > 0)
              .map(([sev, n]) => (
                <li key={sev} className="inline-flex items-center gap-1.5">
                  <SeverityBadge severity={toSeverityKey(sev)} />
                  <span className="text-xs text-ink-muted tabular-nums">×{n}</span>
                </li>
              ))}
          </ul>
          <div className="overflow-x-auto">
            <Table boxed>
              <TableHeader>
                <TableRow>
                  <TableHead>
                    <ColumnLabel icon={<ShieldAlert />}>Vulnerability</ColumnLabel>
                  </TableHead>
                  <TableHead>
                    <ColumnLabel icon={<ShieldAlert />}>Severity</ColumnLabel>
                  </TableHead>
                  <TableHead>
                    <ColumnLabel icon={<UserRound />}>Proposer</ColumnLabel>
                  </TableHead>
                  <TableHead>
                    <ColumnLabel icon={<Wrench />}>Recommendation</ColumnLabel>
                  </TableHead>
                  <TableHead numeric>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {queue.map((item) => {
                  const creator = toUserProfileInfo(item.creator, "Pentester");
                  const busy = review.isPending && review.variables?.id === item.vulna_id;
                  return (
                    <TableRow key={item.vulna_id}>
                      <TableCell>
                        <span className="flex flex-col">
                          <span className="text-title-sm font-normal text-ink">{item.title}</span>
                          {catalogCvssSummary(item) ? (
                            <span className="text-caption text-ink-muted">{catalogCvssSummary(item)}</span>
                          ) : null}
                        </span>
                      </TableCell>
                      <TableCell>
                        <SeverityBadge severity={toSeverityKey(item.severity)} />
                      </TableCell>
                      <TableCell>
                        <UserProfilePopover user={creator}>
                          <button
                            type="button"
                            className="inline-flex items-center gap-1.5 rounded-xs text-left text-xs text-ink-secondary focus-ring hover:text-ink"
                          >
                            <Avatar size="sm" className="shrink-0">
                              <AvatarFallback>{creator.initials}</AvatarFallback>
                            </Avatar>
                            <span>{creator.name}</span>
                          </button>
                        </UserProfilePopover>
                      </TableCell>
                      <TableCell className="max-w-[300px]">
                        <span className="line-clamp-2 text-xs text-ink-secondary">
                          {plainText(item.remediation_recommendation || item.description || "-")}
                        </span>
                      </TableCell>
                      <TableCell numeric>
                        <span className="flex items-center justify-end gap-1.5">
                          <Button
                            type="button"
                            variant="quiet"
                            leadingIcon={<Eye />}
                            onClick={() => setSelected(item)}
                            size="sm"
                          >
                            Review
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            leadingIcon={<Check />}
                            disabled={busy}
                            onClick={() => decide(item.vulna_id, "approved")}
                            size="sm"
                            className="text-success"
                          >
                            Approve
                          </Button>
                          <Button
                            type="button"
                            variant="quiet"
                            leadingIcon={<X />}
                            disabled={busy}
                            onClick={() => decide(item.vulna_id, "rejected")}
                            size="sm"
                            className="text-error hover:bg-error-bg"
                          >
                            Reject
                          </Button>
                        </span>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      <Dialog open={Boolean(selected)} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent size="lg">
          <DialogHeader>
            <div className="flex items-center gap-2">
              <DialogTitle>{selected?.title}</DialogTitle>
              {selected?.severity ? <SeverityBadge severity={toSeverityKey(selected.severity)} /> : null}
            </div>
            <DialogDescription>
              Submitted by{" "}
              <strong>
                {selected?.creator?.profile?.full_name ?? selected?.creator?.username ?? "Pentester"}
              </strong>
              {selected && catalogCvssSummary(selected) ? ` · ${catalogCvssSummary(selected)}` : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4 py-2 text-sm text-ink">
            {selected?.description ? (
              <div className="flex flex-col gap-1">
                <span className="text-xs text-ink-muted">Vulnerability Description</span>
                <RichText text={selected.description} className="rounded-xs bg-surface-subtle p-3 text-xs leading-relaxed" />
              </div>
            ) : null}
            {selected?.remediation_recommendation ? (
              <div className="flex flex-col gap-1">
                <span className="text-xs text-ink-muted">Remediation Recommendation</span>
                <RichText text={selected.remediation_recommendation} className="rounded-xs bg-surface-subtle p-3 text-xs leading-relaxed" />
              </div>
            ) : null}
          </div>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="quiet">
                Close
              </Button>
            </DialogClose>
            {selected ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  leadingIcon={<X />}
                  disabled={review.isPending}
                  onClick={() => decide(selected.vulna_id, "rejected")}
                  className="text-error hover:bg-error-bg"
                >
                  Reject Proposal
                </Button>
                <Button
                  type="button"
                  variant="solid"
                  leadingIcon={<Check />}
                  disabled={review.isPending}
                  onClick={() => decide(selected.vulna_id, "approved")}
                >
                  Approve Now
                </Button>
              </>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </BentoCard>
  );
}
