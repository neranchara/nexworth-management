'use client';

import { useState, useRef, useEffect } from 'react';
import { Settings, Check } from 'lucide-react';
import { clsx } from 'clsx';
import { useDashboardStore, WIDGET_LIST, WidgetKey } from '@/store/dashboardStore';

export default function WidgetConfigDropdown() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { widgetConfig, setWidgetConfig } = useDashboardStore();

  // Close on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const visibleCount = WIDGET_LIST.filter(w => widgetConfig[w.key]).length;
  const hasHiddenWidgets = visibleCount < WIDGET_LIST.length;

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        data-testid="dashboard-widgets-btn-toggle"
        onClick={() => setOpen(o => !o)}
        className={clsx(
          'relative flex items-center justify-center w-8 h-8 rounded-lg border transition-all',
          open
            ? 'bg-emerald/20 text-emerald border-emerald/30'
            : 'bg-white/5 text-slate border-white/5 hover:text-white hover:bg-white/10'
        )}
        aria-label={`Configure Widgets (${visibleCount}/${WIDGET_LIST.length})`}
        title={`แสดง/ซ่อน Widget (${visibleCount}/${WIDGET_LIST.length})`}
      >
        <Settings size={15} className={clsx('transition-transform duration-300', open && 'rotate-90')} />
        {hasHiddenWidgets && (
          <span
            data-testid="dashboard-widgets-badge-hidden"
            className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-amber-400 ring-2 ring-navy"
          />
        )}
      </button>

      {open && (
        <div
          data-testid="dashboard-widgets-menu-dropdown"
          className="absolute right-0 top-full mt-2 z-50 w-52 bg-navy/95 border border-white/10 rounded-xl shadow-2xl backdrop-blur-xl overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150"
        >
          <div className="px-4 py-3 border-b border-white/5 flex items-center justify-between">
            <p className="text-[9px] font-black text-slate uppercase tracking-widest">แสดง / ซ่อน Widget</p>
            <span className="text-[9px] font-black text-emerald">{visibleCount}/{WIDGET_LIST.length}</span>
          </div>

          <div className="py-2">
            {WIDGET_LIST.map((widget) => {
              const isVisible = widgetConfig[widget.key as WidgetKey];
              return (
                <button
                  type="button"
                  key={widget.key}
                  data-testid={`dashboard-widgets-btn-${widget.key}`}
                  onClick={() => setWidgetConfig(widget.key as WidgetKey, !isVisible)}
                  className="w-full flex items-center justify-between px-4 py-2.5 hover:bg-white/5 transition-colors group"
                >
                  <span className={clsx(
                    'text-xs font-bold transition-colors',
                    isVisible ? 'text-white' : 'text-slate'
                  )}>
                    {widget.label}
                  </span>
                  <div className={clsx(
                    'w-4 h-4 rounded border flex items-center justify-center transition-all',
                    isVisible
                      ? 'bg-emerald border-emerald'
                      : 'border-white/20 bg-white/5 group-hover:border-white/40'
                  )}>
                    {isVisible && <Check size={10} className="text-navy" strokeWidth={3} />}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="px-4 py-2 border-t border-white/5">
            <button
              type="button"
              data-testid="dashboard-widgets-btn-show-all"
              onClick={() => WIDGET_LIST.forEach(w => setWidgetConfig(w.key as WidgetKey, true))}
              className="text-[9px] font-black text-emerald/60 hover:text-emerald uppercase tracking-widest transition-colors"
            >
              แสดงทั้งหมด
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
