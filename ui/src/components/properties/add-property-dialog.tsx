"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useCreateProperty } from "@/hooks/queries/use-properties";
import { apiErrorMessage } from "@/lib/mutation-errors";
import type { PropertyType } from "@/types/property.types";
import { Check, ChevronRight, Home, MapPin, Save } from "lucide-react";

interface AddPropertyDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ownerId: string;
  organizationId: string;
}

type Step = 1 | 2 | 3;

interface FormData {
  name: string;
  address: string;
  city: string;
  county: string;
  property_type: PropertyType | "";
  rooms: string;
  bathrooms: string;
  max_guests: string;
  floor_area: string;
}

const PROPERTY_TYPES: PropertyType[] = ["Apartament", "Vilă", "Cameră"];

const PROPERTY_TYPE_KEY: Record<PropertyType, string> = {
  Apartament: "property.propertyType.apartment",
  Vilă: "property.propertyType.villa",
  Cameră: "property.propertyType.room",
};

const initialForm: FormData = {
  name: "",
  address: "",
  city: "",
  county: "",
  property_type: "",
  rooms: "",
  bathrooms: "",
  max_guests: "",
  floor_area: "",
};

export function AddPropertyDialog({
  open,
  onOpenChange,
  ownerId,
  organizationId,
}: AddPropertyDialogProps) {
  const { t } = useTranslation();
  const [step, setStep] = useState<Step>(1);
  const [form, setForm] = useState<FormData>(initialForm);
  const [saved, setSaved] = useState(false);
  const createProperty = useCreateProperty();
  // The success state closes the dialog after a short pause; cleared on close/unmount
  // so a stale timer never closes (and wipes) a reopened dialog.
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearCloseTimer = () => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = null;
  };
  useEffect(() => clearCloseTimer, []);

  const STEPS = [
    { num: 1 as const, label: t("property.wizard.step1") },
    { num: 2 as const, label: t("property.wizard.step2") },
    { num: 3 as const, label: t("property.wizard.step3") },
  ];

  const updateField = <K extends keyof FormData>(field: K, value: FormData[K]) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const canProceed = () => {
    if (step === 1) {
      return (
        form.name.trim() &&
        form.address.trim() &&
        form.city.trim() &&
        form.county.trim() &&
        form.property_type
      );
    }
    if (step === 2) {
      return (
        form.rooms.trim() &&
        form.bathrooms.trim() &&
        form.max_guests.trim() &&
        form.floor_area.trim()
      );
    }
    return true;
  };

  const handleNext = () => {
    if (step < 3) setStep((s) => (s + 1) as Step);
  };

  const handleBack = () => {
    if (step > 1) setStep((s) => (s - 1) as Step);
  };

  const handleSave = () => {
    if (!form.property_type || createProperty.isPending) return;
    createProperty.mutate(
      {
        name: form.name,
        address: form.address,
        city: form.city,
        county: form.county,
        owner_id: ownerId,
        organization_id: organizationId,
        property_type: form.property_type,
        rooms: Number(form.rooms) || 0,
        bathrooms: Number(form.bathrooms) || 0,
        max_guests: Number(form.max_guests) || 0,
        floor_area: Number(form.floor_area) || 0,
      },
      {
        onSuccess: () => {
          setSaved(true);
          clearCloseTimer();
          closeTimerRef.current = setTimeout(() => {
            closeTimerRef.current = null;
            setSaved(false);
            setForm(initialForm);
            setStep(1);
            onOpenChange(false);
          }, 1200);
        },
        onError: (err) =>
          toast.error(t("property.wizard.saveFailed"), {
            description: apiErrorMessage(err, t),
          }),
      },
    );
  };

  const handleOpenChange = (value: boolean) => {
    if (!value) {
      clearCloseTimer();
      setStep(1);
      setForm(initialForm);
      setSaved(false);
    }
    onOpenChange(value);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Home className="h-5 w-5 text-primary" />
            {t("property.wizard.dialogTitle")}
          </DialogTitle>
        </DialogHeader>

        {/* Step indicator */}
        <div className="flex items-center justify-between px-2 py-3">
          {STEPS.map((s, idx) => (
            <div key={s.num} className="flex items-center gap-2">
              <div
                className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-semibold transition-colors ${
                  step === s.num
                    ? "bg-primary text-primary-foreground"
                    : step > s.num
                      ? "bg-primary/20 text-primary"
                      : "bg-muted text-muted-foreground"
                }`}
              >
                {step > s.num ? <Check className="h-4 w-4" /> : s.num}
              </div>
              <span
                className={`hidden text-sm font-medium sm:inline ${
                  step === s.num ? "text-foreground" : "text-muted-foreground"
                }`}
              >
                {s.label}
              </span>
              {idx < STEPS.length - 1 && (
                <ChevronRight className="mx-1 h-4 w-4 text-muted-foreground" />
              )}
            </div>
          ))}
        </div>

        <div className="min-h-[280px]">
          {step === 1 && (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="prop-name">{t("property.wizard.nameLabel")}</Label>
                <Input
                  id="prop-name"
                  placeholder={t("property.wizard.namePlaceholder")}
                  value={form.name}
                  onChange={(e) => updateField("name", e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="prop-address">{t("property.wizard.addressLabel")}</Label>
                <div className="relative">
                  <MapPin className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="prop-address"
                    placeholder={t("property.wizard.addressPlaceholder")}
                    className="pl-9"
                    value={form.address}
                    onChange={(e) => updateField("address", e.target.value)}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="prop-city">{t("property.wizard.cityLabel")}</Label>
                  <Input
                    id="prop-city"
                    placeholder={t("property.wizard.cityPlaceholder")}
                    value={form.city}
                    onChange={(e) => updateField("city", e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="prop-county">{t("property.wizard.countyLabel")}</Label>
                  <Input
                    id="prop-county"
                    placeholder={t("property.wizard.countyPlaceholder")}
                    value={form.county}
                    onChange={(e) => updateField("county", e.target.value)}
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="prop-type">{t("property.wizard.typeLabel")}</Label>
                <Select
                  value={form.property_type}
                  onValueChange={(v) => updateField("property_type", v as PropertyType)}
                >
                  <SelectTrigger id="prop-type">
                    <SelectValue placeholder={t("property.wizard.typePlaceholder")} />
                  </SelectTrigger>
                  <SelectContent>
                    {PROPERTY_TYPES.map((tp) => (
                      <SelectItem key={tp} value={tp}>
                        {t(PROPERTY_TYPE_KEY[tp])}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="prop-rooms">{t("property.wizard.roomsLabel")}</Label>
                  <Input
                    id="prop-rooms"
                    type="number"
                    min={1}
                    placeholder="3"
                    value={form.rooms}
                    onChange={(e) => updateField("rooms", e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="prop-bathrooms">{t("property.wizard.bathroomsLabel")}</Label>
                  <Input
                    id="prop-bathrooms"
                    type="number"
                    min={1}
                    placeholder="2"
                    value={form.bathrooms}
                    onChange={(e) => updateField("bathrooms", e.target.value)}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="prop-guests">{t("property.wizard.guestsLabel")}</Label>
                  <Input
                    id="prop-guests"
                    type="number"
                    min={1}
                    placeholder="6"
                    value={form.max_guests}
                    onChange={(e) => updateField("max_guests", e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="prop-area">{t("property.wizard.areaLabel")}</Label>
                  <Input
                    id="prop-area"
                    type="number"
                    min={1}
                    placeholder="85"
                    value={form.floor_area}
                    onChange={(e) => updateField("floor_area", e.target.value)}
                  />
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <h3 className="text-sm font-medium text-muted-foreground">
                {t("property.wizard.summaryTitle")}
              </h3>
              <div className="rounded-lg border bg-muted/40 p-4 space-y-3">
                <SummaryRow label={t("property.wizard.summary.name")} value={form.name} />
                <SummaryRow label={t("property.wizard.summary.address")} value={form.address} />
                <SummaryRow label={t("property.wizard.summary.city")} value={form.city} />
                <SummaryRow label={t("property.wizard.summary.county")} value={form.county} />
                <SummaryRow
                  label={t("property.wizard.summary.type")}
                  value={form.property_type ? t(PROPERTY_TYPE_KEY[form.property_type]) : ""}
                />
                <SummaryRow label={t("property.wizard.summary.rooms")} value={form.rooms} />
                <SummaryRow label={t("property.wizard.summary.bathrooms")} value={form.bathrooms} />
                <SummaryRow label={t("property.wizard.summary.guests")} value={form.max_guests} />
                <SummaryRow
                  label={t("property.wizard.summary.area")}
                  value={form.floor_area ? `${form.floor_area} m²` : ""}
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer buttons */}
        <div className="flex items-center justify-between pt-2">
          <Button variant="outline" onClick={handleBack} disabled={step === 1}>
            {t("common.back")}
          </Button>

          {step < 3 ? (
            <Button onClick={handleNext} disabled={!canProceed()}>
              {t("common.continue")}
              <ChevronRight className="ml-1 h-4 w-4" />
            </Button>
          ) : (
            <Button
              onClick={handleSave}
              disabled={saved || createProperty.isPending}
              className="gap-2"
            >
              {saved ? (
                <>
                  <Check className="h-4 w-4" />
                  {t("common.saved")}
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" />
                  {t("property.wizard.save")}
                </>
              )}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium text-foreground">
        {value || <span className="text-muted-foreground italic">—</span>}
      </span>
    </div>
  );
}
