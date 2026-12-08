import { Router } from 'express';
import type { PlaceSuggestion } from '../../shared/geo.js';

export const suggestionsRouter = Router();

interface BuiltInPlace {
  name: string;
  subtitle: string;
  lat: number;
  lng: number;
  aliases?: string[];
}

const BUILTIN_PLACES: BuiltInPlace[] = [
  { name: 'New Delhi', subtitle: 'Delhi, India', lat: 28.6139, lng: 77.209, aliases: ['delhi', 'ndls'] },
  { name: 'Jaipur', subtitle: 'Rajasthan, India', lat: 26.9124, lng: 75.7873, aliases: ['pink city'] },
  { name: 'Ajmer', subtitle: 'Rajasthan, India', lat: 26.4499, lng: 74.6399 },
  { name: 'Pushkar', subtitle: 'Rajasthan, India', lat: 26.4897, lng: 74.5511 },
  { name: 'Udaipur', subtitle: 'Rajasthan, India', lat: 24.5854, lng: 73.7125 },
  { name: 'Jodhpur', subtitle: 'Rajasthan, India', lat: 26.2389, lng: 73.0243 },
  { name: 'Jaisalmer', subtitle: 'Rajasthan, India', lat: 26.9157, lng: 70.9083 },
  { name: 'Mount Abu', subtitle: 'Rajasthan, India', lat: 24.5926, lng: 72.7156 },
  { name: 'Bikaner', subtitle: 'Rajasthan, India', lat: 28.0229, lng: 73.3119 },
  { name: 'Agra', subtitle: 'Uttar Pradesh, India', lat: 27.1767, lng: 78.0081 },
  { name: 'Mumbai', subtitle: 'Maharashtra, India', lat: 19.076, lng: 72.8777, aliases: ['bombay'] },
  { name: 'Pune', subtitle: 'Maharashtra, India', lat: 18.5204, lng: 73.8567 },
  { name: 'Lonavala', subtitle: 'Maharashtra, India', lat: 18.7557, lng: 73.4091 },
  { name: 'Goa', subtitle: 'India', lat: 15.2993, lng: 74.124, aliases: ['panaji', 'baga', 'calangute'] },
  { name: 'Bengaluru', subtitle: 'Karnataka, India', lat: 12.9716, lng: 77.5946, aliases: ['bangalore'] },
  { name: 'Mysuru', subtitle: 'Karnataka, India', lat: 12.2958, lng: 76.6394, aliases: ['mysore'] },
  { name: 'Coorg (Madikeri)', subtitle: 'Karnataka, India', lat: 12.4244, lng: 75.7382, aliases: ['coorg', 'kodagu'] },
  { name: 'Hampi', subtitle: 'Karnataka, India', lat: 15.335, lng: 76.46 },
  { name: 'Manali', subtitle: 'Himachal Pradesh, India', lat: 32.2432, lng: 77.1892 },
  { name: 'Shimla', subtitle: 'Himachal Pradesh, India', lat: 31.1048, lng: 77.1734 },
  { name: 'Kasol', subtitle: 'Himachal Pradesh, India', lat: 32.01, lng: 77.315 },
  { name: 'Dharamshala', subtitle: 'Himachal Pradesh, India', lat: 32.219, lng: 76.3234, aliases: ['mcleodganj'] },
  { name: 'Spiti Valley', subtitle: 'Himachal Pradesh, India', lat: 32.2461, lng: 78.0349, aliases: ['kaza'] },
  { name: 'Leh', subtitle: 'Ladakh, India', lat: 34.1526, lng: 77.5771, aliases: ['ladakh'] },
  { name: 'Srinagar', subtitle: 'Jammu & Kashmir, India', lat: 34.0837, lng: 74.7973, aliases: ['kashmir'] },
  { name: 'Gulmarg', subtitle: 'Jammu & Kashmir, India', lat: 34.0484, lng: 74.3805 },
  { name: 'Rishikesh', subtitle: 'Uttarakhand, India', lat: 30.0869, lng: 78.2676 },
  { name: 'Haridwar', subtitle: 'Uttarakhand, India', lat: 29.9457, lng: 78.1642 },
  { name: 'Mussoorie', subtitle: 'Uttarakhand, India', lat: 30.4598, lng: 78.0644 },
  { name: 'Nainital', subtitle: 'Uttarakhand, India', lat: 29.3919, lng: 79.4542 },
  { name: 'Varanasi', subtitle: 'Uttar Pradesh, India', lat: 25.3176, lng: 82.9739, aliases: ['banaras', 'kashi'] },
  { name: 'Patna', subtitle: 'Bihar, India', lat: 25.5941, lng: 85.1376, aliases: ['iit patna', 'bihta'] },
  { name: 'Bodh Gaya', subtitle: 'Bihar, India', lat: 24.6961, lng: 84.9869 },
  { name: 'Kolkata', subtitle: 'West Bengal, India', lat: 22.5726, lng: 88.3639, aliases: ['calcutta'] },
  { name: 'Darjeeling', subtitle: 'West Bengal, India', lat: 27.041, lng: 88.2663 },
  { name: 'Gangtok', subtitle: 'Sikkim, India', lat: 27.3314, lng: 88.6138 },
  { name: 'Shillong', subtitle: 'Meghalaya, India', lat: 25.5788, lng: 91.8933 },
  { name: 'Guwahati', subtitle: 'Assam, India', lat: 26.1445, lng: 91.7362 },
  { name: 'Chennai', subtitle: 'Tamil Nadu, India', lat: 13.0827, lng: 80.2707, aliases: ['madras'] },
  { name: 'Pondicherry', subtitle: 'Puducherry, India', lat: 11.9416, lng: 79.8083, aliases: ['puducherry'] },
  { name: 'Ooty', subtitle: 'Tamil Nadu, India', lat: 11.4102, lng: 76.695 },
  { name: 'Kodaikanal', subtitle: 'Tamil Nadu, India', lat: 10.2381, lng: 77.4892 },
  { name: 'Hyderabad', subtitle: 'Telangana, India', lat: 17.385, lng: 78.4867 },
  { name: 'Kochi', subtitle: 'Kerala, India', lat: 9.9312, lng: 76.2673, aliases: ['cochin'] },
  { name: 'Munnar', subtitle: 'Kerala, India', lat: 10.0889, lng: 77.0595 },
  { name: 'Alleppey', subtitle: 'Kerala, India', lat: 9.4981, lng: 76.3388, aliases: ['alappuzha'] },
  { name: 'Ahmedabad', subtitle: 'Gujarat, India', lat: 23.0225, lng: 72.5714 },
  { name: 'Chandigarh', subtitle: 'India', lat: 30.7333, lng: 76.7794 },
  { name: 'Amritsar', subtitle: 'Punjab, India', lat: 31.634, lng: 74.8723 },
  { name: 'London', subtitle: 'United Kingdom', lat: 51.5072, lng: -0.1276 },
  { name: 'Paris', subtitle: 'France', lat: 48.8566, lng: 2.3522 },
  { name: 'Tokyo', subtitle: 'Japan', lat: 35.6762, lng: 139.6503 },
  { name: 'Singapore', subtitle: 'Singapore', lat: 1.3521, lng: 103.8198 },
  { name: 'Bangkok', subtitle: 'Thailand', lat: 13.7563, lng: 100.5018 },
  { name: 'Dubai', subtitle: 'United Arab Emirates', lat: 25.2048, lng: 55.2708 },
  { name: 'New York', subtitle: 'United States', lat: 40.7128, lng: -74.006 },
  { name: 'Bali (Denpasar)', subtitle: 'Indonesia', lat: -8.6705, lng: 115.2126, aliases: ['bali', 'ubud'] },
];

