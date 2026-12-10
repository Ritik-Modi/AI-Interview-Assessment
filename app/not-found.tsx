import Link from 'next/link'

export default function NotFound() {
  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'var(--bg)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        position: 'relative',
      }}
    >
      {/* Ambient glow */}
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          inset: 0,
          background: 'var(--page-glow)',
          pointerEvents: 'none',
        }}
      />

      <div
        style={{
          position: 'relative',
          zIndex: 1,
          textAlign: 'center',
          maxWidth: 420,
        }}
      >
        {/* 404 badge */}
        <div
          style={{
            display: 'inline-block',
            fontFamily: 'var(--font-mono)',
            fontSize: 'var(--fs-display)',
            fontWeight: 'var(--fw-bold)',
            letterSpacing: 'var(--tracking-tight)',
            background: 'var(--accent-gradient)',
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
            backgroundClip: 'text',
            marginBottom: 16,
          }}
        >
          404
        </div>

        <h1
          style={{
            fontSize: 'var(--fs-h1)',
            fontWeight: 'var(--fw-bold)',
            color: 'var(--foreground)',
            marginBottom: 8,
          }}
        >
          Page not found
        </h1>

        <p
          style={{
            fontSize: 'var(--fs-body)',
            color: 'var(--muted-foreground)',
            marginBottom: 28,
            lineHeight: 'var(--lh-relaxed)',
          }}
        >
          The page you&apos;re looking for doesn&apos;t exist or has been moved.
        </p>

        <Link
          href="/"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            height: 36,
            padding: '0 15px',
            borderRadius: 'var(--radius)',
            background: 'var(--primary)',
            color: 'var(--primary-foreground)',
            fontSize: 13.5,
            fontWeight: 500,
            textDecoration: 'none',
            fontFamily: 'var(--font-sans)',
          }}
        >
          Back to home
        </Link>
      </div>
    </div>
  )
}
