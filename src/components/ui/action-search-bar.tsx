"use client";

import React, {
  useState,
  useEffect,
  useMemo,
  useRef,
  useCallback,
} from "react";
import { Input } from "@/components/ui/input";
import { m, AnimatePresence, useReducedMotion } from "framer-motion";
import { Search, Loader2, X, CornerDownLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { DURATIONS, EASE_SOFT } from "@/components/motion/tokens";

function useDebounce<T>(value: T, delay: number = 200): T {
  const [debouncedValue, setDebouncedValue] = useState<T>(value);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedValue(value);
    }, delay);

    return () => {
      clearTimeout(timer);
    };
  }, [value, delay]);

  return debouncedValue;
}

export interface Action {
  id: string;
  label: string;
  icon: React.ReactNode;
  description?: string;
  short?: string;
  end?: string;
  group?: string;
  onClick?: () => void;
}

const EMPTY_ACTIONS: Action[] = [];

export interface ActionSearchBarProps {
  actions?: Action[];
  placeholder?: string;
  label?: string;
  onSelect?: (action: Action) => void;
  className?: string;
  query?: string;
  onQueryChange?: (query: string) => void;
  loading?: boolean;
  embedded?: boolean;
  autoFocus?: boolean;
  onClose?: () => void;
  activeIndex?: number;
  onActiveIndexChange?: (index: number) => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  emptyMessage?: string;
  groupByCategory?: boolean;
  disableClientFilter?: boolean;
}

