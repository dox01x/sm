"use client";

import { UserCheck } from "lucide-react";
import {
  Drawer,
  DrawerBody,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { INSTITUTION_DEFAULTS } from "@/config/terminology";
import { sanitizeInstitutionalPhone } from "@/lib/utils";
import type { PortalSchoolInfo, PortalStudent } from "@/lib/portal/types";

interface PortalProfileDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  student: PortalStudent;
  schoolInfo?: PortalSchoolInfo;
}

/**
 * Slide-over registration details drawer replacing the older centered modal.
 */
export function PortalProfileDrawer({
  open,
  onOpenChange,
  student,
  schoolInfo,
}: PortalProfileDrawerProps) {
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent side="right" size="md">
        <DrawerHeader>
          <DrawerTitle className="flex items-center gap-2">
            <UserCheck className="size-5 text-primary" strokeWidth={1.75} />
            Official Registration Record
          </DrawerTitle>
          <DrawerDescription>
            Institutional student record verified on the school register.
          </DrawerDescription>
        </DrawerHeader>

        <DrawerBody className="space-y-5 text-xs">
          <div className="space-y-1.5">
            <span className="font-mono font-semibold text-primary block text-[11px] uppercase tracking-wider">
              Academic &amp; Student Profile
            </span>
            <div className="grid grid-cols-2 gap-3 p-3.5 rounded-lg bg-surface-sunken/60 border border-border">
              <div>
                <span className="text-text-muted block text-[11px]">Full Name</span>
                <span className="font-semibold text-foreground block mt-0.5">
                  {student.name}
                </span>
              </div>
              <div>
                <span className="text-text-muted block text-[11px]">
                  Student ID
                </span>
                <span className="font-semibold text-foreground font-mono block mt-0.5">
                  {student.student_id || student.roll} (Roll: {student.roll})
                </span>
              </div>
              <div>
                <span className="text-text-muted block text-[11px]">
                  Class &amp; Section
                </span>
                <span className="font-semibold text-foreground block mt-0.5">
                  {student.classes?.name || "—"} ({student.sections?.name || "General"})
                </span>
              </div>
              <div>
                <span className="text-text-muted block text-[11px]">Blood Group</span>
                <span className="font-semibold text-[var(--danger-text)] block mt-0.5">
                  {student.blood_group || "N/A"}
                </span>
              </div>
              <div>
                <span className="text-text-muted block text-[11px]">Date of Birth</span>
                <span className="font-semibold text-foreground font-mono block mt-0.5">
                  {student.date_of_birth || "N/A"}
                </span>
              </div>
              <div>
                <span className="text-text-muted block text-[11px]">
                  Residence Status
                </span>
                <span className="font-semibold text-foreground capitalize block mt-0.5">
                  {student.residence_type
                    ? student.residence_type.replace("_", " ")
                    : "Day Scholar"}
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="font-mono font-semibold text-primary block text-[11px] uppercase tracking-wider">
              Guardian &amp; Family Contacts
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-lg bg-surface-sunken/60 border border-border">
              <div>
                <span className="text-text-muted block text-[11px]">
                  Father&apos;s Name
                </span>
                <span className="font-semibold text-foreground block mt-0.5">
                  {student.father_name || "N/A"}
                </span>
              </div>
              <div>
                <span className="text-text-muted block text-[11px]">
                  Mother&apos;s Name
                </span>
                <span className="font-semibold text-foreground block mt-0.5">
                  {student.mother_name || "N/A"}
                </span>
              </div>
              <div>
                <span className="text-text-muted block text-[11px]">
                  Registered Phone
                </span>
                <span className="font-semibold text-foreground font-mono block mt-0.5">
                  {student.phone || "N/A"}
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="font-mono font-semibold text-primary block text-[11px] uppercase tracking-wider">
              Address Records
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-lg bg-surface-sunken/60 border border-border">
              <div>
                <span className="text-text-muted block text-[11px]">
                  Present Address
                </span>
                <span className="font-medium text-foreground block mt-0.5">
                  {student.present_address || "On file with office"}
                </span>
              </div>
              <div>
                <span className="text-text-muted block text-[11px]">
                  Permanent Address
                </span>
                <span className="font-medium text-foreground block mt-0.5">
                  {student.permanent_address || "On file with office"}
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="font-mono font-semibold text-primary block text-[11px] uppercase tracking-wider">
              Transport &amp; Logistics
            </span>
            <div className="p-3.5 rounded-lg bg-surface-sunken/60 border border-border flex flex-wrap gap-4">
              <div>
                <span className="text-text-muted block text-[11px]">
                  Transport Status
                </span>
                <span className="font-semibold text-foreground block mt-0.5">
                  {student.uses_transport
                    ? "Enrolled in School Bus"
                    : "No Transport"}
                </span>
              </div>
              {student.transport_route && (
                <div>
                  <span className="text-text-muted block text-[11px]">Route</span>
                  <span className="font-semibold text-foreground block mt-0.5">
                    {student.transport_route}
                  </span>
                </div>
              )}
              {student.pickup_point && (
                <div>
                  <span className="text-text-muted block text-[11px]">
                    Pickup Point
                  </span>
                  <span className="font-semibold text-foreground block mt-0.5">
                    {student.pickup_point}
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="p-3.5 rounded-lg bg-surface-sunken border border-border space-y-1">
            <span className="font-semibold text-foreground block">
              {schoolInfo?.name?.trim() || INSTITUTION_DEFAULTS.name}
            </span>
            <p className="text-text-secondary">
              {schoolInfo?.address?.trim() || INSTITUTION_DEFAULTS.address}
            </p>
            {sanitizeInstitutionalPhone(schoolInfo?.phone) && (
              <p className="text-text-secondary">
                Helpline:{" "}
                <strong className="text-foreground font-mono">
                  {sanitizeInstitutionalPhone(schoolInfo?.phone)}
                </strong>
              </p>
            )}
          </div>
        </DrawerBody>
      </DrawerContent>
    </Drawer>
  );
}
