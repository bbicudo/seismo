"use client";

import { useEffect, useId, useRef, useState } from "react";

// Ícone "?" que abre uma explicação: no computador ao passar o mouse (ou com Tab), no celular ao tocar.
// No celular a explicação aparece como um painel fixo na parte de baixo da tela, com botão de fechar.
export default function HelpTip({ label, close = "Fechar", children }) {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const ref = useRef(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const away = (e) => { if (ref.current && !ref.current.contains(e.target)) { setOpen(false); setPinned(false); } };
    const esc = (e) => { if (e.key === "Escape") { setOpen(false); setPinned(false); } };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc); };
  }, [open]);

  const hover = (v) => (e) => { if (e.pointerType === "mouse" && !pinned) setOpen(v); };

  return (
    <span className="help-tip" ref={ref} onPointerEnter={hover(true)} onPointerLeave={hover(false)}>
      <button type="button" className="help-btn" aria-label={label} aria-expanded={open} aria-controls={id}
              onClick={() => { const v = !(open && pinned); setOpen(v); setPinned(v); }}
              onFocus={() => setOpen(true)} onBlur={() => { if (!pinned) setOpen(false); }}>?</button>
      {open && (
        <span className="help-box" id={id} role="dialog" aria-label={label}>
          <button type="button" className="help-close" aria-label={close}
                  onClick={() => { setOpen(false); setPinned(false); }}>×</button>
          {children}
        </span>
      )}
    </span>
  );
}