function ActionSearchBar({
  actions = EMPTY_ACTIONS,
  placeholder = "Search...",
  label = "Search Commands",
  onSelect,
  className,
  query: controlledQuery,
  onQueryChange,
  loading = false,
  embedded = false,
  autoFocus = false,
  onClose,
  activeIndex: controlledActiveIndex,
  onActiveIndexChange,
  onKeyDown: customKeyDown,
  emptyMessage = "No matching results",
  groupByCategory = true,
  disableClientFilter = false,
}: ActionSearchBarProps) {
  const prefersReducedMotion = useReducedMotion();
  const reactId = React.useId();
  const isControlled = controlledQuery !== undefined;
  const [internalQuery, setInternalQuery] = useState("");
  const activeQuery = isControlled ? controlledQuery : internalQuery;

  const [isFocused, setIsFocused] = useState(embedded);
  const [selectedAction, setSelectedAction] = useState<Action | null>(null);
  const [internalActiveIndex, setInternalActiveIndex] = useState(0);

  const activeIndex =
    controlledActiveIndex !== undefined
      ? controlledActiveIndex
      : internalActiveIndex;
  const setActiveIndex = onActiveIndexChange || setInternalActiveIndex;

  const debouncedQuery = useDebounce(activeQuery, isControlled ? 0 : 200);
  const listRef = useRef<HTMLDivElement>(null);

  const filteredActions = useMemo<Action[]>(() => {
    if (disableClientFilter || !debouncedQuery) {
      return actions;
    }

    const normalizedQuery = debouncedQuery.toLowerCase().trim();
    return actions.filter((action) => {
      const searchableText =
        `${action.label} ${action.description || ""} ${action.end || ""} ${action.group || ""}`.toLowerCase();
      return searchableText.includes(normalizedQuery);
    });
  }, [actions, debouncedQuery, disableClientFilter]);

  const groupedActions = useMemo(() => {
    if (!groupByCategory) {
      return [{ group: "Actions", items: filteredActions }];
    }

    const map = new Map<string, Action[]>();
    for (const action of filteredActions) {
      const groupName = action.group || "Actions";
      if (!map.has(groupName)) {
        map.set(groupName, []);
      }
      map.get(groupName)!.push(action);
    }

    return Array.from(map.entries()).map(([group, items]) => ({
      group,
      items,
    }));
  }, [filteredActions, groupByCategory]);

  const safeActiveIndex =
    filteredActions.length === 0
      ? 0
      : Math.min(activeIndex, filteredActions.length - 1);

  const listboxId = embedded
    ? "command-palette-listbox"
    : `command-palette-listbox-${reactId}`;
  const isOpen = embedded ? true : isFocused && !selectedAction;
  const getOptionId = (index: number) => `${listboxId}-option-${index}`;
  const activeOptionId =
    isOpen && filteredActions.length > 0
      ? getOptionId(safeActiveIndex)
      : undefined;

  useEffect(() => {
    const activeEl = listRef.current?.querySelector<HTMLElement>(
      '[data-active="true"]'
    );
    activeEl?.scrollIntoView({ block: "nearest" });
  }, [safeActiveIndex]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setActiveIndex(0);
    if (isControlled) {
      onQueryChange?.(val);
    } else {
      setInternalQuery(val);
    }
  };

  const handleSelectAction = useCallback(
    (action: Action) => {
      setSelectedAction(action);
      if (!embedded) {
        setIsFocused(false);
      }
      action.onClick?.();
      onSelect?.(action);
    },
    [embedded, onSelect]
  );

  const handleKeyDownInternal = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (customKeyDown) {
      customKeyDown(e);
      return;
    }

    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (filteredActions.length > 0) {
        setActiveIndex((safeActiveIndex + 1) % filteredActions.length);
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (filteredActions.length > 0) {
        setActiveIndex(
          (safeActiveIndex - 1 + filteredActions.length) %
            filteredActions.length
        );
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      const action = filteredActions[safeActiveIndex];
      if (action) {
        handleSelectAction(action);
      }
    } else if (e.key === "Escape") {
      if (onClose) {
        onClose();
      } else {
        setIsFocused(false);
      }
    }
  };

  const containerMotion = prefersReducedMotion
    ? {
        initial: false as const,
        animate: { opacity: 1 },
        exit: { opacity: 0 },
        transition: { duration: 0 },
      }
    : {
        initial: { opacity: 0, y: 3 },
        animate: { opacity: 1, y: 0 },
        exit: { opacity: 0, y: -3 },
        transition: { duration: DURATIONS.micro, ease: EASE_SOFT },
      };

  let flatIndexCounter = -1;

  if (embedded) {
    return (
      <div
        className={cn(
          "w-full flex flex-col bg-card text-card-foreground overflow-hidden",
          className
        )}
      >
        <div className="flex items-center gap-2.5 border-b border-border px-4 py-2 bg-card sticky top-0 z-20">
          <div className="flex size-5 items-center justify-center shrink-0 text-text-muted">
            {loading ? (
              <Loader2 className="size-4 animate-spin text-primary" />
            ) : (
              <Search className="size-4" />
            )}
          </div>
          <div className="relative flex-1 flex items-center">
            <Input
              id={`${listboxId}-input`}
              name="command-palette-search"
              autoFocus={autoFocus}
              type="text"
              role="combobox"
              aria-label={label}
              aria-autocomplete="list"
              aria-expanded={isOpen}
              aria-controls={listboxId}
              aria-activedescendant={activeOptionId}
              placeholder={placeholder}
              value={activeQuery}
              onChange={handleInputChange}
              onKeyDown={handleKeyDownInternal}
              className="h-9 w-full bg-transparent border-none text-[14px] placeholder:text-text-muted outline-none focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 px-0 shadow-none"
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden sm:inline-flex items-center rounded-md bg-surface-sunken px-1.5 py-0.5 text-[13px] font-mono text-text-muted tabular-nums">
              {filteredActions.length}{" "}
              {filteredActions.length === 1 ? "result" : "results"}
            </span>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close search"
                className="flex size-8 items-center justify-center rounded-lg text-text-muted hover:text-foreground hover:bg-surface-hover transition-colors cursor-pointer shrink-0"
              >
                <X className="size-4" strokeWidth={1.8} />
              </button>
            )}
          </div>
        </div>

        <div
          ref={listRef}
          className="max-h-[min(60vh,26rem)] overflow-y-auto overscroll-contain thin-scrollbar p-2"
        >
          {loading && filteredActions.length === 0 && (
            <div className="flex items-center justify-center gap-2 py-8 text-xs text-text-muted">
              <Loader2 className="size-3.5 animate-spin text-primary" />
              <span>Searching records...</span>
            </div>
          )}

          {filteredActions.length === 0 && !loading && (
            <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
              <div className="rounded-xl bg-surface-sunken p-2.5">
                <Search className="size-4 text-text-muted" />
              </div>
              <p className="text-[13.5px] font-medium text-foreground">
                {emptyMessage}
              </p>
              <p className="text-xs text-text-muted max-w-[260px]">
                Try searching by student name, roll, ID, module, or action.
              </p>
            </div>
          )}

          <div id={listboxId} role="listbox" aria-label={label}>
              {groupedActions.map((group, groupIdx) => {
                const groupLabelId = `${listboxId}-group-${groupIdx}`;
                return (
                <div
                  key={group.group}
                  role="group"
                  aria-labelledby={groupLabelId}
                  className="mb-2 last:mb-0"
                >
                  <p
                    id={groupLabelId}
                    className="px-2.5 pt-1.5 pb-1 text-[13px] font-medium text-text-muted"
                  >
                    {group.group}
                  </p>
                  <ul role="presentation" className="space-y-0.5">
                    {group.items.map((action) => {
                      flatIndexCounter += 1;
                      const index = flatIndexCounter;
                      const isActive = index === safeActiveIndex;
                      const optionId = getOptionId(index);

                      return (
                        <li key={action.id} role="presentation">
                          <button
                            type="button"
                            id={optionId}
                            role="option"
                            aria-selected={isActive}
                            tabIndex={-1}
                            data-active={isActive || undefined}
                            onMouseMove={() => setActiveIndex(index)}
                            onClick={() => handleSelectAction(action)}
                            className={cn(
                              "w-full text-left group px-2.5 py-2 flex items-center justify-between gap-3 rounded-lg cursor-pointer transition-colors duration-100 select-none min-h-[42px] outline-none focus-visible:ring-2 focus-visible:ring-ring",
                              isActive
                                ? "bg-surface-sunken text-foreground"
                                : "hover:bg-surface-hover text-foreground"
                            )}
                          >
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              <span
                                className={cn(
                                  "flex size-7 shrink-0 items-center justify-center rounded-md border transition-colors duration-100",
                                  isActive
                                    ? "border-primary/30 bg-[var(--primary-tint)] text-primary"
                                    : "border-border bg-card text-text-muted"
                                )}
                              >
                                {action.icon}
                              </span>
                              <div className="min-w-0 flex flex-col">
                                <span className="text-[13.5px] truncate leading-tight font-medium">
                                  {action.label}
                                </span>
                                {action.description && (
                                  <span className="text-[13px] text-text-muted truncate leading-tight mt-0.5">
                                    {action.description}
                                  </span>
                                )}
                              </div>
                            </div>
                            {isActive && (
                              <CornerDownLeft className="size-3.5 text-text-muted shrink-0" aria-hidden="true" />
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
                );
              })}
          </div>
        </div>

        <div className="hidden sm:flex items-center justify-between border-t border-border bg-surface-sunken/50 px-4 py-2 text-[13px] text-text-muted">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-border bg-card px-1 py-0.5 font-mono text-[13px]">
                ↑↓
              </kbd>
              Navigate
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-border bg-card px-1 py-0.5 font-mono text-[13px]">
                ↵
              </kbd>
              Open
            </span>
          </div>
          <span className="inline-flex items-center gap-1">
            <kbd className="rounded border border-border bg-card px-1 py-0.5 font-mono text-[13px]">
              ESC
            </kbd>
            Close
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className={cn("w-full max-w-xl mx-auto", className)}>
      <div className="relative flex flex-col justify-start items-center">
        <div className="w-full max-w-sm sticky top-0 bg-background z-10 pt-2 pb-1">
          <label
            className="text-xs font-medium text-text-muted mb-1 block"
            htmlFor="search-commands-input"
          >
            {label}
          </label>
          <div className="relative">
            <Input
              id="search-commands-input"
              type="text"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={isOpen}
              aria-controls={listboxId}
              aria-activedescendant={activeOptionId}
              placeholder={placeholder}
              value={activeQuery}
              onChange={handleInputChange}
              onKeyDown={handleKeyDownInternal}
              onFocus={() => {
                setSelectedAction(null);
                setIsFocused(true);
              }}
              onBlur={() => setTimeout(() => setIsFocused(false), 200)}
              className="pl-3 pr-9 py-1.5 h-10 text-sm rounded-lg"
            />
            <div className="absolute right-3 top-1/2 -translate-y-1/2 size-4 pointer-events-none flex items-center justify-center text-text-muted">
              <Search className="size-4" />
            </div>
          </div>
        </div>

        <div className="w-full max-w-sm">
          <AnimatePresence>
            {isFocused && !selectedAction && (
              <m.div
                className="w-full border border-border rounded-xl shadow-[var(--shadow-menu)] overflow-hidden bg-card text-card-foreground mt-1.5 z-20"
                {...containerMotion}
              >
                {filteredActions.length > 0 ? (
                  <ul
                    id={listboxId}
                    role="listbox"
                    aria-label={label}
                    className="p-1 space-y-0.5"
                  >
                    {filteredActions.map((action, index) => {
                      const isActive = index === safeActiveIndex;
                      return (
                        <li key={action.id} role="presentation">
                          <button
                            type="button"
                            id={getOptionId(index)}
                            role="option"
                            aria-selected={isActive}
                            tabIndex={-1}
                            data-active={isActive || undefined}
                            onMouseMove={() => setActiveIndex(index)}
                            onMouseDown={(e) => {
                              e.preventDefault();
                              handleSelectAction(action);
                            }}
                            className={cn(
                              "w-full text-left px-3 py-2 min-h-[40px] flex items-center justify-between cursor-pointer rounded-lg transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                              isActive
                                ? "bg-surface-sunken"
                                : "hover:bg-surface-hover"
                            )}
                          >
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              <span className="shrink-0 text-text-muted">
                                {action.icon}
                              </span>
                              <span className="text-sm font-medium text-foreground truncate">
                                {action.label}
                              </span>
                              {action.description && (
                                <span className="text-xs text-text-muted truncate">
                                  {action.description}
                                </span>
                              )}
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <div
                    id={listboxId}
                    role="listbox"
                    aria-label={label}
                    className="px-4 py-6 text-center text-xs text-text-muted"
                  >
                    {emptyMessage}
                  </div>
                )}
              </m.div>
            )}
          </AnimatePresence>

          {selectedAction && (
            <div className="mt-3 p-3 rounded-lg border border-primary/20 bg-[var(--primary-tint)] flex items-center justify-between text-xs text-primary">
              <span className="font-medium">
                Selected: {selectedAction.label}
              </span>
              <button
                type="button"
                onClick={() => setSelectedAction(null)}
                className="underline font-medium hover:opacity-80 cursor-pointer"
              >
                Clear
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export { ActionSearchBar };
