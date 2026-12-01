import { useState } from "react";
import {
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  Droplets,
  MapPin,
  Moon,
  Sun,
  Wind,
} from "lucide-react";
import type { WeatherForecastData } from "../types";

function renderWeatherIcon(code: number, isDay = true, className = "w-5 h-5") {
  if (code >= 95) return <CloudLightning className={`${className} text-amber-300`} />;
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) {
    return <CloudRain className={`${className} text-sky-300`} />;
  }
  if ((code >= 71 && code <= 77) || (code >= 85 && code <= 86)) {
    return <CloudSnow className={`${className} text-cyan-100`} />;
  }
  if (code === 45 || code === 48) {
    return <CloudFog className={`${className} text-slate-200`} />;
  }
  if (code >= 2 && code <= 3) {
    return <Cloud className={`${className} text-sky-100`} />;
  }
  return isDay ? (
    <Sun className={`${className} text-amber-300`} />
  ) : (
    <Moon className={`${className} text-sky-200`} />
  );
}

function toDisplayTemp(tempC: number, unit: "C" | "F"): number {
  return unit === "F" ? Math.round((tempC * 9) / 5 + 32) : Math.round(tempC);
}

export function WeatherWidget({ weather }: { weather: WeatherForecastData }) {
  const [unit, setUnit] = useState<"C" | "F">("C");

  return (
    <div className="mt-2.5 rounded-2xl overflow-hidden border border-sky-200/80 bg-gradient-to-br from-[#0F3156] via-[#134272] to-[#0B5589] text-white shadow-sm">
      <div className="px-4 py-3 flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-sky-200">
            <MapPin className="w-3.5 h-3.5 text-sky-300 shrink-0" />
            <span className="truncate max-w-[200px] sm:max-w-xs">
              {weather.locationLabel}
            </span>
          </div>
          <div className="mt-1 flex items-baseline gap-2.5">
            <span className="text-3xl font-display font-semibold tracking-tight font-mono-nums">
              {toDisplayTemp(weather.temperatureC, unit)}&deg;{unit}
            </span>
            <span className="text-xs font-medium text-sky-100">
              {weather.condition}
            </span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-sky-200/90">
            <span>Feels {toDisplayTemp(weather.feelsLikeC, unit)}&deg;</span>
            <span className="inline-flex items-center gap-1">
              <Droplets className="w-3 h-3 text-sky-300" />
              {weather.humidity}%
            </span>
            <span className="inline-flex items-center gap-1">
              <Wind className="w-3 h-3 text-sky-300" />
              {weather.windKmh} km/h
            </span>
          </div>
        </div>

        <div className="flex flex-col items-end gap-2 shrink-0">
          <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center">
            {renderWeatherIcon(weather.weatherCode, weather.isDay, "w-6 h-6")}
          </div>
          <button
            type="button"
            onClick={() => setUnit((u) => (u === "C" ? "F" : "C"))}
            className="rounded-lg bg-white/10 hover:bg-white/20 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-sky-100 transition cursor-pointer"
          >
            &deg;{unit} / &deg;{unit === "C" ? "F" : "C"}
          </button>
        </div>
      </div>

      {weather.hourly.length > 0 && (
        <div className="px-4 py-2 bg-black/15 border-t border-white/10 grid grid-cols-6 gap-1 text-center">
          {weather.hourly.slice(0, 6).map((h, i) => (
            <div key={`${h.timeLabel}-${i}`} className="flex flex-col items-center gap-0.5">
              <span className="text-[10px] text-sky-200/80">{h.timeLabel}</span>
              {renderWeatherIcon(h.code, weather.isDay, "w-3.5 h-3.5")}
              <span className="text-[11px] font-medium font-mono-nums">
                {toDisplayTemp(h.tempC, unit)}&deg;
              </span>
            </div>
          ))}
        </div>
      )}

      {weather.daily.length > 0 && (
        <div className="px-4 py-2 bg-black/25 border-t border-white/10 grid grid-cols-3 gap-2">
          {weather.daily.slice(0, 3).map((d, i) => (
            <div
              key={`${d.dayLabel}-${i}`}
              className="flex items-center justify-between text-[11px] bg-white/5 rounded-lg px-2 py-1"
            >
              <span className="font-medium text-sky-100 truncate">{d.dayLabel}</span>
              <span className="flex items-center gap-1 font-mono-nums text-sky-200 shrink-0">
                {renderWeatherIcon(d.code, true, "w-3 h-3")}
                <span>
                  {toDisplayTemp(d.tempMaxC, unit)}&deg;/
                  {toDisplayTemp(d.tempMinC, unit)}&deg;
                </span>
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
