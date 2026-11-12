import katex from "katex";
import { useLayoutEffect, useRef } from "react";
import { splitMath } from "../../shared/mathText";

function Formula({ latex, block }: { latex: string; block: boolean }) {
  const el = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (el.current) katex.render(latex, el.current, { throwOnError: false, displayMode: block });
  }, [latex, block]);
  return <span ref={el} className={block ? "math-block" : undefined} />;
}

/** Shows card text with any $$formulas$$ rendered. */
export function MathText({ text }: { text: string }) {
  return (
    <>
      {splitMath(text).map((p, i) => (p.kind === "text" ? <span key={i}>{p.value}</span> : <Formula key={i} latex={p.value} block={p.kind === "block"} />))}
    </>
  );
}
