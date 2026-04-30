function Modal({ open, title, children, onClose, footer = null }) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-2xl rounded-xl border border-white/10 bg-[var(--bg-surface)]">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <h3 className="text-lg font-bold tracking-tight text-[var(--text-primary)]">{title}</h3>
          <button type="button" className="btn-ghost px-2" onClick={onClose}>
            ×
          </button>
        </div>
        <div className="p-5">{children}</div>
        {footer ? <div className="border-t border-white/10 px-5 py-4">{footer}</div> : null}
      </div>
    </div>
  );
}

export default Modal;
