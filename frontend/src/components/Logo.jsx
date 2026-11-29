import { Clock3 } from 'lucide-react';

export default function Logo({ tagline = false, light = false }) {
  return (
    <div className="flex items-center gap-2">
      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-sm">
        <Clock3 className="h-5 w-5" strokeWidth={2.5} />
      </div>
      <div className="leading-tight">
        <div className={`text-lg font-extrabold tracking-tight ${light ? 'text-white' : 'text-gray-900'}`}>Tickr</div>
        {tagline && <div className={`text-[11px] ${light ? 'text-indigo-100' : 'text-gray-500'}`}>Keep the hours ticking.</div>}
      </div>
    </div>
  );
}
