"use client";

import { useState, useMemo, useCallback } from "react";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  COUNTRIES,
  DIVISIONS,
  DISTRICTS,
  UPAZILAS,
  StructuredAddress,
  formatStructuredAddress,
  parseAddressString,
} from "@/lib/geo-data";
import { MapPin, Globe, Compass } from "lucide-react";

export interface AddressPickerProps {
  value?: string;
  defaultValue?: string;
  onChange?: (formattedAddress: string, structured: StructuredAddress) => void;
  name?: string;
  idPrefix?: string;
  label?: string;
  required?: boolean;
  className?: string;
  compact?: boolean;
}

export function AddressPicker({
  value,
  defaultValue,
  onChange,
  name = "address",
  idPrefix = "addr",
  label = "Residential Address",
  required = false,
  className = "",
  compact = false,
}: AddressPickerProps) {
  const initialAddress = useMemo(() => {
    return parseAddressString(value ?? defaultValue ?? "");
  }, [value, defaultValue]);

  const [address, setAddress] = useState<StructuredAddress>(initialAddress);
  const [prevValue, setPrevValue] = useState(value);

  if (value !== undefined && value !== prevValue) {
    setPrevValue(value);
    setAddress(parseAddressString(value));
  }

  const country = address.country || "Bangladesh";
  const isBd = country === "Bangladesh";

  // Filter districts based on selected division
  const availableDistricts = useMemo(() => {
    if (!address.division) return DISTRICTS;
    const div = DIVISIONS.find((d) => d.name.toLowerCase() === address.division?.toLowerCase());
    if (!div) return DISTRICTS;
    return DISTRICTS.filter((d) => d.divisionId === div.id);
  }, [address.division]);

  // Filter upazilas based on selected district
  const availableUpazilas = useMemo(() => {
    if (!address.district) return [];
    const dist = DISTRICTS.find((d) => d.name.toLowerCase() === address.district?.toLowerCase());
    if (!dist) return [];
    return UPAZILAS.filter((u) => u.districtId === dist.id);
  }, [address.district]);

  // Update address and inform parent
  const updateAddress = useCallback(
    (updater: (prev: StructuredAddress) => StructuredAddress) => {
      setAddress((prev) => {
        const next = updater(prev);
        const formatted = formatStructuredAddress(next);
        onChange?.(formatted, next);
        return next;
      });
    },
    [onChange]
  );

  const handleCountryChange = (newCountry: string) => {
    updateAddress((prev) => ({
      ...prev,
      country: newCountry,
      division: newCountry === "Bangladesh" ? prev.division : "",
      district: newCountry === "Bangladesh" ? prev.district : "",
      upazila: newCountry === "Bangladesh" ? prev.upazila : "",
    }));
  };

  const handleDivisionChange = (newDivision: string) => {
    const divVal = newDivision === "_none" ? "" : newDivision;
    updateAddress((prev) => {
      let newDistrict = prev.district;
      let newUpazila = prev.upazila;
      if (divVal) {
        const divItem = DIVISIONS.find((d) => d.name === divVal);
        const currentDist = DISTRICTS.find((d) => d.name === prev.district);
        if (divItem && currentDist && currentDist.divisionId !== divItem.id) {
          newDistrict = "";
          newUpazila = "";
        }
      }
      return {
        ...prev,
        division: divVal,
        district: newDistrict,
        upazila: newUpazila,
      };
    });
  };

  const handleDistrictChange = (newDistrict: string) => {
    const distVal = newDistrict === "_none" ? "" : newDistrict;
    updateAddress((prev) => {
      let newDivision = prev.division;
      if (distVal) {
        const distItem = DISTRICTS.find((d) => d.name === distVal);
        if (distItem) {
          const divItem = DIVISIONS.find((d) => d.id === distItem.divisionId);
          if (divItem) newDivision = divItem.name;
        }
      }
      return {
        ...prev,
        district: distVal,
        division: newDivision,
        upazila: "",
      };
    });
  };

  const handleUpazilaChange = (newUpazila: string) => {
    const upzVal = newUpazila === "_none" ? "" : newUpazila;
    updateAddress((prev) => ({
      ...prev,
      upazila: upzVal,
    }));
  };

  const formattedAddress = formatStructuredAddress(address);

  return (
    <div className={`space-y-3 rounded-2xl border border-border/70 bg-card p-3.5 sm:p-4 shadow-xs ${className}`}>
      {/* Header / Label */}
      <div className="flex items-center justify-between gap-2 border-b border-border/40 pb-2">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <MapPin size={15} strokeWidth={2} />
          </div>
          <div>
            <Label className="text-xs font-bold text-foreground">
              {label} {required && <span className="text-destructive">*</span>}
            </Label>
            <p className="text-[10px] text-muted-foreground">Select address details from dropdowns</p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 rounded-md bg-muted/60 px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
          <Globe size={11} /> {country}
        </span>
      </div>

      {/* Hidden input for server actions / standard form submission */}
      <input type="hidden" name={name} value={formattedAddress} />

      {/* Row 1: Country & Division */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor={`${idPrefix}-country`} className="text-[11px] font-medium text-muted-foreground">
            Country
          </Label>
          <Select value={country} onValueChange={handleCountryChange}>
            <SelectTrigger id={`${idPrefix}-country`} className="h-8.5 bg-background text-xs">
              <SelectValue placeholder="Select Country" />
            </SelectTrigger>
            <SelectContent className="max-h-56">
              {COUNTRIES.map((c) => (
                <SelectItem key={c} value={c} className="text-xs">
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {isBd ? (
          <div className="space-y-1">
            <Label htmlFor={`${idPrefix}-division`} className="text-[11px] font-medium text-muted-foreground">
              Division
            </Label>
            <Select value={address.division || "_none"} onValueChange={handleDivisionChange}>
              <SelectTrigger id={`${idPrefix}-division`} className="h-8.5 bg-background text-xs">
                <SelectValue placeholder="Select Division" />
              </SelectTrigger>
              <SelectContent className="max-h-56">
                <SelectItem value="_none" className="text-xs text-muted-foreground">
                  -- Select Division --
                </SelectItem>
                {DIVISIONS.map((d) => (
                  <SelectItem key={d.id} value={d.name} className="text-xs">
                    {d.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : (
          <div className="space-y-1">
            <Label htmlFor={`${idPrefix}-state`} className="text-[11px] font-medium text-muted-foreground">
              State / Province / Region
            </Label>
            <Input
              id={`${idPrefix}-state`}
              placeholder="State or Province"
              value={address.stateProvince || ""}
              onChange={(e) => updateAddress((p) => ({ ...p, stateProvince: e.target.value }))}
              className="h-8.5 bg-background text-xs"
            />
          </div>
        )}
      </div>

      {/* Row 2: District & Upazila */}
      {isBd ? (
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor={`${idPrefix}-district`} className="text-[11px] font-medium text-muted-foreground">
              District
            </Label>
            <Select value={address.district || "_none"} onValueChange={handleDistrictChange}>
              <SelectTrigger id={`${idPrefix}-district`} className="h-8.5 bg-background text-xs">
                <SelectValue placeholder="Select District" />
              </SelectTrigger>
              <SelectContent className="max-h-56">
                <SelectItem value="_none" className="text-xs text-muted-foreground">
                  -- Select District --
                </SelectItem>
                {availableDistricts.map((d) => (
                  <SelectItem key={d.id} value={d.name} className="text-xs">
                    {d.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label htmlFor={`${idPrefix}-upazila`} className="text-[11px] font-medium text-muted-foreground">
              Upazila / Thana
            </Label>
            {availableUpazilas.length > 0 ? (
              <Select value={address.upazila || "_none"} onValueChange={handleUpazilaChange}>
                <SelectTrigger id={`${idPrefix}-upazila`} className="h-8.5 bg-background text-xs">
                  <SelectValue placeholder="Select Upazila / Thana" />
                </SelectTrigger>
                <SelectContent className="max-h-56">
                  <SelectItem value="_none" className="text-xs text-muted-foreground">
                    -- Select Upazila / Thana --
                  </SelectItem>
                  {availableUpazilas.map((u) => (
                    <SelectItem key={u.id} value={u.name} className="text-xs">
                      {u.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <Input
                id={`${idPrefix}-upazila-manual`}
                placeholder={address.district ? "Enter Upazila / Thana name" : "Select District first"}
                value={address.upazila || ""}
                onChange={(e) => updateAddress((p) => ({ ...p, upazila: e.target.value }))}
                className="h-8.5 bg-background text-xs"
              />
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor={`${idPrefix}-city`} className="text-[11px] font-medium text-muted-foreground">
              City
            </Label>
            <Input
              id={`${idPrefix}-city`}
              placeholder="City name"
              value={address.city || ""}
              onChange={(e) => updateAddress((p) => ({ ...p, city: e.target.value }))}
              className="h-8.5 bg-background text-xs"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${idPrefix}-postal`} className="text-[11px] font-medium text-muted-foreground">
              Postal Code / ZIP
            </Label>
            <Input
              id={`${idPrefix}-postal`}
              placeholder="Postal code"
              value={address.postalCode || ""}
              onChange={(e) => updateAddress((p) => ({ ...p, postalCode: e.target.value }))}
              className="h-8.5 bg-background text-xs"
            />
          </div>
        </div>
      )}

      {/* Row 3: Post Office & Village / Street */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        {isBd && (
          <div className="space-y-1 sm:col-span-1">
            <Label htmlFor={`${idPrefix}-postoffice`} className="text-[11px] font-medium text-muted-foreground">
              Post Office / ZIP
            </Label>
            <Input
              id={`${idPrefix}-postoffice`}
              placeholder="e.g. 1205"
              value={address.postOffice || ""}
              onChange={(e) => updateAddress((p) => ({ ...p, postOffice: e.target.value }))}
              className="h-8.5 bg-background text-xs"
            />
          </div>
        )}

        <div className={`space-y-1 ${isBd ? "sm:col-span-2" : "sm:col-span-3"}`}>
          <Label htmlFor={`${idPrefix}-village`} className="text-[11px] font-medium text-muted-foreground">
            Village / Street / House / Area
          </Label>
          <Input
            id={`${idPrefix}-village`}
            placeholder="e.g. House 12, Road 4, Sector 3"
            value={address.villageRoad || ""}
            onChange={(e) => updateAddress((p) => ({ ...p, villageRoad: e.target.value }))}
            className="h-8.5 bg-background text-xs"
          />
        </div>
      </div>

      {/* Live Preview Pill */}
      {formattedAddress && !compact && (
        <div className="flex items-start gap-2 rounded-xl bg-muted/40 p-2.5 border border-border/50 text-xs">
          <Compass className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Formatted Address Preview:
            </p>
            <p className="mt-0.5 text-xs font-medium text-foreground leading-relaxed break-words">
              {formattedAddress}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
