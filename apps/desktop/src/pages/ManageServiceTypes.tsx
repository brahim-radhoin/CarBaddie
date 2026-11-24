import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { rowMotion } from "@/lib/motion";
import { Link, useNavigate } from "react-router-dom";
import { useServiceTypes, useDeleteServiceType } from "../api";
import { ServiceTypeRead } from "../types";
import { searchServiceTypes, serviceTypeSummary } from "@carbaddie/core";
import { Input } from "@/components/ui/input";
import { useUnits } from "../hooks/useUnits";

// UI Components & Icons
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Plus, Edit, Trash2, MoreHorizontal, ChevronLeft, ChevronDown, Search } from "lucide-react";

export function ManageServiceTypesPage() {
  const { data: serviceTypes = [], isLoading, isError, error } = useServiceTypes();
  const { mutate: deleteServiceType, isPending: isDeleting } = useDeleteServiceType();
  const units = useUnits();

  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  // Grouped by the part of the vehicle (the parts the outline shows); the search matches a name or a
  // part, as on the phone. A part can be folded away; a search opens every part.
  const groups = useMemo(
    () => searchServiceTypes([...serviceTypes].sort((a, b) => a.name.localeCompare(b.name)), search),
    [serviceTypes, search],
  );
  const searching = search.trim().length > 0;
  const toggle = (zone: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(zone)) next.delete(zone); else next.add(zone);
      return next;
    });

  if (isLoading) {
    return (
      <div className="max-w-4xl space-y-4">
        <Skeleton className="h-6 w-32" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="max-w-4xl space-y-4">
        <div className="rounded-lg border border-destructive/20 bg-destructive/10 p-4 text-sm text-destructive">
          {(error as Error | null)?.message || "Could not load service types"}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl space-y-6">
      {/* Contextual Header */}
      <div className="flex items-center gap-2 text-xs text-muted-foreground pb-4 border-b border-border">
        <Link to="/vehicles" className="hover:text-foreground transition-colors flex items-center gap-1">
          <ChevronLeft className="h-3.5 w-3.5" />
          <span>Overview</span>
        </Link>
        <span className="opacity-40">/</span>
        <span className="font-medium text-foreground">Service types</span>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            Service types
          </h1>
          <p className="text-sm text-foreground-secondary mt-0.5">
            Intervals, extra fields and what each service resets
          </p>
        </div>
        <Button asChild size="sm" className="h-8 px-3 text-xs gap-1.5 self-start sm:self-auto">
          <Link to="/service-types/new">
            <Plus className="h-3.5 w-3.5" />
            Add service type
          </Link>
        </Button>
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name or part"
          aria-label="Search service types by name or part of the vehicle"
          className="h-9 pl-8 text-xs"
        />
      </div>

      {groups.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
          {searching ? "No service types found" : "No service types yet"}
        </div>
      ) : (
        <div className="space-y-3">
          {groups.map((group) => {
            const folded = !searching && collapsed.has(group.zone);
            return (
              <section key={group.zone} aria-label={group.label}>
                <button
                  type="button"
                  onClick={() => toggle(group.zone)}
                  disabled={searching}
                  aria-expanded={!folded}
                  className="flex w-full items-center gap-2 rounded px-1 py-1.5 text-left text-xs font-medium text-muted-foreground hover:bg-accent/20 disabled:hover:bg-transparent"
                >
                  {group.label}
                  <span className="font-normal text-muted-foreground tabular-nums">{group.types.length}</span>
                  {!searching && (
                    <ChevronDown className={`ml-auto h-3.5 w-3.5 text-muted-foreground transition-transform duration-200 ${folded ? "-rotate-90" : ""}`} />
                  )}
                </button>
                {!folded && (
                  <ul className="relative mt-1 divide-y divide-border/60 rounded-lg border border-border bg-card">
                    <AnimatePresence initial={false} mode="popLayout">
                    {group.types.map((type: ServiceTypeRead) => (
                      <motion.li
                        key={type.id}
                        {...rowMotion}
                        className="flex items-center gap-3 px-3.5 py-2 hover:bg-accent/20 transition-colors cursor-pointer"
                        onClick={() => navigate(`/service-types/${type.id}/edit`)}
                      >
                        <div className="min-w-0 flex-1">
                          <Link
                            to={`/service-types/${type.id}/edit`}
                            onClick={(e) => e.stopPropagation()}
                            className="block truncate text-lg font-semibold text-foreground focus-visible:outline-none focus-visible:underline"
                          >
                            {type.name}
                          </Link>
                          <p className="truncate text-sm text-foreground-secondary font-mono">{serviceTypeSummary(type, units.distance)}</p>
                        </div>
                        <div onClick={(e) => e.stopPropagation()}>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-7 w-7 rounded text-muted-foreground hover:text-foreground" aria-label={`More for ${type.name}`}>
                            <MoreHorizontal className="h-3.5 w-3.5" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="text-xs">
                          <DropdownMenuItem asChild>
                            <Link to={`/service-types/${type.id}/edit`}>
                              <Edit className="mr-2 h-3.5 w-3.5 opacity-70" />
                              Edit
                            </Link>
                          </DropdownMenuItem>
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <DropdownMenuItem
                                onSelect={(e) => e.preventDefault()}
                                className="text-destructive focus:text-destructive"
                              >
                                <Trash2 className="mr-2 h-3.5 w-3.5 opacity-70" />
                                Delete
                              </DropdownMenuItem>
                            </AlertDialogTrigger>
                            <AlertDialogContent className="text-xs">
                              <AlertDialogHeader>
                                <AlertDialogTitle className="text-base font-medium">Delete "{type.name}"?</AlertDialogTitle>
                                <AlertDialogDescription className="text-xs text-muted-foreground">
                                  This service type and its interval rules will be deleted. Logs that used it are kept
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel className="h-8 text-xs">Cancel</AlertDialogCancel>
                                <AlertDialogAction
                                  onClick={() => deleteServiceType(type.id)}
                                  disabled={isDeleting}
                                  className="h-8 text-xs bg-destructive text-destructive-foreground hover:bg-destructive/90"
                                >
                                  {isDeleting ? "Deleting" : "Delete"}
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        </DropdownMenuContent>
                      </DropdownMenu>
                        </div>
                      </motion.li>
                    ))}
                    </AnimatePresence>
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
