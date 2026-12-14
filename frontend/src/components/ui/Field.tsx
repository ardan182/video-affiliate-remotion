import type {
  InputHTMLAttributes,
  ReactNode,
  TextareaHTMLAttributes,
} from "react";
import { useId } from "react";

type FieldProps = {
  label: string;
  hint?: string;
  error?: string | null;
  optional?: boolean;
  children: (id: string) => ReactNode;
};

export const Field = ({
  label,
  hint,
  error,
  optional,
  children,
}: FieldProps) => {
  const id = useId();
  return (
    <div className={`field ${error ? "field-error" : ""}`.trim()}>
      <label className="field-label" htmlFor={id}>
        <span>{label}</span>
        {optional && <em>opsional</em>}
      </label>
      {children(id)}
      {error ? (
        <p className="field-message is-error">{error}</p>
      ) : hint ? (
        <p className="field-message">{hint}</p>
      ) : null}
    </div>
  );
};

export const Input = ({
  className = "",
  ...props
}: InputHTMLAttributes<HTMLInputElement>) => (
  <input className={`input ${className}`.trim()} {...props} />
);

export const Textarea = ({
  className = "",
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement>) => (
  <textarea className={`textarea ${className}`.trim()} {...props} />
);
