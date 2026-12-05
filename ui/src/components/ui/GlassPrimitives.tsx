import React, { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import * as Popover from '@radix-ui/react-popover';
import * as Select from '@radix-ui/react-select';
import * as Switch from '@radix-ui/react-switch';
import * as Slider from '@radix-ui/react-slider';
import * as Tooltip from '@radix-ui/react-tooltip';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, Check, ChevronDown, Trash2, X } from 'lucide-react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { SMOOTH_EASE } from '../../core/motionPresets';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/* ==================== Inline 2-Step Confirm Delete Button ==================== */
export interface ConfirmDeleteButtonProps {
  onConfirm: () => void;
  label?: string;
  confirmLabel?: string;
  iconOnly?: boolean;
  resetKey?: string | number | null;
  autoResetMs?: number;
  variant?: 'pill' | 'rounded';
  size?: 'xs' | 'sm' | 'md';
  className?: string;
  title?: string;
  onArmedChange?: (armed: boolean) => void;
}

/**
 * Safe inline two-step destructive button:
 * - Click 1: smoothly morphs in place into a solid rose "确认删除？" button (with subtle countdown bar)
 * - Click 2: executes onConfirm immediately
 * - Auto-cancels on outside click, Escape key, timeout (3.5s), or resetKey change
 */
