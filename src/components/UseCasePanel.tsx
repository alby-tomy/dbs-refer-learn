import { Check, X } from "lucide-react";

interface UseCasePanelProps {
  whenToUse: string[];
  whenNotToUse: string[];
}

export function UseCasePanel({ whenToUse, whenNotToUse }: UseCasePanelProps) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="glass-card border-accent-green/20 p-5">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-accent-green">
          <Check className="h-4 w-4" />
          When to Use
        </h3>
        <ul className="space-y-2">
          {whenToUse.map((item, i) => (
            <li key={i} className="flex gap-2 text-sm text-muted">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent-green" />
              {item}
            </li>
          ))}
        </ul>
      </div>
      <div className="glass-card border-accent-pink/20 p-5">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-accent-pink">
          <X className="h-4 w-4" />
          When NOT to Use
        </h3>
        <ul className="space-y-2">
          {whenNotToUse.map((item, i) => (
            <li key={i} className="flex gap-2 text-sm text-muted">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent-pink" />
              {item}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
