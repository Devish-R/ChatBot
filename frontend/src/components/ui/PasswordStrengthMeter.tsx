import { Check } from 'lucide-react';

interface PasswordStrengthMeterProps {
  password: string;
}

interface Requirement {
  label: string;
  met: boolean;
}

export function evaluatePasswordStrength(password: string) {
  const requirements: Requirement[] = [
    { label: '8+ characters', met: password.length >= 8 },
    { label: 'Uppercase letter', met: /[A-Z]/.test(password) },
    { label: 'Lowercase letter', met: /[a-z]/.test(password) },
    { label: 'Number', met: /\d/.test(password) },
    { label: 'Special character', met: /[^A-Za-z0-9]/.test(password) },
  ];

  const metCount = requirements.filter((req) => req.met).length;

  let score = 0;
  if (metCount >= 1) score = 1;
  if (metCount >= 3) score = 2;
  if (metCount >= 4) score = 3;
  if (metCount === 5) score = 4;

  const labels = ['', 'Weak', 'Fair', 'Good', 'Strong'];
  const colors = [
    'bg-slate-200 dark:bg-slate-800',
    'bg-rose-500',
    'bg-amber-500',
    'bg-sky-500',
    'bg-emerald-500',
  ];
  const textColors = [
    'text-slate-500',
    'text-rose-600 dark:text-rose-400',
    'text-amber-600 dark:text-amber-400',
    'text-sky-600 dark:text-sky-400',
    'text-emerald-600 dark:text-emerald-400',
  ];

  return {
    requirements,
    score,
    isValid: metCount === 5,
    label: labels[score],
    barColor: colors[score],
    textColor: textColors[score],
  };
}

export function PasswordStrengthMeter({ password }: PasswordStrengthMeterProps) {
  if (!password) {
    return null;
  }

  const { requirements, score, label, barColor, textColor } =
    evaluatePasswordStrength(password);

  return (
    <div className="space-y-2.5 rounded-xl border border-slate-200/80 bg-slate-50/80 p-3 dark:border-slate-800/80 dark:bg-slate-900/50">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-slate-600 dark:text-slate-400">
          Password strength
        </span>
        <span className={`font-semibold ${textColor}`}>{label}</span>
      </div>

      <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
        {[1, 2, 3, 4].map((segment) => (
          <div
            key={segment}
            className={`h-1.5 rounded-full transition-colors duration-200 ${
              segment <= score ? barColor : 'bg-slate-200 dark:bg-slate-800'
            }`}
          />
        ))}
      </div>

      <ul className="grid grid-cols-2 gap-x-3 gap-y-1 pt-0.5">
        {requirements.map((req) => (
          <li
            key={req.label}
            className={`flex items-center gap-1.5 text-xs transition-colors ${
              req.met
                ? 'font-medium text-emerald-700 dark:text-emerald-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <span
              className={`flex h-3.5 w-3.5 items-center justify-center rounded-full border transition-colors ${
                req.met
                  ? 'border-emerald-500 bg-emerald-500 text-white'
                  : 'border-slate-300 dark:border-slate-700'
              }`}
            >
              {req.met && <Check className="h-2.5 w-2.5 stroke-[3]" />}
            </span>
            <span>{req.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

