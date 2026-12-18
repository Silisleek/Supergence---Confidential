// SIS 1.0 — Public APIs Integration Engine
// Inspired by public-apis-master catalog
// Powers live on-screen information streams and agent research tools

import toolRegistry from '../tools/registry.js';
import { fetchPublicSource } from './publicSource.js';

export const PUBLIC_API_CATALOG = [
  {
    category: 'Science & Space',
    name: 'NASA APOD & Astronomy',
    description:
      'Daily astronomy discovery, cosmic imagery and astrophysical descriptions from NASA.',
    endpoint: 'https://api.nasa.gov/planetary/apod?api_key=DEMO_KEY',
    requiresKey: false,
    format: 'json',
  },
  {
    category: 'Weather & Atmosphere',
    name: 'Open-Meteo Precision Weather',
    description:
      'Real-time global weather, temperature, humidity, wind, and solar radiation with zero API key requirement.',
    endpoint:
      'https://api.open-meteo.com/v1/forecast?latitude=26.9124&longitude=75.7873&current_weather=true&hourly=temperature_2m,relativehumidity_2m',
    requiresKey: false,
    format: 'json',
  },
  {
    category: 'Finance & Crypto',
    name: 'CoinGecko Live Crypto Vitals',
    description:
      'Live spot prices, 24h market volume and price shifts for BTC, ETH, SOL, and top assets.',
    endpoint:
      'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,solana&vs_currencies=usd&include_24hr_change=true',
    requiresKey: false,
    format: 'json',
  },
  {
    category: 'Tech & Open Source',
    name: 'Hacker News Live Stream',
    description:
      'Top developer discussions, AI breakthroughs, and engineering posts from Y Combinator Hacker News.',
    endpoint: 'https://hacker-news.firebaseio.com/v0/topstories.json',
    requiresKey: false,
    format: 'json',
  },
  {
    category: 'Art & Design',
    name: 'Metropolitan Museum of Art',
    description:
      'Over 470,000 open-access artworks, exhibitions, and cultural artifacts with high-res public images.',
    endpoint: 'https://collectionapi.metmuseum.org/public/collection/v1/objects/436535',
    requiresKey: false,
    format: 'json',
  },
  {
    category: 'Art & Design',
    name: 'ColorAPI Palette Generator',
    description: 'Generates harmonic color schemes, hex conversions, and contrast ratios.',
    endpoint: 'https://www.thecolorapi.com/scheme?hex=9F7CEF&mode=analogic&count=5',
    requiresKey: false,
    format: 'json',
  },
];

export class PublicApisManager {
  constructor() {
    this.catalog = PUBLIC_API_CATALOG;
    this.cache = new Map();
    this._registerTool();
  }

  _registerTool() {
    try {
      toolRegistry.register({
        name: 'query_public_api',
        description:
          'Queries verified public APIs (NASA, Weather, Crypto, Tech, Art) to fetch live data into Supergence.',
        parameters: {
          category: {
            type: 'string',
            description:
              'Science & Space | Weather & Atmosphere | Finance & Crypto | Tech & Open Source | Art & Design',
          },
          customUrl: {
            type: 'string',
            description: 'Optional custom endpoint URL if not using standard catalog',
          },
        },
        required: ['category'],
        isDynamicSkill: true,
        execute: async (params) => {
          return await this.fetchApi(params.category, params.customUrl);
        },
      });
      console.log('[PublicApisManager] ✓ Registered query_public_api in tool registry');
    } catch (e) {
      console.warn('[PublicApisManager] Notice registering tool:', e.message);
    }
  }

  async fetchApi(categoryOrName, customUrl = null) {
    const query = String(categoryOrName || '').toLowerCase();
    const target = this.catalog.find(
      (c) => c.name.toLowerCase().includes(query) || c.category.toLowerCase().includes(query),
    );

    if (!customUrl && !target) {
      return {
        success: false,
        statusCode: 404,
        source: 'unavailable',
        error: 'No public API matches that category.',
      };
    }

    const url = customUrl || target.endpoint;
    const cached = this.cache.get(url);
    if (cached && Date.now() - cached.timestamp < 120000) {
      return { success: true, source: 'cache', url, data: cached.data };
    }

    try {
      const response = await fetchPublicSource(url, { maxBytes: 2 * 1024 * 1024 });
      if (response.status < 200 || response.status >= 300) {
        return {
          success: false,
          statusCode: 502,
          source: 'unavailable',
          url,
          error: `HTTP ${response.status} from ${url}`,
        };
      }
      const data = JSON.parse(response.content);
      this.cache.set(url, { timestamp: Date.now(), data });
      return { success: true, source: 'live_network', url, data };
    } catch (err) {
      return {
        success: false,
        statusCode: 502,
        source: 'unavailable',
        url,
        error: err.message || 'Public API is unavailable.',
      };
    }
  }

  getCatalog() {
    return this.catalog;
  }
}

const publicApisManager = new PublicApisManager();
export default publicApisManager;
