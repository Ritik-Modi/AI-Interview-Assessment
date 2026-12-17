'use client';
// The shared motion vocabulary. Keep every page on these few presets so the app
// feels consistent: fade-up on enter, small stagger for lists, spring for hover lift.
import { motion, type HTMLMotionProps } from 'motion/react';

export const ease = [0.22, 1, 0.36, 1] as const; // ease-out-quint
export const spring = { type: 'spring', stiffness: 420, damping: 30 } as const;

/** Fade + 12px rise when the element enters. */
export function Reveal({ delay = 0, ...props }: HTMLMotionProps<'div'> & { delay?: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease, delay }}
      {...props}
    />
  );
}

/** Same as Reveal but triggers when scrolled into view (landing page sections). */
export function InView({ delay = 0, ...props }: HTMLMotionProps<'div'> & { delay?: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-60px' }}
      transition={{ duration: 0.55, ease, delay }}
      {...props}
    />
  );
}

/** Parent for staggered children. Use <StaggerItem> inside. */
export function Stagger({
  gap = 0.06,
  delay = 0,
  ...props
}: HTMLMotionProps<'div'> & { gap?: number; delay?: number }) {
  return (
    <motion.div
      initial="hidden"
      animate="show"
      variants={{
        hidden: {},
        show: { transition: { staggerChildren: gap, delayChildren: delay } },
      }}
      {...props}
    />
  );
}

export function StaggerItem(props: HTMLMotionProps<'div'>) {
  return (
    <motion.div
      variants={{
        hidden: { opacity: 0, y: 12 },
        show: { opacity: 1, y: 0, transition: { duration: 0.4, ease } },
      }}
      {...props}
    />
  );
}

/** Card that lifts 2px on hover and presses on tap. */
export function HoverLift(props: HTMLMotionProps<'div'>) {
  return (
    <motion.div whileHover={{ y: -3 }} whileTap={{ scale: 0.985 }} transition={spring} {...props} />
  );
}
