export default function OrderLoading() {
  return (
    <div className="min-h-screen bg-[#FAF6F0] text-[#231915]">
      <div className="mx-auto max-w-md px-4 pt-5 pb-24 space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-2xl bg-[#EAE1D5] animate-pulse" />
            <div className="space-y-2">
              <div className="h-5 w-32 rounded bg-[#EAE1D5] animate-pulse" />
              <div className="h-3 w-44 rounded bg-[#EAE1D5] animate-pulse" />
            </div>
          </div>
          <div className="h-8 w-16 rounded-full bg-[#EAE1D5] animate-pulse" />
        </div>
        <div className="flex gap-2 overflow-hidden">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-10 w-24 rounded-full bg-[#EAE1D5] animate-pulse" />
          ))}
        </div>
        <div className="space-y-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-2xl bg-white/70 border border-[#E7DFD3] animate-pulse" />
          ))}
        </div>
      </div>
    </div>
  );
}
