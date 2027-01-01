import React, { useId, useState } from 'react';
import { Check, ChevronDown, Eye, EyeOff } from 'lucide-react';

function cn(...classes: (string | boolean | undefined | null)[]): string {
  return classes.filter(Boolean).join(' ');
}

interface FieldWrapperProps {
  label?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  htmlFor?: string;
  children: React.ReactNode;
  className?: string;
}

export const FieldWrapper: React.FC<FieldWrapperProps> = ({
  label,
  hint,
  error,
  required,
  htmlFor,
  children,
  className = '',
}) => (
  <div className={cn('flex flex-col gap-1.5', className)}>
    {label && (
      <label
        htmlFor={htmlFor}
        className="text-xs font-medium text-on-surface flex items-center gap-1"
      >
        <span>{label}</span>
        {required && <span className="text-danger">*</span>}
      </label>
    )}
    {children}
    {error ? (
      <p className="text-xs text-danger" role="alert">{error}</p>
    ) : hint ? (
      <p className="text-xs text-on-surface-variant">{hint}</p>
    ) : null}
  </div>
);

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
  prefixText?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ label, hint, error, prefixText, required, className = '', id, disabled, type, ...props }, ref) => {
    const generatedId = useId();
    const inputId = id || generatedId;
    const [showPassword, setShowPassword] = useState(false);
    const isPassword = type === 'password';
    const resolvedType = isPassword ? (showPassword ? 'text' : 'password') : type;

    const inputWrapperClass = cn(
      'flex h-11 items-center rounded-lg border bg-surface-container-lowest transition-colors duration-150 sm:h-9',
      error && 'border-danger focus-within:ring-2 focus-within:ring-danger/20',
      !error && 'border-outline-variant focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15',
      disabled && 'bg-surface-container opacity-60 cursor-not-allowed'
    );

    const inputClass = cn(
      'w-full h-full bg-transparent text-sm text-on-surface placeholder:text-on-surface-variant/70 outline-none rounded-lg',
      prefixText ? 'pr-3 pl-0' : 'px-3',
      isPassword ? 'pr-9' : '',
      'disabled:cursor-not-allowed',
      className
    );

    return (
      <FieldWrapper label={label} hint={hint} error={error} required={required} htmlFor={inputId}>
        <div className={inputWrapperClass}>
          {prefixText && <span className="pl-3 pr-1.5 text-sm text-on-surface-variant select-none">{prefixText}</span>}
          <input
            ref={ref}
            id={inputId}
            type={resolvedType}
            disabled={disabled}
            required={required}
            aria-invalid={Boolean(error) || undefined}
            className={inputClass}
            {...props}
          />
          {isPassword && (
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              aria-pressed={showPassword}
              title={showPassword ? 'Hide password' : 'Show password'}
              className="min-h-11 min-w-11 px-2.5 text-on-surface-variant hover:text-on-surface cursor-pointer focus-visible:outline-2 focus-visible:outline-primary sm:min-h-0 sm:min-w-0"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          )}
        </div>
      </FieldWrapper>
    );
  }
);
Input.displayName = 'Input';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  hint?: string;
  error?: string;
  options: SelectOption[];
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ label, hint, error, options, required, className = '', id, disabled, ...props }, ref) => {
    const generatedId = useId();
    const selectId = id || generatedId;

    const selectWrapperClass = cn(
      'w-full min-h-11 appearance-none rounded-lg border bg-surface-container-lowest pl-3 pr-8 text-sm text-on-surface outline-none transition-colors duration-150 sm:min-h-0 sm:h-9',
      error && 'border-danger focus:ring-2 focus:ring-danger/20',
      !error && 'border-outline-variant focus:border-primary focus:ring-2 focus:ring-primary/15',
      disabled ? 'bg-surface-container opacity-60 cursor-not-allowed' : 'cursor-pointer',
      className
    );

    return (
      <FieldWrapper label={label} hint={hint} error={error} required={required} htmlFor={selectId}>
        <div className="relative">
          <select
            ref={ref}
            id={selectId}
            disabled={disabled}
            required={required}
            aria-invalid={Boolean(error) || undefined}
            className={selectWrapperClass}
            {...props}
          >
            {options.map((opt) => (
              <option key={opt.value} value={opt.value} disabled={opt.disabled}>
                {opt.label}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-on-surface-variant" aria-hidden="true" />
        </div>
      </FieldWrapper>
    );
  }
);
Select.displayName = 'Select';

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  hint?: string;
  error?: string;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ label, hint, error, required, className = '', id, disabled, rows = 3, ...props }, ref) => {
    const generatedId = useId();
    const textareaId = id || generatedId;

    const textareaClass = cn(
      'w-full min-h-11 rounded-lg border bg-surface-container-lowest px-3 py-2 text-sm text-on-surface placeholder:text-on-surface-variant/70 outline-none transition-colors duration-150 resize-y',
      error && 'border-danger focus:ring-2 focus:ring-danger/20',
      !error && 'border-outline-variant focus:border-primary focus:ring-2 focus:ring-primary/15',
      disabled && 'bg-surface-container opacity-60 cursor-not-allowed',
      className
    );

    return (
      <FieldWrapper label={label} hint={hint} error={error} required={required} htmlFor={textareaId}>
        <textarea
          ref={ref}
          id={textareaId}
          rows={rows}
          disabled={disabled}
          required={required}
          aria-invalid={Boolean(error) || undefined}
          className={textareaClass}
          {...props}
        />
      </FieldWrapper>
    );
  }
);
Textarea.displayName = 'Textarea';