export const ConfirmDeleteButton: React.FC<ConfirmDeleteButtonProps> = ({
  onConfirm,
  label = '删除',
  confirmLabel = '确认删除？',
  iconOnly = false,
  resetKey,
  autoResetMs = 3500,
  variant = 'pill',
  size = 'sm',
  className,
  title,
  onArmedChange,
}) => {
  const [armed, setArmed] = useState(false);
  const btnRef = useRef<HTMLButtonElement | null>(null);

  const setArmedSafe = (next: boolean) => {
    setArmed(next);
    onArmedChange?.(next);
  };

  // Immediately disarm if target item changes (e.g. switching notes or modal target)
  useEffect(() => {
    setArmedSafe(false);
  }, [resetKey]);

  // Auto-disarm on timeout, outside pointerdown, or Escape
  useEffect(() => {
    if (!armed) return;
    const timer = window.setTimeout(() => setArmedSafe(false), autoResetMs);
    const onPointerDown = (e: PointerEvent) => {
      if (btnRef.current && !btnRef.current.contains(e.target as Node)) {
        setArmedSafe(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setArmedSafe(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [armed, autoResetMs]);

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!armed) {
      setArmedSafe(true);
      return;
    }
    setArmedSafe(false);
    onConfirm();
  };

  const radiusCls = variant === 'pill' ? 'rounded-full' : 'rounded-xl';
  const sizeCls =
    iconOnly && !armed
      ? size === 'xs'
        ? 'h-7 w-7 justify-center'
        : 'h-8 w-8 justify-center'
      : size === 'xs'
        ? 'h-7 px-2.5 text-[11px]'
        : size === 'md'
          ? 'px-3.5 py-2 text-[13px]'
          : 'px-3 py-1.5 text-[12px]';

  return (
    <motion.button
      ref={btnRef}
      type="button"
      layout
      transition={{ duration: 0.18, ease: SMOOTH_EASE }}
      whileTap={{ scale: 0.95 }}
      onClick={handleClick}
      title={armed ? '再次点击以确认执行删除' : title || label}
      aria-label={armed ? confirmLabel : title || label}
      className={cn(
        'relative inline-flex shrink-0 items-center gap-1.5 font-medium overflow-hidden transition-colors cursor-pointer select-none whitespace-nowrap',
        radiusCls,
        sizeCls,
        armed
          ? 'bg-rose-600 text-white shadow-[0_0_18px_rgba(244,63,94,0.38)] hover:bg-rose-700 font-semibold'
          : iconOnly
            ? 'text-[var(--text-tertiary)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]'
            : 'bg-[var(--danger-soft)] text-[var(--danger)] hover:brightness-110',
        className
      )}
    >
      {armed ? (
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
      ) : (
        <Trash2 className="h-3.5 w-3.5 shrink-0" />
      )}

      {(!iconOnly || armed) && (
        <motion.span
          key={armed ? 'confirm' : 'idle'}
          initial={{ opacity: 0, x: 4 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.12, ease: SMOOTH_EASE }}
        >
          {armed ? confirmLabel : label}
        </motion.span>
      )}

      {/* Subtle countdown underline while armed */}
      {armed && (
        <motion.span
          aria-hidden
          initial={{ scaleX: 1 }}
          animate={{ scaleX: 0 }}
          transition={{ duration: autoResetMs / 1000, ease: 'linear' }}
          style={{ transformOrigin: 'left center' }}
          className="pointer-events-none absolute bottom-0 left-0 right-0 h-[2px] bg-white/60"
        />
      )}
    </motion.button>
  );
};

/* ==================== Apple Reminders Spring Checkbox ==================== */
export const SpringCheckbox: React.FC<{
  checked: boolean;
  onChange: () => void;
  priority?: 'low' | 'medium' | 'high';
  className?: string;
}> = ({ checked, onChange, priority = 'medium', className }) => {
  const ringColor = checked
    ? 'border-[var(--accent)] bg-[var(--accent)]'
    : priority === 'high'
      ? 'border-[var(--danger)]/75 hover:border-[var(--danger)]'
      : priority === 'medium'
        ? 'border-[var(--warning)]/70 hover:border-[var(--warning)]'
        : 'border-[var(--glass-border-strong)] hover:border-[var(--accent)]';

  return (
    <motion.button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onChange();
      }}
      whileHover={{ scale: 1.08 }}
      whileTap={{ scale: 0.88 }}
      className={cn(
        'relative flex h-[20px] w-[20px] shrink-0 items-center justify-center rounded-full border-[1.75px] transition-colors cursor-pointer',
        ringColor,
        className
      )}
      aria-checked={checked}
      role="checkbox"
    >
      <AnimatePresence initial={false}>
        {checked && (
          <motion.svg
            key="check"
            viewBox="0 0 16 16"
            className="h-3 w-3 text-[var(--on-accent)]"
            initial={{ scale: 0.4, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.4, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 520, damping: 28 }}
          >
            <motion.path
              d="M3.2 8.4 L6.4 11.6 L12.8 4.8"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.3"
              strokeLinecap="round"
              strokeLinejoin="round"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
            />
          </motion.svg>
        )}
      </AnimatePresence>
    </motion.button>
  );
};

/* ==================== Apple Glass Switch (Radix + Pure Transform Motion) ==================== */
export const GlassSwitch: React.FC<{
  checked: boolean;
  onCheckedChange: (v: boolean) => void;
}> = ({ checked, onCheckedChange }) => (
  <Switch.Root
    checked={checked}
    onCheckedChange={onCheckedChange}
    className={cn(
      'relative inline-flex h-[24px] w-[42px] shrink-0 cursor-pointer items-center rounded-full p-[2px] transition-colors border',
      checked
        ? 'bg-[var(--accent)] border-transparent'
        : 'bg-[var(--glass-bg-subtle)] border-[var(--glass-border-strong)]'
    )}
  >
    <Switch.Thumb asChild>
      <motion.span
        initial={false}
        animate={{ x: checked ? 18 : 0 }}
        transition={{ type: 'spring', stiffness: 560, damping: 34 }}
        className="block h-[18px] w-[18px] rounded-full bg-white shadow-sm"
      />
    </Switch.Thumb>
  </Switch.Root>
);

/* ==================== Radix Glass Select ==================== */
export const GlassSelect: React.FC<{
  value: string;
  onValueChange: (val: string) => void;
  options: Array<{ value: string; label: string }>;
  placeholder?: string;
  className?: string;
}> = ({ value, onValueChange, options, placeholder, className }) => {
  const selectedLabel = options.find((opt) => opt.value === value)?.label;

  return (
    <Select.Root value={value} onValueChange={onValueChange}>
      <Select.Trigger
        title={selectedLabel}
        className={cn(
          'flex h-9 w-full min-w-0 items-center justify-between gap-2 rounded-xl px-3 text-left text-[13px] text-[var(--text-primary)] liquid-subtle hover:border-[var(--glass-border-strong)] focus:outline-none focus:border-[var(--accent)] transition-colors cursor-pointer',
          className
        )}
      >
        <span className="min-w-0 flex-1 truncate">
          <Select.Value placeholder={placeholder} />
        </span>
        <Select.Icon className="flex shrink-0 items-center">
          <ChevronDown className="h-3.5 w-3.5 text-[var(--text-tertiary)]" />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Content
          position="popper"
          sideOffset={6}
          className="z-[120] min-w-[var(--radix-select-trigger-width)] max-h-64 overflow-hidden rounded-2xl liquid-glass-elevated p-1.5"
        >
          <Select.Viewport>
            {options.map((opt) => (
              <Select.Item
                key={opt.value}
                value={opt.value}
                className="relative flex cursor-pointer select-none items-center rounded-xl py-2 pl-8 pr-3 text-[13px] text-[var(--text-primary)] outline-none data-[highlighted]:bg-[var(--accent-soft)] data-[highlighted]:text-[var(--accent)]"
              >
                <Select.ItemIndicator className="absolute left-2.5 flex items-center justify-center">
                  <Check className="h-3.5 w-3.5 text-[var(--accent)]" />
                </Select.ItemIndicator>
                <Select.ItemText>{opt.label}</Select.ItemText>
              </Select.Item>
            ))}
          </Select.Viewport>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
};

/* ==================== Radix Glass Slider ==================== */
export const GlassSlider: React.FC<{
  value: number;
  min: number;
  max: number;
  step: number;
  onValueChange: (val: number) => void;
}> = ({ value, min, max, step, onValueChange }) => (
  <Slider.Root
    value={[value]}
    min={min}
    max={max}
    step={step}
    onValueChange={(arr) => onValueChange(arr[0])}
    className="relative flex h-5 w-full touch-none select-none items-center cursor-pointer"
  >
    <Slider.Track className="relative h-[5px] grow overflow-hidden rounded-full bg-[var(--glass-border-strong)]">
      <Slider.Range className="absolute h-full rounded-full bg-[var(--accent)]" />
    </Slider.Track>
    <Slider.Thumb className="block h-[17px] w-[17px] rounded-full bg-white border-2 border-[var(--accent)] shadow-[0_2px_10px_var(--accent-glow)] focus:outline-none transition-transform hover:scale-110" />
  </Slider.Root>
);

/* ==================== Radix Glass Dialog ==================== */
export const GlassDialog: React.FC<{
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  children: React.ReactNode;
}> = ({ open, onOpenChange, title, subtitle, maxWidthClass = 'max-w-lg', children }) => (
  <Dialog.Root open={open} onOpenChange={onOpenChange}>
    <AnimatePresence>
      {open && (
        <Dialog.Portal forceMount>
          <Dialog.Overlay asChild>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16, ease: SMOOTH_EASE }}
              className="glass-dialog-overlay fixed inset-0 z-[80] bg-black/45 backdrop-blur-sm"
            />
          </Dialog.Overlay>
          <Dialog.Content asChild>
            <div className="fixed inset-0 z-[90] flex items-center justify-center p-4 pointer-events-none">
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.97, y: 6 }}
                transition={{ duration: 0.18, ease: SMOOTH_EASE }}
                className={cn(
                  'pointer-events-auto w-full rounded-[26px] liquid-glass-elevated p-6 outline-none max-h-[88vh] flex flex-col',
                  maxWidthClass
                )}
              >
                <div className="flex items-start justify-between gap-4 mb-4">
                  <div>
                    <Dialog.Title className="font-display text-[17px] font-semibold tracking-tight text-[var(--text-primary)]">
                      {title}
                    </Dialog.Title>
                    {subtitle && (
                      <Dialog.Description className="text-[12px] text-[var(--text-secondary)] mt-1">
                        {subtitle}
                      </Dialog.Description>
                    )}
                  </div>
                  <Dialog.Close asChild>
                    <button
                      type="button"
                      className="flex h-8 w-8 items-center justify-center rounded-full liquid-subtle text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </Dialog.Close>
                </div>
                <div className="overflow-y-auto pr-0.5 flex-1">{children}</div>
              </motion.div>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      )}
    </AnimatePresence>
  </Dialog.Root>
);

