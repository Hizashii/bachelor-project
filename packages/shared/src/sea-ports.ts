// The standard origin ports S&A's Import Sea price templates list for each Asian country.

export const STANDARD_SEA_PORTS: Record<string, readonly string[]> = {
  BD: ["Port of Chittagong (Chattogram)", "Mongla Port"],
  CN: [
    "Shanghai",
    "Ningbo-Zhoushan",
    "Shenzhen",
    "Guangzhou",
    "Qingdao",
    "Tianjin",
    "Hongkong",
    "Xiamen",
    "Dalian",
    "Beibu Gulf (Qinzhou)",
    "Lianyungang",
    "Rizhao",
    "Yingkou",
    "Zhanjiang",
    "Tangshan (Caofeidian)",
    "Jiangyin",
    "Shantou",
    "Fuzhou",
    "Nanjing",
    "Wuhan",
  ],
  ID: [
    "Port of Tanjung Priok (Jakarta)",
    "Port of Surabaya (Tanjung Perak)",
    "Port of Belawan (Medan)",
    "Port of Makassar",
  ],
  IN: [
    "Mumbai (Jawaharlal Nehru Port Trust - JNPT)",
    "Chennai (Chennai Port)",
    "Kolkata (Syama Prasad Mookerjee Port)",
    "Visakhapatnam (Visakhapatnam Port)",
    "Mundra (Mundra Port)",
  ],
  JP: [
    "Tokyo (Tokyo Bay Port)",
    "Yokohama (Port of Yokohama)",
    "Osaka (Port of Osaka)",
    "Kobe (Port of Kobe)",
    "Nagoya (Port of Nagoya)",
  ],
  KR: [
    "Busan (Port of Busan)",
    "Incheon (Port of Incheon)",
    "Gwangyang (Port of Gwangyang)",
    "Ulsan (Port of Ulsan)",
  ],
  LK: ["Port of Colombo", "Port of Hambantota", "Port of Trincomalee"],
  MY: [
    "Port Klang (Port of Klang)",
    "Penang (Port of Penang)",
    "Port of Tanjung Pelepas (PTP)",
    "Kuantan Port",
  ],
  PH: [
    "Port of Manila (Manila Port)",
    "Port of Cebu",
    "Port of Davao",
    "Port of Batangas",
  ],
  PK: ["Karachi Port", "Port Qasim", "Gwadar Port"],
  SG: ["Port of Singapore"],
  TH: [
    "Port of Laem Chabang",
    "Bangkok Port (Khlong Toei Port)",
    "Songkhla Port",
  ],
  TR: [
    "Port of Ambarlı (Istanbul)",
    "Port of Mersin",
    "Port of İzmir (Alsancak Port)",
    "Port of Gemlik",
    "Port of Derince",
    "Port of Samsun",
    "Port of Iskenderun",
  ],
  TW: [
    "Port of Kaohsiung",
    "Port of Taipei (Keelung Port)",
    "Port of Taichung",
  ],
  VN: [
    "Ho Chi Minh City (Saigon)",
    "Hai Phong (Cam Pha Terminal)",
    "Da Nang",
    "Quy Nhon",
  ],
};

// Port names are compared without case, spaces or punctuation, so a template that spells a
// port slightly differently (a missing bracket, an extra space) still matches.
export function portKey(name: string): string {
  return name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

const MIN_PREFIX = 5;

export function samePort(a: string, b: string): boolean {
  const first = portKey(a);
  const second = portKey(b);
  if (!first || !second) return false;
  if (first === second) return true;
  const [short, long] =
    first.length <= second.length ? [first, second] : [second, first];
  return short.length >= MIN_PREFIX && long.startsWith(short);
}

// The country whose standard ports best match a list of port names, or null when none do.
export function detectSeaCountry(cities: readonly string[]): string | null {
  let best: { code: string; hits: number } | null = null;
  for (const [code, ports] of Object.entries(STANDARD_SEA_PORTS)) {
    const hits = cities.filter((city) =>
      ports.some((port) => samePort(port, city)),
    ).length;
    if (hits > 0 && (!best || hits > best.hits)) best = { code, hits };
  }
  return best?.code ?? null;
}
