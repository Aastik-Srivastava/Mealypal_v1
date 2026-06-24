import { forwardRef, type InputHTMLAttributes } from 'react';

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  helperText?: string;
}

const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, error, helperText, className = '', id, ...rest },
  ref,
) {
  const inputId = id ?? rest.name;

  return (
    <div className="w-full">
      {label && (
        <label htmlFor={inputId} className="mb-1.5 block text-sm font-semibold text-[#1C3A2A]">
          {label}
        </label>
      )}
      <input
        ref={ref}
        id={inputId}
        aria-invalid={!!error}
        {...rest}
        className={`w-full rounded-[10px] border bg-white px-4 py-3 text-[15px] text-[#1A1A1A] outline-none transition placeholder:text-[#8A948A] focus:ring-2 ${
          error
            ? 'border-red-500 focus:border-red-500 focus:ring-red-500/20'
            : 'border-[#D0D9D0] focus:border-[#4CAF6A] focus:ring-[#4CAF6A]/25'
        } ${className}`}
      />
      {error ? (
        <p className="mt-1 text-xs text-red-400">{error}</p>
      ) : helperText ? (
        <p className="mt-1 text-xs text-[#555555]">{helperText}</p>
      ) : null}
    </div>
  );
});

export default Input;