/* ==================== Radix Glass Popover & Tooltip Exports ==================== */
export const GlassPopover = Popover.Root;
export const GlassPopoverTrigger = Popover.Trigger;
export const GlassPopoverContent: React.FC<Popover.PopoverContentProps> = ({ className, children, ...props }) => (
  <Popover.Portal>
    <Popover.Content
      sideOffset={8}
      className={cn('z-[100] rounded-2xl liquid-glass-elevated p-4 outline-none', className)}
      {...props}
    >
      {children}
    </Popover.Content>
  </Popover.Portal>
);

export const GlassTooltipProvider = Tooltip.Provider;
export const GlassTooltip: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <Tooltip.Root delayDuration={240}>
    <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
    <Tooltip.Portal>
      <Tooltip.Content
        sideOffset={8}
        className="z-[130] rounded-lg liquid-glass-elevated px-2.5 py-1 text-[12px] font-medium text-[var(--text-primary)]"
      >
        {label}
      </Tooltip.Content>
    </Tooltip.Portal>
  </Tooltip.Root>
);

export const GlassInput: React.FC<React.InputHTMLAttributes<HTMLInputElement>> = ({ className, ...props }) => (
  <input
    {...props}
    className={cn(
      'h-9 w-full rounded-xl px-3 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] liquid-subtle focus:outline-none focus:border-[var(--accent)] transition-colors',
      className
    )}
  />
);
