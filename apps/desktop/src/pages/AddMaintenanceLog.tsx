// Add or edit a garage visit: a header (date, odometer, shop, notes) and one or more service
// items, each stored as a maintenance log. Also edits a log recorded on its own (no visit).
//   /vehicles/:vehicleId/add-log            new visit (?service_type_id= preselects the first item)
//   /vehicles/:vehicleId/visits/:visitId/edit
//   /vehicles/:vehicleId/logs/:logId/edit   a standalone log; a visit's item opens its visit
import { showSuccess } from "../components/SuccessTick";
import { ServiceTypePicker } from "../components/ServiceTypePicker";
import { PlaceField } from "../components/PlaceField";
import { useState, useEffect, useRef, FormEvent, useMemo, ReactNode } from "react";
import { shakeInvalid } from "@/lib/shake";
import { cn } from "@/lib/utils";
import { useParams, useNavigate, useSearchParams, Link, Navigate } from "react-router-dom";
import {
  useVehicle,
  useServiceTypes,
  useMaintenanceLog,
  useServiceEvent,
  useCustomFieldsForServiceType,
  useAddServiceEvent,
  useUpdateServiceEvent,
  useUpdateMaintenanceLog,
} from "../api";
import { CustomFieldValueCreate, CustomFieldValueRead, Id, ServiceItemUpdate, ServiceTypeRead } from "../types";
import { moneyPlaceholder, moneyToInput, serviceTypesForVehicle, defaultServiceTypeId, fieldValueProblem, parseMoney, parseWholeNumber, todayISO } from "@carbaddie/core";
import { useUnits } from "../hooks/useUnits";
import { useHistoryChecks } from "../hooks/useHistoryChecks";
import { Checkbox } from "@/components/ui/checkbox";

// UI Components & Icons
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { ChevronLeft, Plus, Trash2 } from "lucide-react";
import { LoadingButton } from "@/components/interior/loading-button";

/** One service item as typed in the form. */
interface ItemDraft {
  key: string;
  /** Set for an item that already exists. */
  id?: Id;
  serviceTypeId: string;
  cost: string;
  notes: string;
  values: Record<string, string>;
}

let nextKey = 0;
const newItem = (serviceTypeId = ""): ItemDraft => ({ key: `item-${++nextKey}`, serviceTypeId, cost: "", notes: "", values: {} });

const draftFrom = (currency: string, log: {
  id: Id;
  service_type_id?: Id | null;
  cost_milli: number;
  notes?: string | null;
  custom_field_values: CustomFieldValueRead[];
}): ItemDraft => ({
  ...newItem(log.service_type_id ?? ""),
  id: log.id,
  cost: moneyToInput(log.cost_milli, currency),
  notes: log.notes ?? "",
  values: Object.fromEntries(log.custom_field_values.map((cfv) => [String(cfv.field_id), cfv.value])),
});

const filledValues = (values: Record<string, string>): CustomFieldValueCreate[] =>
  Object.entries(values)
    .filter(([, value]) => value !== undefined && value !== "")
    .map(([fieldId, value]) => ({ field_id: fieldId, value: String(value) }));