const placeCache = new Map<string, { expiresAt: number; results: PlaceSuggestion[] }>();

function matchBuiltInPlaces(query: string): PlaceSuggestion[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];

  const scored: Array<{ score: number; place: BuiltInPlace }> = [];
  for (const place of BUILTIN_PLACES) {
    const nameLower = place.name.toLowerCase();
    const subLower = place.subtitle.toLowerCase();
    const aliases = place.aliases ?? [];

    let score = 0;
    if (nameLower === q || aliases.includes(q)) score = 100;
    else if (nameLower.startsWith(q)) score = 90;
    else if (aliases.some((a) => a.startsWith(q))) score = 80;
    else if (nameLower.includes(q)) score = 70;
    else if (aliases.some((a) => a.includes(q)) || subLower.includes(q)) score = 50;

    if (score > 0) {
      scored.push({ score, place });
    }
  }

  return scored
    .sort((a, b) => b.score - a.score || a.place.name.localeCompare(b.place.name))
    .slice(0, 6)
    .map(({ place }) => ({
      name: place.name,
      subtitle: place.subtitle,
      fullLabel: `${place.name}, ${place.subtitle}`,
      lat: place.lat,
      lng: place.lng,
      source: 'builtin',
    }));
}

export function lookupBuiltInCoordinates(
  cityName: string
): { lat: number; lng: number } | null {
  const key = cityName.trim().toLowerCase();
  if (!key) return null;

  for (const p of BUILTIN_PLACES) {
    if (p.name.toLowerCase() === key || p.aliases?.includes(key)) {
      return { lat: p.lat, lng: p.lng };
    }
  }
  for (const p of BUILTIN_PLACES) {
    const nameLower = p.name.toLowerCase();
    if (key.includes(nameLower) || nameLower.includes(key)) {
      return { lat: p.lat, lng: p.lng };
    }
  }
  return null;
}

