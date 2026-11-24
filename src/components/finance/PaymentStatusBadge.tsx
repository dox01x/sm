"use client";

import React from "react";
import { Badge } from "@/components/ui/badge";
import { PaymentStatus } from "@/lib/payment/types";
import { getStatusDetails } from "@/lib/payment/state-machine";
import {
  CheckCircle2,
  AlertCircle,
  Clock,
  RotateCcw,
  Ban,
  ShieldAlert,
  Loader2,
} from "lucide-react";

interface PaymentStatusBadgeProps {
  status: PaymentStatus | string;
  showIcon?: boolean;
  className?: string;
}

export function PaymentStatusBadge({
  status,
  showIcon = true,
  className = "",
}: PaymentStatusBadgeProps) {
  const normalizedStatus = (status || "CREATED").toUpperCase() as PaymentStatus;
  const details = getStatusDetails(normalizedStatus);

  const getIcon = () => {
    switch (normalizedStatus) {
      case "SUCCESS":
        return <CheckCircle2 className="w-3.5 h-3.5 mr-1 text-[var(--success)]" />;
      case "PENDING":
      case "PROCESSING":
      case "INITIATED":
        return <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin text-[var(--warning)]" />;
      case "VERIFICATION_REQUIRED":
        return <AlertCircle className="w-3.5 h-3.5 mr-1 text-[var(--warning)]" />;
      case "FAILED":
        return <Ban className="w-3.5 h-3.5 mr-1 text-[var(--danger)]" />;
      case "CANCELLED":
      case "EXPIRED":
        return <Clock className="w-3.5 h-3.5 mr-1 text-text-muted" />;
      case "REFUND_PENDING":
      case "PARTIALLY_REFUNDED":
      case "REFUNDED":
        return <RotateCcw className="w-3.5 h-3.5 mr-1 text-[var(--info)]" />;
      default:
        return <ShieldAlert className="w-3.5 h-3.5 mr-1 text-text-muted" />;
    }
  };

  const getStyleClass = () => {
    switch (normalizedStatus) {
      case "SUCCESS":
        return "bg-[var(--success-bg)] text-[var(--success-text)] border-[var(--success-border)]";
      case "PENDING":
      case "PROCESSING":
      case "INITIATED":
        return "bg-[var(--warning-bg)] text-[var(--warning-text)] border-[var(--warning-border)]";
      case "VERIFICATION_REQUIRED":
        return "bg-[var(--warning-bg)] text-[var(--warning-text)] border-[var(--warning-border)]";
      case "FAILED":
        return "bg-[var(--danger-bg)] text-[var(--danger-text)] border-[var(--danger-border)]";
      case "CANCELLED":
      case "EXPIRED":
        return "bg-[var(--neutral-bg)] text-[var(--neutral-text)] border-[var(--neutral-border)]";
      case "REFUND_PENDING":
      case "PARTIALLY_REFUNDED":
      case "REFUNDED":
        return "bg-[var(--info-bg)] text-[var(--info-text)] border-[var(--info-border)]";
      default:
        return "bg-[var(--neutral-bg)] text-[var(--neutral-text)] border-[var(--neutral-border)]";
    }
  };

  return (
    <Badge variant="outline" className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium transition-colors ${getStyleClass()} ${className}`} title={`${details.labelEn}: ${details.userMessageBn}`} >
      {showIcon && getIcon()}
      <span>{details.labelEn}</span>
    </Badge>
  );
}

export default PaymentStatusBadge;
