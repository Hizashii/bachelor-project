// A wide sheet that scrolls sideways. When it is wider than the screen, arrow buttons appear
// above it so nobody has to find the scrollbar.

import { type ReactNode, useEffect, useRef, useState } from "react";

const STEP = 0.8;

export function ScrollFrame({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  const body = useRef<HTMLDivElement>(null);
  const [overflows, setOverflows] = useState(false);

  useEffect(() => {
    const element = body.current;
    if (!element) return;
    const measure = () =>
      setOverflows(element.scrollWidth > element.clientWidth + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    if (element.firstElementChild) observer.observe(element.firstElementChild);
    return () => observer.disconnect();
  }, []);

  const scroll = (direction: 1 | -1) =>
    body.current?.scrollBy({
      left: direction * body.current.clientWidth * STEP,
      behavior: "smooth",
    });

  return (
    <div className="scroll-frame">
      {overflows ? (
        <div className="scroll-frame-bar">
          <button type="button" aria-label="←" onClick={() => scroll(-1)}>
            ←
          </button>
          <button type="button" aria-label="→" onClick={() => scroll(1)}>
            →
          </button>
        </div>
      ) : null}
      <div ref={body} className={`scroll-frame-body ${className}`}>
        {children}
      </div>
    </div>
  );
}
