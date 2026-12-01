import { X } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";

interface Props {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer: ReactNode;
  testId: string;
  wide?: boolean;
}

export default function Modal({ title, onClose, children, footer, testId, wide }: Props) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const first = panel.current?.querySelector<HTMLElement>("input, textarea, [role=radio][aria-checked=true], button");
    first?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close.current();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      previous?.focus?.();
    };
  }, []);

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-[rgba(27,46,34,0.45)] p-0 sm:items-center sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${testId}-title`}
        data-testid={testId}
        className={`flex max-h-[92vh] w-full flex-col rounded-t-2xl bg-[var(--color-panel)] shadow-2xl sm:rounded-2xl ${wide ? "sm:max-w-[760px]" : "sm:max-w-[440px]"}`}
      >
        <div className="flex items-center justify-between px-5 pt-4 pb-2">
          <h2 id={`${testId}-title`} className="font-display text-[24px] font-bold leading-tight">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="rounded-md p-1.5 text-[var(--color-ink-muted)] hover:bg-[var(--color-paper)]">
            <X size={18} />
          </button>
        </div>
        <div className="overflow-y-auto px-5 pb-2">{children}</div>
        <div className="flex justify-end gap-2 border-t border-[var(--color-line)] px-5 py-3">{footer}</div>
      </div>
    </div>
  );
}

export const btnPrimary =
  "rounded-md bg-[var(--color-ink)] px-4 py-2 text-[13px] font-semibold text-[var(--color-chalk)] hover:bg-[var(--color-turf-deep)] disabled:opacity-40";
export const btnQuiet = "rounded-md px-4 py-2 text-[13px] font-medium text-[var(--color-ink-soft)] hover:bg-[var(--color-paper)]";
export const fieldClass =
  "mt-1 w-full rounded-md border border-[var(--color-line)] bg-white px-2.5 py-2 text-[14px] text-[var(--color-ink)]";
