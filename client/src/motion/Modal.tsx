import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, MotionConfig, motion, type Variants } from 'motion/react';
import { backdropVariants, modalCardVariants } from './presets.js';

export interface ModalProps {
  open: boolean;
  onClose?: () => void;
  labelledBy?: string;
  ariaLabel?: string;
  className?: string;
  backdropClassName?: string;
  dismissible?: boolean;
  cardVariants?: Variants;
  children: React.ReactNode;
}

/**
 * Reusable accessible modal with synchronized backdrop + card enter/exit
 * animations via Motion's AnimatePresence.
 */
export const Modal: React.FC<ModalProps> = ({
  open,
  onClose,
  labelledBy,
  ariaLabel,
  className = '',
  backdropClassName = '',
  dismissible = true,
  cardVariants = modalCardVariants,
  children,
}) => {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  // Restore focus to trigger element after close & handle Escape key
  useEffect(() => {
    if (!open) return;

    previousFocusRef.current = document.activeElement as HTMLElement | null;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && dismissible && onClose) {
        event.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      previousFocusRef.current?.focus?.();
    };
  }, [open, dismissible, onClose]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <MotionConfig reducedMotion="user">
      <AnimatePresence>
        {open && (
          <motion.div
            key="modal-backdrop"
            className={`modal-backdrop ${backdropClassName}`.trim()}
            variants={backdropVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            onPointerDown={(event) => {
              if (dismissible && onClose && event.target === event.currentTarget) {
                onClose();
              }
            }}
          >
            <motion.div
              ref={cardRef}
              key="modal-card"
              role="dialog"
              aria-modal="true"
              aria-labelledby={labelledBy}
              aria-label={ariaLabel}
              className={`game-dialog ${className}`.trim()}
              variants={cardVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              onPointerDown={(event) => event.stopPropagation()}
            >
              {children}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </MotionConfig>,
    document.body,
  );
};
