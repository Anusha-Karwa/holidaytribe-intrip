import type { DailyWeather, WeatherAdapter } from './types';

/** WMO weather code → short English summary. */
export function weatherSummary(code: number): string {
  if (code === 0) return 'Clear sky';
  if (code <= 3) return 'Partly cloudy';
  if (code <= 48) return 'Foggy';
  if (code <= 57) return 'Drizzle';
  if (code <= 67) return 'Rain';
  if (code <= 77) return 'Snow';
  if (code <= 82) return 'Rain showers';
  return 'Thunderstorms';
}

/** Open-Meteo daily forecast (free, no key). Real by default; falls back to `fallback` on error. */
export function openMeteoWeather(fallback: WeatherAdapter, fetchImpl: typeof fetch = fetch): WeatherAdapter {
  return {
    async getDaily(lat, lng, date): Promise<DailyWeather> {
      const url = new URL('https://api.open-meteo.com/v1/forecast');
      url.search = new URLSearchParams({
        latitude: String(lat),
        longitude: String(lng),
        daily: 'temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code',
        timezone: 'auto',
        start_date: date,
        end_date: date,
      }).toString();
      try {
        const res = await fetchImpl(url, { signal: AbortSignal.timeout(5000) });
        if (!res.ok) throw new Error(`open-meteo ${res.status}`);
        const j = (await res.json()) as {
          daily?: {
            temperature_2m_max?: number[];
            temperature_2m_min?: number[];
            precipitation_probability_max?: (number | null)[];
            weather_code?: number[];
          };
        };
        const d = j.daily;
        if (!d?.temperature_2m_max?.length) throw new Error('open-meteo: no data');
        const code = d.weather_code?.[0] ?? 0;
        return {
          date,
          tempMaxC: d.temperature_2m_max[0]!,
          tempMinC: d.temperature_2m_min?.[0] ?? d.temperature_2m_max[0]!,
          rainProbabilityMax: d.precipitation_probability_max?.[0] ?? 0,
          weatherCode: code,
          summary: weatherSummary(code),
          source: 'open-meteo',
        };
      } catch (err) {
        // Forecasts only cover ~16 days ahead; outside that (or offline) use the mock so screens still render.
        console.warn('[weather] Open-Meteo unavailable, using mock:', (err as Error).message);
        return fallback.getDaily(lat, lng, date);
      }
    },
  };
}
