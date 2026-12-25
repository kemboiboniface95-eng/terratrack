export interface PasswordCheck {
  id: 'length' | 'upper' | 'lower' | 'number' | 'special';
  label: string;
  met: boolean;
}

export interface PasswordValidation {
  checks: PasswordCheck[];
  passedCount: number;
  strength: 'weak' | 'fair' | 'good' | 'strong';
  label: string;
  isValid: boolean;
  errorMessage: string | null;
}

export const MIN_PASSWORD_LENGTH = 12;

export function validateStrongPassword(password: string): PasswordValidation {
  const checks: PasswordCheck[] = [
    {
      id: 'length',
      label: `At least ${MIN_PASSWORD_LENGTH} characters`,
      met: password.length >= MIN_PASSWORD_LENGTH,
    },
    {
      id: 'upper',
      label: 'One uppercase letter (A–Z)',
      met: /[A-Z]/.test(password),
    },
    {
      id: 'lower',
      label: 'One lowercase letter (a–z)',
      met: /[a-z]/.test(password),
    },
    {
      id: 'number',
      label: 'One number (0–9)',
      met: /\d/.test(password),
    },
    {
      id: 'special',
      label: 'One special character (e.g. !@#$%^&*)',
      met: /[^A-Za-z0-9\s]/.test(password),
    },
  ];

  const passedCount = checks.filter((c) => c.met).length;
  const isValid = passedCount === checks.length;

  let strength: PasswordValidation['strength'] = 'weak';
  let label = 'Weak';
  if (isValid && password.length >= 16) {
    strength = 'strong';
    label = 'Strong';
  } else if (isValid) {
    strength = 'strong';
    label = 'Strong';
  } else if (passedCount >= 4) {
    strength = 'good';
    label = 'Good';
  } else if (passedCount >= 3) {
    strength = 'fair';
    label = 'Fair';
  }

  const missing = checks.filter((c) => !c.met).map((c) => c.label.toLowerCase());
  const errorMessage = isValid
    ? null
    : `Password must include: ${missing.join(', ')}.`;

  return {
    checks,
    passedCount,
    strength,
    label,
    isValid,
    errorMessage,
  };
}
