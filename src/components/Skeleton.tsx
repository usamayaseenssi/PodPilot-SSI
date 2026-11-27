/** Structural loading skeleton: header, KPI row, two panels (matches the real page layout). */
export function PageSkeleton() {
  const bar = "animate-pulse rounded-lg bg-surface-2";
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading">
      <div className="space-y-2">
        <div className={`${bar} h-4 w-40`} />
        <div className={`${bar} h-8 w-72`} />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="card space-y-3 p-5">
            <div className={`${bar} h-3 w-24`} />
            <div className={`${bar} h-8 w-20`} />
            <div className={`${bar} h-2 w-full`} />
          </div>
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <div className="card h-72 p-5 xl:col-span-2">
          <div className={`${bar} h-full w-full`} />
        </div>
        <div className="card h-72 p-5">
          <div className={`${bar} h-full w-full`} />
        </div>
      </div>
    </div>
  );
}
