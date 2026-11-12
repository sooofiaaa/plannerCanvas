import katex from "katex";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Btn, Dialog, Field } from "../ui/kit";

/* [button label, LaTeX inserted, name for screen readers] */
const STRUCTURE: [string, string, string][] = [
  ["a/b", "\\frac{a}{b}", "Fraction"], ["xⁿ", "^{n}", "Power"], ["xᵢ", "_{i}", "Subscript"], ["√", "\\sqrt{x}", "Square root"],
  ["Σ", "\\sum_{i=1}^{n} ", "Sum"], ["∏", "\\prod_{i=1}^{n} ", "Product"], ["∫", "\\int_{a}^{b} ", "Integral"],
  ["lim", "\\lim_{x \\to 0} ", "Limit"], ["[ ]", "\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}", "Matrix"], ["vec", "\\vec{v}", "Vector"],
];
const SYMBOLS: [string, string, string][] = [
  ["α", "\\alpha ", "alpha"], ["β", "\\beta ", "beta"], ["γ", "\\gamma ", "gamma"], ["δ", "\\delta ", "delta"], ["ε", "\\varepsilon ", "epsilon"],
  ["θ", "\\theta ", "theta"], ["λ", "\\lambda ", "lambda"], ["μ", "\\mu ", "mu"], ["π", "\\pi ", "pi"], ["σ", "\\sigma ", "sigma"],
  ["φ", "\\varphi ", "phi"], ["ω", "\\omega ", "omega"], ["Δ", "\\Delta ", "capital delta"], ["Ω", "\\Omega ", "capital omega"],
  ["≠", "\\neq ", "not equal"], ["≤", "\\leq ", "less or equal"], ["≥", "\\geq ", "greater or equal"], ["≈", "\\approx ", "approximately"],
  ["±", "\\pm ", "plus or minus"], ["×", "\\times ", "times"], ["·", "\\cdot ", "dot"], ["∞", "\\infty ", "infinity"], ["∂", "\\partial ", "partial"], ["∇", "\\nabla ", "nabla"],
  ["→", "\\to ", "arrow"], ["⇒", "\\Rightarrow ", "implies"], ["⇔", "\\Leftrightarrow ", "if and only if"],
  ["∈", "\\in ", "element of"], ["∉", "\\notin ", "not element of"], ["⊂", "\\subset ", "subset"], ["∪", "\\cup ", "union"], ["∩", "\\cap ", "intersection"],
  ["∀", "\\forall ", "for all"], ["∃", "\\exists ", "there exists"], ["ℝ", "\\mathbb{R} ", "real numbers"],
];

export function MathDialog({ initial, block: initialBlock, editing, onSave, onRemove, onClose }: {
  initial: string; block: boolean; editing: boolean;
  onSave: (latex: string, block: boolean) => void; onRemove: () => void; onClose: () => void;
}) {
  const [latex, setLatex] = useState(initial);
  const [block, setBlock] = useState(initialBlock);
  const input = useRef<HTMLTextAreaElement>(null);
  const preview = useRef<HTMLDivElement>(null);

  const valid = useMemo(() => {
    if (!latex.trim()) return false;
    try { katex.renderToString(latex, { throwOnError: true }); return true; } catch { return false; }
  }, [latex]);

  useEffect(() => {
    if (!preview.current) return;
    if (latex.trim()) katex.render(latex, preview.current, { throwOnError: false, displayMode: block });
    else preview.current.textContent = "";
  }, [latex, block]);

  function type(text: string) {
    const el = input.current;
    if (!el) return;
    const start = el.selectionStart;
    const next = latex.slice(0, start) + text + latex.slice(el.selectionEnd);
    setLatex(next);
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(start + text.length, start + text.length); });
  }

  const keys = (list: [string, string, string][], name: string) => (
    <div className="math-keys" role="group" aria-label={name}>
      {list.map(([label, tex, title]) => (
        <button key={title} type="button" className="tool math-key" title={title} aria-label={title} onClick={() => type(tex)}>{label}</button>
      ))}
    </div>
  );

  // Portalled because the flashcard forms open this from inside their own <form>.
  return createPortal(
    <Dialog title={editing ? "Edit formula" : "Insert math"} icon="plus" wide onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); if (valid) onSave(latex.trim(), block); }}>
        {keys(STRUCTURE, "Structures")}
        {keys(SYMBOLS, "Symbols")}
        <Field label="Formula" hint="Uses LaTeX. The buttons write it for you, or you can type $$x^2$$ straight into the text.">
          <textarea
            ref={input} rows={2} spellCheck={false} className="math-input" value={latex} onChange={(e) => setLatex(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }}
          />
        </Field>
        <div className="math-preview" ref={preview} aria-label="Preview" />
        {latex.trim() && !valid && <p className="small muted">This formula isn't finished yet. The red part shows where it stops making sense.</p>}
        {!editing && (
          <label className="row">
            <input type="checkbox" className="pix-check" checked={block} onChange={(e) => setBlock(e.target.checked)} />
            <span>Show on its own line</span>
          </label>
        )}
        <div className="row between">
          {editing ? <Btn variant="danger" icon="trash" onClick={onRemove}>Remove formula</Btn> : <span />}
          <Btn type="submit" variant="primary" disabled={!valid}>{editing ? "Save" : "Insert"}</Btn>
        </div>
      </form>
    </Dialog>,
    document.body,
  );
}
