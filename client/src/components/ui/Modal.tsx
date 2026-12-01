import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, MotionConfig, motion, type Variants } from 'motion/react';
import { backdropVariants, modalCardVariants } from '../../animations/index.js';
import { acquireOverlayInert } from '../../utils/overlayInert.js';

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
 * animations via Motion's AnimatePresence, background inert isolation,
 * focus management, and drag-safe backdrop dismissal.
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
  const pressedBackdropRef = useRef(false);

  useEffect(() => {
    if (!open) return;

    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const releaseInert = acquireOverlayInert();

    // Move focus into the dialog if an inner control (e.g. autoFocus) hasn't already claimed it
    const raf = window.requestAnimationFrame(() => {
      const card = cardRef.current;
      if (card && !card.contains(document.activeElement)) {
        card.focus({ preventScroll: true });
      }
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && dismissible && onClose) {
        event.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('keydown', handleKeyDown);
      releaseInert();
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
              pressedBackdropRef.current = event.target === event.currentTarget;
            }}
            onPointerUp={(event) => {
              if (
                pressedBackdropRef.current &&
                dismissible &&
                onClose &&
                event.target === event.currentTarget
              ) {
                onClose();
              }
              pressedBackdropRef.current = false;
            }}
          >
            <motion.div
              ref={cardRef}
              key="modal-card"
              role="dialog"
              aria-modal="true"
              aria-labelledby={labelledBy}
              aria-label={ariaLabel}
              tabIndex={-1}
              className={`game-dialog ${className}`.trim()}
              variants={cardVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              onPointerDown={(event) => {
                pressedBackdropRef.current = false;
                event.stopPropagation();
              }}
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
