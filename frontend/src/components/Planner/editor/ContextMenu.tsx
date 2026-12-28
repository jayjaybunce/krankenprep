import { useEffect, useRef, type FC } from "react";

export type MenuItem =
  | { divider: true }
  | {
      divider?: false;
      label: string;
      shortcut?: string;
      onSelect: () => void;
      disabled?: boolean;
      danger?: boolean;
    };

type ContextMenuProps = {
  x: number;
  y: number;
  frameWidth: number;
  frameHeight: number;
  items: MenuItem[];
  onClose: () => void;
};

const WIDTH = 236;

export const ContextMenu: FC<ContextMenuProps> = ({ x, y, frameWidth, frameHeight, items, onClose }) => {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [onClose]);

  const estHeight = items.length * 32;
  const left = Math.min(x, frameWidth - WIDTH - 4);
  const top = Math.max(4, Math.min(y, frameHeight - estHeight - 4));

  return (
    <div
      ref={ref}
      role="menu"
      onContextMenu={(e) => e.preventDefault()}
      className="absolute z-40 rounded-xl border border-slate-700 bg-slate-900 p-1 shadow-2xl shadow-black/60 animate-in fade-in zoom-in-95 duration-100"
      style={{ left, top, width: WIDTH }}
    >
      {items.map((item, i) =>
        item.divider ? (
          <div key={i} className="mx-1 my-1 h-px bg-slate-800" />
        ) : (
          <button
            key={i}
            role="menuitem"
            disabled={item.disabled}
            onClick={() => {
              item.onSelect();
              onClose();
            }}
            className={`flex w-full items-center justify-between gap-4 rounded-md px-2.5 py-1.5 text-left text-[13px] transition-colors hover:bg-slate-800 disabled:pointer-events-none disabled:opacity-40 ${
              item.danger ? "text-rose-400" : "text-slate-200"
            }`}
          >
            <span>{item.label}</span>
            {item.shortcut && <span className="text-[11px] text-slate-500">{item.shortcut}</span>}
          </button>
        ),
      )}
    </div>
  );
};
