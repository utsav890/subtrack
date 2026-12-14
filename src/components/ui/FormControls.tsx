import React, { useId, useState } from 'react';
import { Check, ChevronDown, Eye, EyeOff } from 'lucide-react';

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
  <div className={`flex flex-col gap-1.5 ${className}`}>
    {label && (
      <label
        htmlFor={htmlFor}
        className="text-xs font-medium text-[#202522] flex items-center gap-1"
      >
        <span>{label}</span>
        {required && <span className="text-[#D75C54]">*</span>}
      </label>
    )}
    {children}
    {error ? (
      <p className="text-xs text-[#D75C54]" role="alert">
        {error}
      </p>
    ) : hint ? (
      <p className="text-xs text-[#59615B]">{hint}</p>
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

    return (
      <FieldWrapper
        label={label}
        hint={hint}
        error={error}
        required={required}
        htmlFor={inputId}
      >
        <div
          className={[
            'flex items-center h-9 rounded-lg border bg-white transition-colors duration-150',
            error
              ? 'border-[#D75C54] focus-within:ring-2 focus-within:ring-[#D75C54]/20'
              : 'border-[#E8EBE7] focus-within:border-[#253D32] focus-within:ring-2 focus-within:ring-[#253D32]/15',
            disabled ? 'bg-[#F6F7F5] opacity-60 cursor-not-allowed' : '',
          ].join(' ')}
        >
          {prefixText && (
            <span className="pl-3 pr-1.5 text-sm text-[#59615B] select-none">{prefixText}</span>
          )}
          <input
            ref={ref}
            id={inputId}
            type={resolvedType}
            disabled={disabled}
            required={required}
            aria-invalid={Boolean(error) || undefined}
            className={[
              'w-full h-full bg-transparent text-sm text-[#202522] placeholder:text-[#59615B]/70 outline-none rounded-lg',
              prefixText ? 'pr-3 pl-0' : 'px-3',
              isPassword ? 'pr-9' : '',
              'disabled:cursor-not-allowed',
              className,
            ].join(' ')}
            {...props}
          />
          {isPassword && (
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label="Toggle visibility"
              aria-pressed={showPassword}
              title={showPassword ? 'Hide password' : 'Show password'}
              className="px-2.5 text-[#59615B] hover:text-[#202522] cursor-pointer focus:outline-none"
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

    return (
      <FieldWrapper
        label={label}
        hint={hint}
        error={error}
        required={required}
        htmlFor={selectId}
      >
        <div className="relative">
          <select
            ref={ref}
            id={selectId}
            disabled={disabled}
            required={required}
            aria-invalid={Boolean(error) || undefined}
            className={[
              'w-full h-9 appearance-none rounded-lg border bg-white pl-3 pr-8 text-sm text-[#202522] outline-none transition-colors duration-150',
              error
                ? 'border-[#D75C54] focus:ring-2 focus:ring-[#D75C54]/20'
                : 'border-[#E8EBE7] focus:border-[#253D32] focus:ring-2 focus:ring-[#253D32]/15',
              disabled ? 'bg-[#F6F7F5] opacity-60 cursor-not-allowed' : 'cursor-pointer',
              className,
            ].join(' ')}
            {...props}
          >
            {options.map((opt) => (
              <option key={opt.value} value={opt.value} disabled={opt.disabled}>
                {opt.label}
              </option>
            ))}
          </select>
          <ChevronDown
            className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#59615B]"
            aria-hidden="true"
          />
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

    return (
      <FieldWrapper
        label={label}
        hint={hint}
        error={error}
        required={required}
        htmlFor={textareaId}
      >
        <textarea
          ref={ref}
          id={textareaId}
          rows={rows}
          disabled={disabled}
          required={required}
          aria-invalid={Boolean(error) || undefined}
          className={[
            'w-full rounded-lg border bg-white px-3 py-2 text-sm text-[#202522] placeholder:text-[#59615B]/70 outline-none transition-colors duration-150 resize-y',
            error
              ? 'border-[#D75C54] focus:ring-2 focus:ring-[#D75C54]/20'
              : 'border-[#E8EBE7] focus:border-[#253D32] focus:ring-2 focus:ring-[#253D32]/15',
            disabled ? 'bg-[#F6F7F5] opacity-60 cursor-not-allowed' : '',
            className,
          ].join(' ')}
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

  return (
    <div className="flex flex-col gap-1">
      <label
        htmlFor={checkboxId}
        className={[
          'inline-flex items-start gap-2.5 select-none',
          disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer',
        ].join(' ')}
      >
        <button
          id={checkboxId}
          type="button"
          role="checkbox"
          aria-checked={checked}
          aria-label={ariaLabel}
          disabled={disabled}
          onClick={() => !disabled && onChange(!checked)}
          className={[
            'mt-0.5 h-4 w-4 rounded border flex items-center justify-center shrink-0 transition-colors duration-150 outline-none',
            'focus-visible:ring-2 focus-visible:ring-[#253D32]/25',
            checked
              ? 'bg-[#253D32] border-[#253D32] text-white'
              : error
              ? 'bg-white border-[#D75C54]'
              : 'bg-white border-[#E8EBE7] hover:border-[#59615B]',
          ].join(' ')}
        >
          {checked && <Check className="h-3 w-3 stroke-[2.5]" aria-hidden="true" />}
        </button>
        {(label || description) && (
          <div className="flex flex-col">
            {label && <span className="text-sm text-[#202522] leading-5">{label}</span>}
            {description && <span className="text-xs text-[#59615B]">{description}</span>}
          </div>
        )}
      </label>
      {error && (
        <p className="text-xs text-[#D75C54]" role="alert">
          {error}
        </p>
      )}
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

  return (
    <div className="flex items-center justify-between gap-4">
      {(label || description) && (
        <label
          htmlFor={toggleId}
          className={[
            'flex flex-col',
            disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer',
          ].join(' ')}
        >
          {label && <span className="text-sm font-medium text-[#202522]">{label}</span>}
          {description && <span className="text-xs text-[#59615B]">{description}</span>}
        </label>
      )}
      <button
        id={toggleId}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => !disabled && onChange(!checked)}
        className={[
          'relative inline-flex h-5 w-9 shrink-0 rounded-full border-2 border-transparent transition-colors duration-150 outline-none',
          'focus-visible:ring-2 focus-visible:ring-[#253D32]/25',
          disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer',
          checked ? 'bg-[#253D32]' : 'bg-[#D5DBD6]',
        ].join(' ')}
      >
        <span
          className={[
            'pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition duration-150',
            checked ? 'translate-x-4' : 'translate-x-0',
          ].join(' ')}
        />
      </button>
    </div>
  );
};
