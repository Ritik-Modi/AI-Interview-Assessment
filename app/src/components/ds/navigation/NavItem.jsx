import React from 'react';

/**
 * InterviewAI NavItem — a sidebar navigation row.
 * Muted icon + label; active state fills with glass + a soft stroke.
 */
export function NavItem({ children, icon = null, active = false, href = '#', onClick, style, ...rest }) {
  const [hover, setHover] = React.useState(false);
  return (
    <a
      href={href}
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '8px 10px',
        borderRadius: 'var(--radius)',
        color: 'var(--foreground)',
        textDecoration: 'none',
        fontFamily: 'var(--font-sans)',
        fontWeight: 'var(--fw-medium)',
        fontSize: 13.5,
        background: active ? 'var(--glass)' : hover ? 'var(--glass-2)' : 'transparent',
        border: `1px solid ${active ? 'var(--stroke-soft)' : 'transparent'}`,
        transition: 'background var(--dur-fast)',
        ...style,
      }}
      {...rest}
    >
      {icon && (
        <span style={{ display: 'inline-flex', width: 16, height: 16, color: active ? 'var(--foreground)' : 'var(--muted-foreground)' }}>
          {icon}
        </span>
      )}
      {children}
    </a>
  );
}
