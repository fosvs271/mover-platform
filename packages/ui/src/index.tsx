import type { ButtonHTMLAttributes, PropsWithChildren } from 'react';

export function PrimaryButton({
  children,
  ...props
}: PropsWithChildren<ButtonHTMLAttributes<HTMLButtonElement>>) {
  return (
    <button
      {...props}
      style={{
        padding: '12px 16px',
        border: 0,
        borderRadius: 8,
        background: '#1976d2',
        color: '#fff',
        fontWeight: 600,
      }}
    >
      {children}
    </button>
  );
}
