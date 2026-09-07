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
        return <CheckCircle2 className="w-3.5 h-3.5 mr-1 text-success" />;
      case "PENDING":
      case "PROCESSING":
      case "INITIATED":
        return <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin text-warning" />;
      case "VERIFICATION_REQUIRED":
        return <AlertCircle className="w-3.5 h-3.5 mr-1 text-warning" />;
      case "FAILED":
        return <Ban className="w-3.5 h-3.5 mr-1 text-destructive" />;
      case "CANCELLED":
      case "EXPIRED":
        return <Clock className="w-3.5 h-3.5 mr-1 text-muted-foreground" />;
      case "REFUND_PENDING":
      case "PARTIALLY_REFUNDED":
      case "REFUNDED":
        return <RotateCcw className="w-3.5 h-3.5 mr-1 text-info" />;
      default:
        return <ShieldAlert className="w-3.5 h-3.5 mr-1 text-muted-foreground" />;
    }
  };

  const getStyleClass = () => {
    switch (normalizedStatus) {
      case "SUCCESS":
        return "bg-success-soft text-success border-success/30";
      case "PENDING":
      case "PROCESSING":
      case "INITIATED":
        return "bg-warning-soft text-warning border-warning/30";
      case "VERIFICATION_REQUIRED":
        return "bg-warning-soft text-warning border-warning/30";
      case "FAILED":
        return "bg-error-soft text-destructive border-destructive/30";
      case "CANCELLED":
      case "EXPIRED":
        return "bg-muted text-text-muted border-border";
      case "REFUND_PENDING":
      case "PARTIALLY_REFUNDED":
      case "REFUNDED":
        return "bg-info-soft text-info border-info/30";
      default:
        return "bg-secondary-soft text-secondary border-secondary/30";
    }
  };

  return (
    <Badge
      variant="outline"
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium transition-colors ${getStyleClass()} ${className}`}
      title={`${details.labelEn}: ${details.userMessageBn}`}
    >
      {showIcon && getIcon()}
      <span>{details.labelEn}</span>
    </Badge>
  );
}

export default PaymentStatusBadge;
