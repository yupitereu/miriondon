'use client';

import { Check, ChevronDown, X } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';

import { cn } from '../../lib/utils';
import { Input } from '../input/Input';
import { Popover, PopoverAnchor, PopoverContent } from '../popover/Popover';

const normalize = (value: string) => value.replace(/\s+/g, '').toLowerCase();

export type ComboboxProps = {
  id?: string;
  options: readonly string[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  maxLength?: number;
  disabled?: boolean;
  invalid?: boolean;
  listLabel?: string;
  clearLabel?: string;
  toggleLabel?: string;
  renderOption?: (option: string) => ReactNode;
  leading?: ReactNode;
  className?: string;
};

/** 추천 목록 선택과 자유 입력을 함께 지원하는 공통 콤보박스. */
export const Combobox = ({
  id,
  options,
  value,
  onChange,
  placeholder,
  maxLength,
  disabled = false,
  invalid = false,
  listLabel = '추천 목록',
  clearLabel = '입력 지우기',
  toggleLabel = '목록 열기',
  renderOption,
  leading,
  className
}: ComboboxProps) => {
  const [open, setOpen] = useState(false);
  const [filtering, setFiltering] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const anchorRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const normalizedQuery = normalize(value.trim());
  const filtered = !filtering || !normalizedQuery ? options : options.filter((item) => normalize(item).includes(normalizedQuery));
  const popoverOpen = !disabled && open && filtered.length > 0;
  const clampedActiveIndex = filtered.length > 0 ? Math.min(activeIndex, filtered.length - 1) : -1;

  const scrollOptionIntoView = (index: number) => {
    requestAnimationFrame(() => {
      optionRefs.current[index]?.scrollIntoView({ block: 'nearest' });
    });
  };

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (!nextOpen) {
      setFiltering(false);
      setActiveIndex(0);
    }
  };

  const handleSelect = (next: string) => {
    onChange(next);
    setFiltering(false);
    setActiveIndex(0);
    setOpen(false);
  };

  return (
    <Popover open={popoverOpen} onOpenChange={handleOpenChange}>
      <PopoverAnchor asChild>
        <div ref={anchorRef} className={cn('relative flex items-center', className)}>
          <Input
            ref={inputRef}
            id={id}
            role="combobox"
            aria-expanded={popoverOpen}
            aria-autocomplete="list"
            aria-activedescendant={popoverOpen && clampedActiveIndex >= 0 && id ? `${id}-option-${clampedActiveIndex}` : undefined}
            autoComplete="off"
            disabled={disabled}
            invalid={invalid}
            maxLength={maxLength}
            placeholder={placeholder}
            prefix={leading}
            value={value}
            className={cn(value && !disabled ? 'pr-14' : 'pr-9')}
            onFocus={() => {
              if (!disabled) setOpen(true);
            }}
            onClick={() => {
              if (!disabled) setOpen(true);
            }}
            onChange={(event) => {
              onChange(event.target.value);
              setFiltering(true);
              setActiveIndex(0);
              setOpen(true);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && popoverOpen) {
                event.preventDefault();
                event.stopPropagation();
                handleOpenChange(false);
              } else if (event.key === 'ArrowDown') {
                event.preventDefault();
                if (!open) {
                  setOpen(true);
                  setActiveIndex(0);
                  scrollOptionIntoView(0);
                } else if (filtered.length > 0) {
                  const next = (clampedActiveIndex + 1) % filtered.length;
                  setActiveIndex(next);
                  scrollOptionIntoView(next);
                }
              } else if (event.key === 'ArrowUp' && popoverOpen) {
                event.preventDefault();
                const next = (clampedActiveIndex - 1 + filtered.length) % filtered.length;
                setActiveIndex(next);
                scrollOptionIntoView(next);
              } else if (event.key === 'Enter' && popoverOpen) {
                event.preventDefault();
                if (!event.nativeEvent.isComposing && clampedActiveIndex >= 0) {
                  const target = filtered[clampedActiveIndex];
                  if (target) handleSelect(target);
                }
              }
            }}
          />
          {!disabled ? (
            <div className="absolute right-2 flex items-center gap-0.5">
              {value ? (
                <button
                  type="button"
                  aria-label={clearLabel}
                  className="inline-flex size-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    onChange('');
                    setFiltering(false);
                    setActiveIndex(0);
                    setOpen(true);
                    inputRef.current?.focus();
                  }}
                >
                  <X aria-hidden="true" className="size-3.5" />
                </button>
              ) : null}
              <button
                type="button"
                aria-label={toggleLabel}
                tabIndex={-1}
                className="inline-flex size-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  setFiltering(false);
                  setActiveIndex(0);
                  setOpen((prev) => !prev);
                  inputRef.current?.focus();
                }}
              >
                <ChevronDown aria-hidden="true" className={cn('size-4 transition-transform', popoverOpen && 'rotate-180')} />
              </button>
            </div>
          ) : null}
        </div>
      </PopoverAnchor>
      <PopoverContent
        align="start"
        sideOffset={4}
        onOpenAutoFocus={(event) => event.preventDefault()}
        onInteractOutside={(event) => {
          if (anchorRef.current?.contains(event.target as Node)) event.preventDefault();
        }}
        className="w-[var(--radix-popover-trigger-width)] p-1"
      >
        <div role="listbox" aria-label={listLabel} className="max-h-52 overflow-y-auto overscroll-contain">
          {filtered.map((item, index) => {
            const selected = normalize(item) === normalizedQuery && normalizedQuery.length > 0;
            const active = index === clampedActiveIndex;
            return (
              <button
                key={item}
                ref={(node) => {
                  optionRefs.current[index] = node;
                }}
                id={id ? `${id}-option-${index}` : undefined}
                type="button"
                role="option"
                aria-selected={selected}
                className={cn(
                  'flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition-colors',
                  active && 'bg-accent',
                  selected && 'bg-primary-tint/50 font-semibold text-primary'
                )}
                onMouseEnter={() => setActiveIndex(index)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => handleSelect(item)}
              >
                <span className="min-w-0 truncate">{renderOption ? renderOption(item) : item}</span>
                {selected ? <Check aria-hidden="true" className="size-4 shrink-0 text-primary" /> : null}
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
};
