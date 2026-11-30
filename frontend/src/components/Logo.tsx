export function PoshannLogo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <svg
        width="34"
        height="34"
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0"
        aria-hidden="true"
      >
        <rect width="36" height="36" rx="10" fill="#15803d" />
        {/* Bowl */}
        <path
          d="M8.5 19.5C8.5 24.47 12.53 28 18 28C23.47 28 27.5 24.47 27.5 19.5H8.5Z"
          fill="#faf9f5"
        />
        {/* Leaf */}
        <path
          d="M18 17.5C18 12.8 21.5 9.2 26 9C25.8 13.7 22.4 17.5 18 17.5Z"
          fill="#86efac"
        />
        <path
          d="M18 17.5C18 13.5 14.8 10.6 11 10.5C11.2 14.3 14.3 17.5 18 17.5Z"
          fill="#dcfce7"
        />
      </svg>
      {!compact && (
        <div className="leading-tight">
          <div className="flex items-center gap-1">
            <span className="text-base font-bold tracking-tight text-[#1c1917] dark:text-[#ecebe4]">
              Poshann<span className="text-brand-700 dark:text-brand-400">AI</span>
            </span>
          </div>
          <p className="text-[10px] font-medium text-[#6b675f] dark:text-[#9ca39b]">
            Utility Nutrition Engine
          </p>
        </div>
      )}
    </div>
  );
}