export function AddMaintenanceLogPage() {
  const { vehicleId, logId, visitId } = useParams<{ vehicleId: string; logId?: string; visitId?: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const mode: "add" | "visit" | "log" = visitId ? "visit" : logId ? "log" : "add";

  // --- React Query Hooks ---
  const { data: vehicle, isLoading: isLoadingVehicle, isError: isVehicleError, error: vehicleError } = useVehicle(vehicleId);
  const { data: serviceTypes = [], isLoading: isLoadingServiceTypes } = useServiceTypes();
  const { data: logToEdit } = useMaintenanceLog(logId);
  const { data: visitToEdit } = useServiceEvent(visitId);
  const addVisit = useAddServiceEvent();
  const updateVisit = useUpdateServiceEvent();
  const updateLog = useUpdateMaintenanceLog();
  const units = useUnits();
  const checks = useHistoryChecks(vehicle, { visitId, logId });

  // --- Local UI State ---
  const [date, setDate] = useState(todayISO());
  const [mileage, setMileage] = useState("");
  const [shop, setShop] = useState("");
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState<ItemDraft[]>(() => [newItem(mode === "add" ? searchParams.get("service_type_id") || "" : "")]);
  // Fill the form once: later refetches (e.g. after a background sync) must not wipe what is being typed.
  const [initialised, setInitialised] = useState(mode === "add");

  useEffect(() => {
    if (initialised || serviceTypes.length === 0) return;
    if (mode === "visit" && visitToEdit) {
      setDate(visitToEdit.date);
      setMileage(units.toDisplay(visitToEdit.mileage).toString());
      setShop(visitToEdit.shop ?? "");
      setNotes(visitToEdit.notes ?? "");
      setItems(visitToEdit.items.length ? visitToEdit.items.map((log) => draftFrom(units.currency, log)) : [newItem()]);
      setInitialised(true);
    } else if (mode === "log" && logToEdit && !logToEdit.event_id) {
      setDate(logToEdit.date);
      setMileage(units.toDisplay(logToEdit.mileage).toString());
      setItems([draftFrom(units.currency, logToEdit)]);
      setInitialised(true);
    }
  }, [initialised, mode, visitToEdit, logToEdit, serviceTypes, units]);

  // Every service needs a type; one not picked yet starts on General Repairs (core defaultServiceTypeId),
  // filled in once the types have loaded, as on the phone. Old services saved without a type get it when edited.
  const fallbackType = defaultServiceTypeId(serviceTypes);
  useEffect(() => {
    if (!fallbackType) return;
    setItems((prev) => (prev.some((i) => !i.serviceTypeId) ? prev.map((i) => (i.serviceTypeId ? i : { ...i, serviceTypeId: fallbackType })) : prev));
  }, [fallbackType, initialised]);

  const mainType = useMemo(() => serviceTypes.find((st) => st.id === items[0]?.serviceTypeId), [serviceTypes, items]);
  // Only the service types for this kind of vehicle are offered (and any it has history with).
  const forVehicle = useMemo(() => serviceTypesForVehicle(serviceTypes, vehicle), [serviceTypes, vehicle]);
  const suggestions = useMemo(
    () => (mainType?.suggestions ?? []).map((id) => forVehicle.find((st) => st.id === id)).filter((st): st is ServiceTypeRead => !!st),
    [mainType, forVehicle]
  );

  const updateItem = (key: string, patch: Partial<ItemDraft>) =>
    setItems((prev) => prev.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  const removeItem = (key: string) => setItems((prev) => (prev.length > 1 ? prev.filter((item) => item.key !== key) : prev));

  /** A co-performed suggestion is an extra item of the visit. */
  const toggleSuggestion = (serviceTypeId: string, checked: boolean) =>
    setItems((prev) =>
      checked
        ? [...prev, newItem(serviceTypeId)]
        : prev.filter((item, index) => index === 0 || item.serviceTypeId !== serviceTypeId)
    );

  const runningTotal = items.reduce((sum, item) => sum + (parseMoney(item.cost, units.currency) ?? 0), 0);

  const formRef = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const clearError = (key: string) =>
    setErrors((prev) => {
      if (!(key in prev)) return prev;
      const { [key]: _gone, ...rest } = prev;
      return rest;
    });

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!vehicleId) return;
    const problems: Record<string, string> = {};
    for (const item of items) {
      if (!item.serviceTypeId) problems[`type:${item.key}`] = "Pick a service type";
      if (parseMoney(item.cost, units.currency) === null) problems[`cost:${item.key}`] = `Enter the cost as an amount, e.g. ${moneyToInput(45_900, units.currency)}`;
    }
    const typedMileage = parseWholeNumber(mileage);
    if (typedMileage === null) problems.mileage = "Enter the odometer reading as a whole number, e.g. 55000";
    setErrors(problems);
    if (Object.keys(problems).length > 0) {
      shakeInvalid(formRef.current);
      return;
    }
    const parsed: ServiceItemUpdate[] = [];
    for (const item of items) {
      const costMilli = parseMoney(item.cost, units.currency)!;
      parsed.push({
        id: item.id,
        service_type_id: item.serviceTypeId,
        cost_milli: costMilli,
        notes: item.notes.trim() || null,
        custom_field_values: filledValues(item.values),
      });
    }
    const mileageKm = units.fromDisplay(typedMileage!, visitToEdit?.mileage ?? logToEdit?.mileage);
    const done = { onSuccess: () => { showSuccess(); navigate(`/vehicles/${vehicleId}`); } };

    if (mode === "log" && logId) {
      const [item] = parsed;
      updateLog.mutate(
        {
          logId,
          logData: {
            service_type_id: item.service_type_id,
            date,
            mileage: mileageKm,
            cost_milli: item.cost_milli,
            notes: item.notes,
            custom_field_values: item.custom_field_values,
          },
        },
        done
      );
    } else if (mode === "visit" && visitId) {
      updateVisit.mutate({ visitId, visitData: { date, mileage: mileageKm, shop: shop || null, notes: notes || null, items: parsed } }, done);
    } else {
      addVisit.mutate({ vehicleId, visitData: { date, mileage: mileageKm, shop: shop || null, notes: notes || null, items: parsed } }, done);
    }
  };

  const isSubmitting = addVisit.isPending || updateVisit.isPending || updateLog.isPending;
  const mutationError = addVisit.error || updateVisit.error || updateLog.error;

  // A visit's item is edited with its visit.
  if (mode === "log" && logToEdit?.event_id) {
    return <Navigate to={`/vehicles/${vehicleId}/visits/${logToEdit.event_id}/edit`} replace />;
  }

  if (isLoadingVehicle || isLoadingServiceTypes) {
    return (
      <div className="max-w-2xl space-y-4">
        <Skeleton className="h-6 w-32" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (isVehicleError || !vehicle) {
    return (
      <div className="max-w-2xl space-y-4">
        <div className="rounded-lg border border-destructive/20 bg-destructive/10 p-4 text-sm text-destructive">
          {(vehicleError as Error | null)?.message || "Could not load the vehicle"}
        </div>
      </div>
    );
  }

  if (!initialised) {
    return (
      <div className="max-w-2xl space-y-4">
        <Skeleton className="h-6 w-32" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const isVisit = mode !== "log";
  const title = mode === "add" ? "Add a visit" : mode === "visit" ? "Edit visit" : "Edit log";

  return (
    <div className="max-w-2xl space-y-6">
      {/* Contextual Header */}
      <div className="flex items-center gap-2 text-xs text-muted-foreground pb-4 border-b border-border">
        <Link to={`/vehicles/${vehicle.id}`} className="hover:text-foreground transition-colors flex items-center gap-1">
          <ChevronLeft className="h-3.5 w-3.5" />
          <span>{vehicle.make} {vehicle.model}</span>
        </Link>
        <span className="opacity-40">/</span>
        <span className="font-medium text-foreground">{mode === "add" ? "Add visit" : mode === "visit" ? "Edit visit" : "Edit log"}</span>
      </div>

      <div>
        <h1 className="text-xl font-semibold tracking-tight text-foreground">{title}</h1>
        <p className="text-sm text-foreground-secondary mt-0.5">
          {isVisit
            ? "One visit, one or more services: date, odometer reading and shop apply to every service."
            : "Record service date, odometer reading, cost, and technician notes."}
        </p>
      </div>

      {mutationError && (
        <div className="rounded-lg border border-destructive/20 bg-destructive/10 p-3 text-sm text-destructive">
          {(mutationError as Error | null)?.message || "An error occurred."}
        </div>
      )}

      <form ref={formRef} onSubmit={handleSubmit} className="space-y-6">
        {/* Visit header */}
        <div className="rounded-lg border border-border bg-card p-5 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="date" className="text-base font-medium text-foreground">
                Date Completed <span className="text-destructive">*</span>
              </Label>
              <Input
                id="date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                min={checks.minDate}
                max={checks.maxDate}
                required
                className="h-8 text-base font-mono bg-background"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="mileage" className="text-base font-medium text-foreground">
                Odometer Reading ({units.unit}) <span className="text-destructive">*</span>
              </Label>
              <Input
                id="mileage"
                type="number"
                placeholder={vehicle?.current_mileage != null ? `e.g. ${units.toDisplay(vehicle.current_mileage)} (current)` : "e.g. 125000"}
                value={mileage}
                onChange={(e) => {
                  clearError("mileage");
                  setMileage(e.target.value);
                }}
                min="0"
                step="1"
                aria-invalid={!!errors.mileage}
                className={cn("h-8 text-base font-mono bg-background", errors.mileage && "border-destructive")}
              />
              {errors.mileage ? <p className="text-sm text-destructive">{errors.mileage}</p> : (() => {
                const warning = checks.odometerWarning(date, mileage, visitToEdit?.mileage ?? logToEdit?.mileage);
                return warning ? <p className="text-sm text-warn">{warning}</p> : null;
              })()}
            </div>
          </div>

          {isVisit && (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="shop" className="text-base font-medium text-foreground">
                  Shop / Garage
                </Label>
                <PlaceField id="shop" kind="garage" placeholder="e.g. Main Street Auto" value={shop} onChange={setShop} className="h-8 text-base bg-background" />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="visit-notes" className="text-base font-medium text-foreground">
                  Visit notes
                </Label>
                <Textarea
                  id="visit-notes"
                  placeholder="Invoice number, mechanic recommendations, anything about the visit as a whole..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="text-base min-h-[60px] bg-background"
                />
              </div>
            </>
          )}
        </div>

        {/* Service items */}
        <div className="space-y-3">
          {isVisit && (
            <div className="flex items-center justify-between pb-2 border-b border-border">
              <h2 className="text-lg font-semibold text-foreground">Service types</h2>
              <span className="text-xs font-mono text-muted-foreground">
                {items.length} {items.length === 1 ? "item" : "items"} / {units.money(runningTotal)}
              </span>
            </div>
          )}

          {items.map((item, index) => (
            <ServiceItemEditor
              key={item.key}
              item={item}
              index={index}
              serviceTypes={item.serviceTypeId && !forVehicle.some((st) => st.id === item.serviceTypeId) ? serviceTypesForVehicle(serviceTypes, vehicle, item.serviceTypeId) : forVehicle}
              currency={units.currency}
              canRemove={isVisit && items.length > 1}
              onChange={(patch) => {
                if ("cost" in patch) clearError(`cost:${item.key}`);
                if ("serviceTypeId" in patch) clearError(`type:${item.key}`);
                updateItem(item.key, patch);
              }}
              typeError={errors[`type:${item.key}`]}
              costError={errors[`cost:${item.key}`]}
              onRemove={() => removeItem(item.key)}
            >
              {/* Smart Co-Service Suggestions: each one checked is another item of this visit */}
              {isVisit && index === 0 && suggestions.length > 0 && (
                <div className="rounded border border-border bg-secondary/40 p-3 text-xs space-y-2">
                  <div className="font-medium text-foreground">Suggested with this service</div>
                  <p className="text-sm text-foreground-secondary">
                    Check to add them to this visit
                  </p>
                  <div className="space-y-1.5 pt-1">
                    {suggestions.map((sug) => (
                      <label key={sug.id} className="flex items-center gap-2 cursor-pointer text-xs">
                        <Checkbox
                          checked={items.some((other, i) => i > 0 && other.serviceTypeId === sug.id)}
                          onCheckedChange={(checked) => toggleSuggestion(sug.id, checked === true)}
                        />
                        <span>{sug.name}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </ServiceItemEditor>
          ))}

          {isVisit && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 text-xs gap-1.5"
              onClick={() => setItems((prev) => [...prev, newItem(fallbackType)])}
            >
              <Plus className="h-3.5 w-3.5" />
              Add service
            </Button>
          )}
        </div>

        {/* Action Controls */}
        <div className="flex items-center justify-end gap-2.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => navigate(-1)}
            disabled={isSubmitting}
            className="h-8 text-xs px-3"
          >
            Cancel
          </Button>
          <LoadingButton
            type="submit"
            variant="default"
            size="sm"
            loading={isSubmitting}
            disabled={isSubmitting}
            pendingLabel={mode === "add" ? "Saving" : "Saving"}
            className="h-8 text-xs px-3"
          >
            {mode === "add" ? "Save visit" : "Save changes"}
          </LoadingButton>
        </div>
      </form>
    </div>
  );
}

interface ServiceItemEditorProps {
  item: ItemDraft;
  index: number;
  serviceTypes: ServiceTypeRead[];
  currency: string;
  canRemove: boolean;
  onChange: (patch: Partial<ItemDraft>) => void;
  onRemove: () => void;
  children?: ReactNode;
  typeError?: string;
  costError?: string;
}

/** One service of the visit: its type, cost, the type's custom fields and its own notes. */
function ServiceItemEditor({ item, index, serviceTypes, currency, canRemove, onChange, onRemove, typeError, costError, children }: ServiceItemEditorProps) {
  const { data: customFields, isLoading: isLoadingCustomFields } = useCustomFieldsForServiceType(item.serviceTypeId || undefined);
  const id = (name: string) => `${name}-${item.key}`;
  const setValue = (fieldId: string, value: string) => onChange({ values: { ...item.values, [fieldId]: value } });

  return (
    <div className="rounded-lg border border-border bg-card p-5 space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-[1fr_10rem_auto] gap-4 items-end">
        <div className="space-y-1.5">
          <Label htmlFor={id("service_type_id")} className="text-base font-medium text-foreground">
            Service type <span className="text-destructive">*</span>
          </Label>
          <ServiceTypePicker
            id={id("service_type_id")}
            value={item.serviceTypeId}
            serviceTypes={serviceTypes}
            onChange={(value) => onChange({ serviceTypeId: value, values: {} })}
            invalid={!!typeError}
          />
          {typeError && <p className="text-sm text-destructive">{typeError}</p>}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor={id("cost")} className="text-base font-medium text-foreground">
            Cost ({currency})
          </Label>
          <Input
            id={id("cost")}
            type="number"
            placeholder={moneyPlaceholder(currency)}
            value={item.cost}
            onChange={(e) => onChange({ cost: e.target.value })}
            min="0"
            step="0.01"
            aria-invalid={!!costError}
            className={cn("h-8 text-base font-mono bg-background", costError && "border-destructive")}
          />
          {costError && <p className="text-sm text-destructive">{costError}</p>}
        </div>

        {canRemove && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onRemove}
            className="h-8 w-8 text-muted-foreground hover:text-destructive"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span className="sr-only">Remove service {index + 1}</span>
          </Button>
        )}
      </div>

      {children}

      {/* Technician Notes */}
      <div className="space-y-1.5">
        <Label htmlFor={id("notes")} className="text-base font-medium text-foreground">
          Notes & Observations
        </Label>
        <Textarea
          id={id("notes")}
          placeholder="Parts replaced, fluid viscosity, brand used..."
          value={item.notes}
          onChange={(e) => onChange({ notes: e.target.value })}
          className="text-base min-h-[60px] bg-background"
        />
      </div>

      {/* Custom Fields */}
      {isLoadingCustomFields && <Skeleton className="h-8 w-1/2" />}
      {customFields && customFields.length > 0 && (
        <div className="pt-3 border-t border-border space-y-3">
          <p className="text-base font-medium text-foreground">Custom fields</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {customFields.map((field) => (
              <div key={field.id} className="space-y-1">
                <Label htmlFor={id(`custom-${field.id}`)} className="text-xs text-muted-foreground">
                  {field.name} {field.unit && `(${field.unit})`}
                </Label>
                {field.field_type === "boolean" ? (
                  <div className="flex items-center gap-2 pt-1">
                    <Switch
                      id={id(`custom-${field.id}`)}
                      checked={item.values[field.id] === "true"}
                      onCheckedChange={(checked) => setValue(field.id, checked ? "true" : "false")}
                    />
                    <span className="text-xs font-mono text-muted-foreground">{item.values[field.id] === "true" ? "Yes" : "No"}</span>
                  </div>
                ) : (
                  <>
                    <Input
                      id={id(`custom-${field.id}`)}
                      type={field.field_type === "date" ? "date" : field.field_type === "number" ? "number" : "text"}
                      step={field.field_type === "number" ? "any" : undefined}
                      maxLength={field.field_type === "text" ? 500 : undefined}
                      value={item.values[field.id] || ""}
                      onChange={(e) => setValue(field.id, e.target.value)}
                      className="h-8 text-base font-mono bg-background"
                    />
                    {(() => {
                      const value = item.values[field.id] || "";
                      const problem = fieldValueProblem(field.field_type, value);
                      if (!problem) return null;
                      // A value saved before dates were picked (free text) is kept until it is replaced.
                      return (
                        <p className="text-sm text-foreground-secondary">
                          {field.field_type === "date" ? `Saved as “${value}”. Pick a date to replace it` : problem}
                        </p>
                      );
                    })()}
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
