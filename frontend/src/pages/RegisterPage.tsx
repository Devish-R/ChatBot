import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { ArrowRight, Mail, User as UserIcon } from 'lucide-react';
import { AuthLayout } from '../components/auth/AuthLayout';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { PasswordInput } from '../components/ui/PasswordInput';
import {
  evaluatePasswordStrength,
  PasswordStrengthMeter,
} from '../components/ui/PasswordStrengthMeter';
import { useAuth } from '../contexts/AuthContext';
import { ApiError } from '../services/api';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface RegisterErrors {
  full_name?: string;
  email?: string;
  password?: string;
  confirm_password?: string;
}

export function RegisterPage() {
  const { register, isAuthenticated, isLoading } = useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<RegisterErrors>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isLoading && isAuthenticated) {
    return <Navigate to="/workspace" replace />;
  }

  function validate(): boolean {
    const errors: RegisterErrors = {};
    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();

    if (!trimmedName) {
      errors.full_name = 'Full name is required.';
    } else if (trimmedName.length < 2) {
      errors.full_name = 'Full name must be at least 2 characters.';
    }

    if (!trimmedEmail) {
      errors.email = 'Email address is required.';
    } else if (!EMAIL_REGEX.test(trimmedEmail)) {
      errors.email = 'Enter a valid email address.';
    }

    const strength = evaluatePasswordStrength(password);
    if (!password) {
      errors.password = 'Password is required.';
    } else if (!strength.isValid) {
      errors.password =
        'Password must be 8+ characters with uppercase, lowercase, number, and special character.';
    }

    if (!confirmPassword) {
      errors.confirm_password = 'Please confirm your password.';
    } else if (password !== confirmPassword) {
      errors.confirm_password = 'Passwords do not match.';
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setApiError(null);
    setSuccessMessage(null);

    if (!validate()) {
      return;
    }

    setIsSubmitting(true);
    try {
      const normalizedEmail = email.trim().toLowerCase();
      const response = await register({
        full_name: fullName.trim(),
        email: normalizedEmail,
        password,
        confirm_password: confirmPassword,
      });
      setSuccessMessage(response.message);
      navigate('/login', {
        replace: true,
        state: {
          registrationSuccess: true,
          registeredEmail: normalizedEmail,
        },
      });
    } catch (err) {
      if (err instanceof ApiError) {
        setApiError(err.message);
      } else {
        setApiError('Unable to create your account right now. Please try again.');
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Get started with secure access to DocuMind AI."
      footer={
        <>
          Already have an account?{' '}
          <Link
            to="/login"
            className="font-semibold text-brand-600 transition-colors hover:text-brand-700 dark:text-brand-400 dark:hover:text-brand-300"
          >
            Sign in
          </Link>
        </>
      }
    >
      <div className="space-y-4">
        {apiError && <Alert variant="error">{apiError}</Alert>}
        {successMessage && <Alert variant="success">{successMessage}</Alert>}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <Input
            label="Full name"
            type="text"
            name="full_name"
            autoComplete="name"
            placeholder="Alex Morgan"
            value={fullName}
            onChange={(e) => {
              setFullName(e.target.value);
              if (fieldErrors.full_name) {
                setFieldErrors((prev) => ({ ...prev, full_name: undefined }));
              }
            }}
            error={fieldErrors.full_name}
            leftIcon={<UserIcon className="h-4 w-4" />}
            disabled={isSubmitting}
          />

          <Input
            label="Work email"
            type="email"
            name="email"
            autoComplete="email"
            placeholder="alex@company.com"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (fieldErrors.email) {
                setFieldErrors((prev) => ({ ...prev, email: undefined }));
              }
            }}
            error={fieldErrors.email}
            leftIcon={<Mail className="h-4 w-4" />}
            disabled={isSubmitting}
          />

          <div className="space-y-2.5">
            <PasswordInput
              label="Password"
              name="password"
              autoComplete="new-password"
              placeholder="Create a strong password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (fieldErrors.password) {
                  setFieldErrors((prev) => ({ ...prev, password: undefined }));
                }
              }}
              error={fieldErrors.password}
              disabled={isSubmitting}
            />

            <PasswordStrengthMeter password={password} />
          </div>

          <PasswordInput
            label="Confirm password"
            name="confirm_password"
            autoComplete="new-password"
            placeholder="Re-enter your password"
            value={confirmPassword}
            onChange={(e) => {
              setConfirmPassword(e.target.value);
              if (fieldErrors.confirm_password) {
                setFieldErrors((prev) => ({ ...prev, confirm_password: undefined }));
              }
            }}
            error={fieldErrors.confirm_password}
            disabled={isSubmitting}
          />

          <div className="pt-1">
            <Button
              type="submit"
              fullWidth
              isLoading={isSubmitting}
              loadingText="Creating account..."
            >
              <span className="inline-flex items-center gap-2">
                <span>Create account</span>
                <ArrowRight className="h-4 w-4" />
              </span>
            </Button>
          </div>
        </form>
      </div>
    </AuthLayout>
  );
}

