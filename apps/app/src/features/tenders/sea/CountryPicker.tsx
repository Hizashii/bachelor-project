// A country field you can type in: it filters the list as you type and shows five at a time.

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

type Option = { code: string; name: string };

export function CountryPicker({
  label,
  placeholder,
  value,
  options,
  onChange,
}: {
  label: string;
  placeholder: string;
  value: string;
  options: Option[];
  onChange: (code: string) => void;
}) {
  const listId = useId();
  const selected = options.find((option) => option.code === value);
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const [box, setBox] = useState<{
    top: number;
    left: number;
    width: number;
  }>();
  const field = useRef<HTMLInputElement>(null);
  const open = query !== null;

  // The list floats above the sheet instead of being clipped by its scroll area, and follows the field.
  const place = useCallback(() => {
    const rect = field.current?.getBoundingClientRect();
    if (rect) setBox({ top: rect.bottom, left: rect.left, width: rect.width });
  }, []);
  useEffect(() => {
    if (!open) return;
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [open, place]);
  const shown = options.filter((option) =>
    option.name.toLowerCase().includes((query ?? "").trim().toLowerCase()),
  );

  const choose = (code: string) => {
    onChange(code);
    setQuery(null);
  };

  function onKeyDown(key: string) {
    if (key === "ArrowDown")
      setActive((at) => Math.min(at + 1, shown.length - 1));
    if (key === "ArrowUp") setActive((at) => Math.max(at - 1, 0));
    if (key === "Escape") setQuery(null);
    if (key === "Enter" && shown[active]) choose(shown[active].code);
  }

  return (
    <div className="country-picker">
      <input
        ref={field}
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls={listId}
        placeholder={placeholder}
        value={open ? query : (selected?.name ?? "")}
        onFocus={() => {
          place();
          setQuery("");
          setActive(0);
        }}
        onBlur={() => setQuery(null)}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
        }}
        onKeyDown={(event) => {
          if (open) onKeyDown(event.key);
        }}
      />
      {open
        ? createPortal(
            <div
              id={listId}
              role="listbox"
              className="country-picker-list"
              style={box}
            >
              {shown.map((option, index) => (
                // onMouseDown runs before the input loses focus, so the choice is not lost.
                <div
                  key={option.code}
                  role="option"
                  tabIndex={-1}
                  aria-selected={index === active}
                  className={
                    index === active ? "country-picker-active" : undefined
                  }
                  onMouseDown={() => choose(option.code)}
                >
                  {option.name}
                </div>
              ))}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
