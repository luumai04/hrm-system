export interface GeocodeResult {
  label: string;
  lat: number;
  lng: number;
}

export interface Geocoder {
  search(address: string): Promise<GeocodeResult[]>;
}

// Adapter cho OpenStreetMap Nominatim. Lỗi mạng trả danh sách rỗng để người dùng đặt ghim thủ công (BR-LVO-13).
export function createNominatimGeocoder(): Geocoder {
  return {
    async search(address) {
      const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&countrycodes=vn&q=${encodeURIComponent(address)}`;
      try {
        const response = await fetch(url, { headers: { 'User-Agent': 'HRM-DATN/1.0' }, signal: AbortSignal.timeout(5000) });
        if (!response.ok) return [];
        const rows = (await response.json()) as { display_name: string; lat: string; lon: string }[];
        return rows.map((r) => ({ label: r.display_name, lat: Number(r.lat), lng: Number(r.lon) }));
      } catch {
        return [];
      }
    },
  };
}
