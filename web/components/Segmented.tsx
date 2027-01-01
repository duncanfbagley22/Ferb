"use client";

/** A row of mutually exclusive buttons, like iOS's segmented picker. */
export default function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; title: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-lg bg-zinc-500/15 p-0.5">
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(option.value)}
            className={`flex-1 rounded-md px-2 py-1.5 text-sm ${
              selected ? "bg-background font-medium shadow-sm" : "text-zinc-500"
            }`}
          >
            {option.title}
          </button>
        );
      })}
    </div>
  );
}
