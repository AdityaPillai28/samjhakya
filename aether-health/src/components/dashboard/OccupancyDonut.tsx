import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { ArrowUpRight } from 'lucide-react';
import { useDeptOccupancy, useKpis } from '@/store/selectors';
import { useTokens } from '@/hooks/useTheme';
import { cn } from '@/utils/cn';
import { ChartTooltipCard } from '../charts/ChartTooltip';

export function OccupancyDonut({ className }: { className?: string }) {
  const occ = useDeptOccupancy();
  const k = useKpis();
  const t = useTokens();
  const navigate = useNavigate();
  const [hover, setHover] = useState<string | null>(null);

  const free = k.totalBeds - k.occupied;
  const segments = [...occ.map((d) => ({ id: d.id, name: d.name, value: d.occupied, color: `rgb(${d.hue.replace(/ /g, ',')})` })), { id: 'free', name: 'Not occupied', value: free, color: t.sunken }];
  const focus = hover ? occ.find((d) => d.id === hover) : null;

  return (
    <section className={cn('panel flex flex-col', className)} aria-label="Bed occupancy by department">
      <div className="flex items-start px-5 pt-4">
        <div className="flex-1">
          <h2 className="text-md font-semibold tracking-[-0.01em] text-ink">Bed occupancy</h2>
          <p className="mt-0.5 text-sm text-ink-2">By department · select one to open its beds</p>
        </div>
      </div>

      <div className="relative mx-auto mt-2 h-[188px] w-[188px] shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={segments}
              dataKey="value"
              nameKey="name"
              innerRadius={68}
              outerRadius={90}
              paddingAngle={1.2}
              startAngle={90}
              endAngle={-270}
              stroke="none"
              animationDuration={500}
              onMouseEnter={(_, i) => setHover(segments[i].id === 'free' ? null : segments[i].id)}
              onMouseLeave={() => setHover(null)}
              onClick={(_, i) => segments[i].id !== 'free' && navigate(`/beds?dept=${segments[i].id}`)}
              cursor="pointer"
            >
              {segments.map((s) => (
                <Cell key={s.id} fill={s.color} opacity={hover && hover !== s.id && s.id !== 'free' ? 0.35 : 1} />
              ))}
            </Pie>
            <Tooltip
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const s = payload[0].payload as (typeof segments)[number];
                const d = occ.find((x) => x.id === s.id);
                return (
                  <ChartTooltipCard
                    title={s.name}
                    rows={d ? [{ label: 'Occupied', value: `${d.occupied} / ${d.total}`, color: s.color }, { label: 'Available now', value: String(d.available), color: t.gray }] : [{ label: 'Beds', value: String(s.value), color: t.gray }]}
                  />
                );
              }}
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
          <div>
            <p className="num font-display text-[30px] font-semibold leading-none tracking-[-0.03em] text-ink">{Math.round(focus ? focus.pct : k.occupancyPct)}%</p>
            <p className="mt-1.5 text-xs text-ink-2">{focus ? focus.name : 'occupied'}</p>
            <p className="num text-2xs text-ink-3">{focus ? `${focus.occupied} of ${focus.total}` : `${k.occupied} of ${k.totalBeds} beds`}</p>
          </div>
        </div>
      </div>

      <ul className="mt-3 flex-1 px-2 pb-3">
        {occ.map((d) => {
          const tone = d.pct >= 90 ? 'text-crit' : d.pct >= 85 ? 'text-warn' : 'text-ink';
          return (
            <li key={d.id}>
              <button
                onClick={() => navigate(`/beds?dept=${d.id}`)}
                onMouseEnter={() => setHover(d.id)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(d.id)}
                onBlur={() => setHover(null)}
                className={cn('group grid w-full grid-cols-[10px_1fr_auto_44px_14px] items-center gap-3 rounded-md px-3 py-[7px] text-left text-sm transition-colors hover:bg-subtle', hover === d.id && 'bg-subtle')}
              >
                <span className="size-2.5 rounded-[3px]" style={{ background: `rgb(${d.hue.replace(/ /g, ',')})` }} />
                <span className="truncate text-ink">{d.name}</span>
                <span className="num text-xs text-ink-3">
                  <span className="text-ink-2">{d.occupied}</span>/{d.total} · {d.available} free
                </span>
                <span className={cn('num text-right text-sm font-medium', tone)}>{Math.round(d.pct)}%</span>
                <ArrowUpRight className="size-3.5 text-ink-3 opacity-0 transition-opacity group-hover:opacity-100" />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
