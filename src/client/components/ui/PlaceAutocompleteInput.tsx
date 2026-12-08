import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { CheckCircle2, Loader2, MapPin } from 'lucide-react';
import { api } from '../../api/client.js';
import type { PlaceSuggestion } from '../../../shared/geo.js';

interface PlaceAutocompleteInputProps {
  value: string;
  placeholder?: string;
  required?: boolean;
  coords?: { lat: number | null; lng: number | null };
  onChangeText: (text: string) => void;
  onSelectPlace: (place: PlaceSuggestion) => void;
}

export function PlaceAutocompleteInput({
  value,
  placeholder,
  required,
  coords,
  onChangeText,
  onSelectPlace,
}: PlaceAutocompleteInputProps) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const skipNextFetchRef = useRef(false);

  const hasCoords =
    typeof coords?.lat === 'number' && typeof coords?.lng === 'number';

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  useEffect(() => {
    if (skipNextFetchRef.current) {
      skipNextFetchRef.current = false;
      return;
    }

    const q = value.trim();
    if (q.length < 2) {
      setSuggestions([]);
      setOpen(false);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await api.searchPlaces(q);
        if (!cancelled) {
          setSuggestions(res.places);
          setActiveIndex(res.places.length > 0 ? 0 : -1);
          setOpen(res.places.length > 0);
        }
      } catch {
        if (!cancelled) {
          setSuggestions([]);
          setOpen(false);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 200);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [value]);

  function chooseSuggestion(place: PlaceSuggestion) {
    skipNextFetchRef.current = true;
    onChangeText(place.name);
    onSelectPlace(place);
    setOpen(false);
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (!open || suggestions.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) =>
        prev <= 0 ? suggestions.length - 1 : prev - 1
      );
    } else if (e.key === 'Enter' && activeIndex >= 0) {
      e.preventDefault();
      chooseSuggestion(suggestions[activeIndex]);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          required={required}
          type="text"
          autoComplete="off"
          placeholder={placeholder}
          value={value}
          onFocus={() => {
            if (suggestions.length > 0) setOpen(true);
          }}
          onChange={(e) => onChangeText(e.target.value)}
          onKeyDown={handleKeyDown}
          className="w-full rounded-xl border border-slate-200 pl-9 pr-9 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
        <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center">
          {loading ? (
            <Loader2 className="w-4 h-4 text-indigo-500 animate-spin" />
          ) : hasCoords ? (
            <span title="Location pinned on map">
              <CheckCircle2 className="w-4 h-4 text-emerald-500" />
            </span>
          ) : null}
        </div>
      </div>

      {open && suggestions.length > 0 && (
        <ul
          role="listbox"
          className="absolute left-0 right-0 mt-1.5 z-50 bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden max-h-60 overflow-y-auto divide-y divide-slate-100"
        >
          {suggestions.map((place, idx) => (
            <li key={`${place.name}-${place.lat}-${place.lng}`}>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  chooseSuggestion(place);
                }}
                onMouseEnter={() => setActiveIndex(idx)}
                className={`w-full text-left px-3 py-2.5 flex items-start gap-2.5 cursor-pointer transition-colors ${
                  idx === activeIndex ? 'bg-indigo-50' : 'hover:bg-slate-50'
                }`}
              >
                <MapPin
                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                    idx === activeIndex ? 'text-indigo-600' : 'text-slate-400'
                  }`}
                />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-slate-900 truncate">
                    {place.name}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">
                    {place.subtitle}
                  </div>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