async function queryOsmPlaces(query: string): Promise<PlaceSuggestion[]> {
  const q = query.trim();
  if (q.length < 2) return [];

  const cacheKey = q.toLowerCase();
  const cached = placeCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.results;
  }

  // Try Photon (fast OSM autocomplete) first, then Nominatim
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    const photonUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=6&lang=en`;
    const resp = await fetch(photonUrl, {
      headers: { 'User-Agent': 'TripSplit-App/1.0' },
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (resp.ok) {
      const json = (await resp.json()) as {
        features?: Array<{
          geometry?: { coordinates?: [number, number] };
          properties?: {
            name?: string;
            city?: string;
            state?: string;
            country?: string;
            county?: string;
          };
        }>;
      };
      const features = json.features ?? [];
      const mapped: PlaceSuggestion[] = [];
      const seen = new Set<string>();

      for (const f of features) {
        const coords = f.geometry?.coordinates;
        const props = f.properties;
        if (!coords || !props) continue;
        const name = (props.name || props.city || '').trim();
        if (!name) continue;
        const subParts = [props.city !== name ? props.city : null, props.state, props.country]
          .filter(Boolean)
          .map(String);
        const subtitle = subParts.join(', ') || 'Location';
        const dedupeKey = `${name.toLowerCase()}|${subtitle.toLowerCase()}`;
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);

        mapped.push({
          name,
          subtitle,
          fullLabel: subParts.length > 0 ? `${name}, ${subtitle}` : name,
          lat: Number(coords[1]),
          lng: Number(coords[0]),
          source: 'osm',
        });
      }

      if (mapped.length > 0) {
        placeCache.set(cacheKey, {
          expiresAt: Date.now() + 10 * 60 * 1000,
          results: mapped,
        });
        return mapped;
      }
    }
  } catch {
    // Fallback to Nominatim below
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3500);
    const url = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=6&q=${encodeURIComponent(q)}`;
    const response = await fetch(url, {
      headers: { 'User-Agent': 'TripSplit-HackathonApp/1.0' },
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (response.ok) {
      const data = (await response.json()) as Array<{
        lat: string;
        lon: string;
        name?: string;
        display_name: string;
        address?: {
          city?: string;
          town?: string;
          village?: string;
          state?: string;
          country?: string;
        };
      }>;
      const mapped: PlaceSuggestion[] = data.map((item) => {
        const shortName =
          item.name ||
          item.address?.city ||
          item.address?.town ||
          item.address?.village ||
          item.display_name.split(',')[0].trim();
        const subParts = [item.address?.state, item.address?.country].filter(Boolean);
        const subtitle =
          subParts.join(', ') ||
          item.display_name.split(',').slice(1, 3).join(',').trim();
        return {
          name: shortName,
          subtitle,
          fullLabel: subtitle ? `${shortName}, ${subtitle}` : shortName,
          lat: Number(item.lat),
          lng: Number(item.lon),
          source: 'osm',
        };
      });

      placeCache.set(cacheKey, {
        expiresAt: Date.now() + 10 * 60 * 1000,
        results: mapped,
      });
      return mapped;
    }
  } catch {
    // Graceful fallback
  }

  return [];
}