export interface CheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  description?: string;
  disabled?: boolean;
  error?: string;
  id?: string;
  ariaLabel?: string;
}

export const Checkbox: React.FC<CheckboxProps> = ({
  checked,
  onChange,
  label,
  description,
  disabled = false,
  error,
  id,
  ariaLabel,
}) => {
  const generatedId = useId();
  const checkboxId = id || generatedId;

  const checkboxClass = cn(
    'mt-0.5 h-4 w-4 rounded border flex items-center justify-center shrink-0 transition-colors duration-150 outline-none',
    'focus-visible:ring-2 focus-visible:ring-primary/25',
    checked ? 'bg-primary border-primary text-on-primary' : error ? 'bg-surface-container-lowest border-danger' : 'bg-surface-container-lowest border-outline-variant hover:border-on-surface-variant'
  );

  const labelClass = cn('inline-flex items-start gap-2.5 select-none', disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer');

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={checkboxId} className={labelClass}>
        <button
          id={checkboxId}
          type="button"
          role="checkbox"
          aria-checked={checked}
          aria-label={ariaLabel}
          disabled={disabled}
          onClick={() => !disabled && onChange(!checked)}
          className={checkboxClass}
        >
          {checked && <Check className="h-3 w-3 stroke-[2.5]" aria-hidden="true" />}
        </button>
        {(label || description) && (
          <div className="flex flex-col">
            {label && <span className="text-sm text-on-surface leading-5">{label}</span>}
            {description && <span className="text-xs text-on-surface-variant">{description}</span>}
          </div>
        )}
      </label>
      {error && <p className="text-xs text-danger" role="alert">{error}</p>}
    </div>
  );
};

export interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  description?: string;
  disabled?: boolean;
  id?: string;
}

export const Toggle: React.FC<ToggleProps> = ({
  checked,
  onChange,
  label,
  description,
  disabled = false,
  id,
}) => {
  const generatedId = useId();
  const toggleId = id || generatedId;

  const toggleClass = cn(
    'relative inline-flex h-5 w-9 shrink-0 rounded-full border-2 border-transparent transition-colors duration-150 outline-none',
    'before:absolute before:-inset-x-2 before:-inset-y-3 before:content-[""]',
    'focus-visible:ring-2 focus-visible:ring-primary/25',
    disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer',
    checked ? 'bg-accent' : 'bg-surface-container-high'
  );

  const labelClass = cn('flex flex-col', disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer');

  return (
    <div className="flex items-center justify-between gap-4">
      {(label || description) && (
        <label htmlFor={toggleId} className={labelClass}>
          {label && <span className="text-sm font-medium text-on-surface">{label}</span>}
          {description && <span className="text-xs text-on-surface-variant">{description}</span>}
        </label>
      )}
      <button
        id={toggleId}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => !disabled && onChange(!checked)}
        className={toggleClass}
      >
        <span
          className={cn(
            'pointer-events-none inline-block h-4 w-4 transform rounded-full bg-on-accent shadow-xs transition duration-150',
            checked ? 'translate-x-4' : 'translate-x-0'
          )}
        />
      </button>
    </div>
  );
};