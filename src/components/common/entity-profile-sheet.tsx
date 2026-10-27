'use client';

import React from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Pencil, Trash2, User } from 'lucide-react';

export interface EntityProfileHeaderProps {
  title: string;
  subtitle?: string;
  badgeText?: string;
  badgeVariant?: 'default' | 'secondary' | 'outline' | 'destructive';
  avatarUrl?: string | null;
  avatarFallbackText?: string;
  onRequestEdit?: () => void;
  onRequestDelete?: () => void;
  extraActions?: React.ReactNode;
}

export function EntityProfileHeader({
  title,
  subtitle,
  badgeText,
  badgeVariant = 'secondary',
  avatarUrl,
  avatarFallbackText,
  onRequestEdit,
  onRequestDelete,
  extraActions,
}: EntityProfileHeaderProps) {
  return (
    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-border/70">
      <div className="flex items-center gap-3.5">
        <div className="relative w-12 h-12 rounded-full overflow-hidden bg-muted flex items-center justify-center border border-border shrink-0">
          {avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={avatarUrl} alt={title} className="w-full h-full object-cover" />
          ) : avatarFallbackText ? (
            <span className="text-sm font-bold text-foreground font-mono">
              {avatarFallbackText.slice(0, 2).toUpperCase()}
            </span>
          ) : (
            <User className="w-6 h-6 text-muted-foreground" />
          )}
        </div>

        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-base font-bold text-foreground leading-tight">{title}</h2>
            {badgeText && (
              <Badge variant={badgeVariant} className="text-[11px] font-semibold px-2 py-0">
                {badgeText}
              </Badge>
            )}
          </div>
          {subtitle && (
            <p className="text-xs text-muted-foreground mt-0.5 font-medium">{subtitle}</p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 self-end sm:self-center">
        {extraActions}
        {onRequestEdit && (
          <Button
            size="sm"
            variant="outline"
            className="h-8 text-xs font-medium rounded-md gap-1.5"
            onClick={onRequestEdit}
          >
            <Pencil className="w-3.5 h-3.5" />
            Edit
          </Button>
        )}
        {onRequestDelete && (
          <Button
            size="sm"
            variant="outline"
            className="h-8 text-xs font-medium rounded-md gap-1.5 text-destructive hover:bg-destructive/10 hover:text-destructive"
            onClick={onRequestDelete}
          >
            <Trash2 className="w-3.5 h-3.5" />
            Delete
          </Button>
        )}
      </div>
    </div>
  );
}

export interface EntityProfileSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  header: EntityProfileHeaderProps;
  children: React.ReactNode;
  maxWidthClassName?: string;
}

export function EntityProfileSheet({
  open,
  onOpenChange,
  header,
  children,
  maxWidthClassName = 'max-w-4xl',
}: EntityProfileSheetProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={`${maxWidthClassName} max-h-[90vh] overflow-y-auto p-6 gap-5`}>
        <DialogHeader className="sr-only">
          <DialogTitle>{header.title}</DialogTitle>
          <DialogDescription>{header.subtitle || 'Profile details'}</DialogDescription>
        </DialogHeader>

        <EntityProfileHeader {...header} />

        <div className="pt-1">{children}</div>
      </DialogContent>
    </Dialog>
  );
}