export async function searchPlaces(query: string): Promise<PlaceSuggestion[]> {
  const builtIn = matchBuiltInPlaces(query);
  const osm = await queryOsmPlaces(query);

  const combined: PlaceSuggestion[] = [];
  const seen = new Set<string>();

  for (const item of [...builtIn, ...osm]) {
    const key = `${item.name.toLowerCase()}|${item.subtitle.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    combined.push(item);
    if (combined.length >= 7) break;
  }

  return combined;
}

export async function geocodePlaceBestEffort(
  query: string
): Promise<{ lat: number; lng: number } | null> {
  const builtIn = lookupBuiltInCoordinates(query);
  if (builtIn) return builtIn;

  const osm = await queryOsmPlaces(query);
  if (osm[0]) {
    return { lat: osm[0].lat, lng: osm[0].lng };
  }
  return null;
}

interface StopSuggestion {
  city: string;
  source: 'gemini' | 'curated';
  placesToVisit: string[];
  localFood: string[];
  travelTips: string;
}

const CURATED_SUGGESTIONS: Record<string, Omit<StopSuggestion, 'city' | 'source'>> = {
  'new delhi': {
    placesToVisit: ['India Gate & Kartavya Path', 'Humayun’s Tomb', 'Qutub Minar', 'Chandni Chowk'],
    localFood: ['Paranthe Wali Gali parathas', 'Chole Bhature', 'Old Delhi Jalebi & Kebabs'],
    travelTips: 'Use Delhi Metro to skip peak traffic; reach NDLS 30 minutes early for morning trains.',
  },
  jaipur: {
    placesToVisit: ['Amer Fort', 'Hawa Mahal', 'City Palace & Jantar Mantar', 'Nahargarh Sunset Point'],
    localFood: ['Dal Baati Churma', 'Pyaz Kachori at Rawat', 'Ghewar & Lassi on MI Road'],
    travelTips: 'Book Amer Fort morning slot before 10 AM to beat heat and crowds.',
  },
  ajmer: {
    placesToVisit: ['Ajmer Sharif Dargah', 'Ana Sagar Lake', 'Adhai Din Ka Jhonpra'],
    localFood: ['Kadhi Kachori', 'Sohan Halwa', 'Rajasthani Mawa Lassi'],
    travelTips: 'Great 3–5 hour midway stop between Jaipur and Pushkar via NH-48.',
  },
  pushkar: {
    placesToVisit: ['Pushkar Lake & 52 Ghats', 'Brahma Temple', 'Savitri Mata Ropeway'],
    localFood: ['Malpua & Rabri', 'Falafel wraps at rooftop cafes', 'Masala Chai by the ghats'],
    travelTips: 'Renting scooters makes sunset viewpoints and nearby desert trails super affordable.',
  },
  udaipur: {
    placesToVisit: ['City Palace', 'Lake Pichola Boat Ride', 'Saheliyon-ki-Bari', 'Monsoon Palace'],
    localFood: ['Gatte ki Sabzi', 'Mirchi Bada', 'Lakeview dinner at Ambrai Ghat'],
    travelTips: 'Walkable old-city lanes around Gangaur Ghat; reserve sunset boat tickets by 4 PM.',
  },
};

function getFallbackSuggestion(city: string): StopSuggestion {
  const key = city.trim().toLowerCase();
  for (const [known, data] of Object.entries(CURATED_SUGGESTIONS)) {
    if (key.includes(known) || known.includes(key)) {
      return { city, source: 'curated', ...data };
    }
  }
  return {
    city,
    source: 'curated',
    placesToVisit: [
      `${city} Historic Old Town / Main Square`,
      `${city} Top Scenic Viewpoint`,
      `Local Museum or Cultural Market in ${city}`,
    ],
    localFood: [
      `Regional specialty thali / street food in ${city}`,
      `Popular local cafe or bakery near transit hub`,
    ],
    travelTips: `Keep group transit tickets and shared stay receipts in TripSplit for instant splitting in ${city}.`,
  };
}

suggestionsRouter.get('/places', async (req, res) => {
  const query = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (!query) {
    res.json({ places: [] });
    return;
  }
  const places = await searchPlaces(query);
  res.json({ places });
});

suggestionsRouter.get('/geocode', async (req, res) => {
  const query = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (!query) {
    res.status(400).json({ error: 'Query parameter q is required.' });
    return;
  }

  const coords = await geocodePlaceBestEffort(query);
  if (coords) {
    res.json({ query, ...coords, source: 'resolved' });
    return;
  }
  res.json({ query, lat: null, lng: null, source: 'unavailable' });
});

suggestionsRouter.get('/stop', async (req, res) => {
  const city = typeof req.query.city === 'string' ? req.query.city.trim() : '';
  if (!city) {
    res.status(400).json({ error: 'Query parameter city is required.' });
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    res.json({ suggestion: getFallbackSuggestion(city) });
    return;
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    const prompt = `Return strictly valid JSON with keys "placesToVisit" (array of 3-4 short strings), "localFood" (array of 3 short strings), and "travelTips" (1 concise sentence) for travelers visiting "${city}".`;

    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json' },
        }),
      }
    );
    clearTimeout(timeout);

    if (resp.ok) {
      const json = (await resp.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text;
      if (rawText) {
        const parsed = JSON.parse(rawText) as Partial<StopSuggestion>;
        if (
          Array.isArray(parsed.placesToVisit) &&
          Array.isArray(parsed.localFood) &&
          typeof parsed.travelTips === 'string'
        ) {
          res.json({
            suggestion: {
              city,
              source: 'gemini',
              placesToVisit: parsed.placesToVisit.slice(0, 4),
              localFood: parsed.localFood.slice(0, 4),
              travelTips: parsed.travelTips,
            },
          });
          return;
        }
      }
    }
  } catch {
    // Graceful fallback
  }

  res.json({ suggestion: getFallbackSuggestion(city) });
});
