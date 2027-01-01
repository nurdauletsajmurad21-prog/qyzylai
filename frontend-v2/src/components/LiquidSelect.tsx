import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

interface LiquidSelectProps {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  ariaLabel?: string;
  disabled?: boolean;
}

export function LiquidSelect({
  value,
  options,
  onChange,
  ariaLabel,
  disabled = false,
}: LiquidSelectProps) {
  const [open, setOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{
    left: number;
    top: number;
    width: number;
    openUp: boolean;
  } | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const selected = options.find((o) => o.value === value) || options[0];

  const syncPosition = useCallback(() => {
    const el = wrapRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const estHeight = Math.min(256, options.length * 38 + 14);
    const spaceBelow = window.innerHeight - rect.bottom - 10;
    const openUp = spaceBelow < estHeight && rect.top > estHeight;
    setMenuPos({
      left: rect.left,
      top: openUp ? rect.top - 6 : rect.bottom + 6,
      width: rect.width,
      openUp,
    });
  }, [options.length]);

  useEffect(() => {
    if (!open) return;
    syncPosition();
    const onOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        wrapRef.current &&
        !wrapRef.current.contains(target) &&
        (!menuRef.current || !menuRef.current.contains(target))
      ) {
        setOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onEsc);
    window.addEventListener('resize', syncPosition);
    window.addEventListener('scroll', syncPosition, true);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onEsc);
      window.removeEventListener('resize', syncPosition);
      window.removeEventListener('scroll', syncPosition, true);
    };
  }, [open, syncPosition]);

  return (
    <div ref={wrapRef} className="relative w-full">
      <button
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => !disabled && setOpen((v) => !v)}
        className={`flex h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-xl border px-3.5 text-left text-[13px] font-medium transition-all outline-none ${
          disabled
            ? 'cursor-not-allowed border-white/8 bg-white/[0.03] text-white/35'
            : open
              ? 'border-[#FF682D]/60 bg-[#151722]/95 text-[#fff5f2] shadow-[0_0_0_3px_rgba(255,104,45,0.14)]'
              : 'border-white/12 bg-[#12141e]/85 text-[#f0e7e3] hover:border-white/24 hover:bg-[#171926]/90'
        }`}
      >
        <span className="truncate">{selected?.label ?? ''}</span>
        <ChevronDown
          className={`size-4 shrink-0 text-white/55 transition-transform duration-200 ${
            open ? 'rotate-180 text-[#FF682D]' : ''
          }`}
        />
      </button>

      {open &&
        menuPos &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            style={{
              position: 'fixed',
              left: `${menuPos.left}px`,
              top: `${menuPos.top}px`,
              width: `${menuPos.width}px`,
              transform: menuPos.openUp ? 'translateY(-100%)' : undefined,
              zIndex: 99992,
            }}
            className="qyzyl-scroll max-h-64 overflow-y-auto rounded-xl border border-white/15 bg-[#0f111a]/96 p-1.5 shadow-[0_18px_44px_rgba(0,0,0,0.78),inset_0_1px_0_rgba(255,255,255,0.14)] backdrop-blur-2xl"
          >
            {options.map((opt) => {
              const isSelected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  disabled={opt.disabled}
                  onClick={() => {
                    if (opt.disabled) return;
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-[13px] transition-colors ${
                    opt.disabled
                      ? 'cursor-not-allowed text-white/25'
                      : isSelected
                        ? 'cursor-pointer bg-[#FF682D]/20 font-semibold text-[#fff5f2]'
                        : 'cursor-pointer text-white/80 hover:bg-white/[0.07] hover:text-white'
                  }`}
                >
                  <span className="truncate">{opt.label}</span>
                  {isSelected && <Check className="size-3.5 shrink-0 text-[#FF682D]" />}
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </div>
  );
}
