'use strict';

// Audio clips, YouTube blind-audio verification, and AI media search for
// question banks. Designed with zero required third-party dependencies so it
// works identically in production and in lightweight unit tests.

const crypto = require('crypto');
const dns = require('dns').promises;
const net = require('net');
const http = require('http');
const https = require('https');
const { GameError } = require('./errors');

let ipaddr = null;
try { ipaddr = require('ipaddr.js'); } catch { /* pure-Node fallback below */ }

const MAX_AUDIO_BYTES = 3 * 1024 * 1024; // 3 MB (~3 min MP3 at 128 kbps)
const TIMEOUT_MS = 10_000;
const MAX_REDIRECTS = 3;
const DEFAULT_DURATION = 18;
const MIN_DURATION = 5;
const MAX_DURATION = 60;
const MAX_START = 7200;
const USER_AGENT = 'AlabAlShillaBot/1.0 (+https://herd-game-hf2y.onrender.com) question-bank-media';
const BROWSER_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

/* ---------- SSRF-safe IP checking ---------- */

function isPrivateIpv4(address) {
  const parts = address.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b, c] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a === 169 && b === 254) return true; // link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a === 198 && b === 51 && c === 100) return true;
  if (a === 203 && b === 0 && c === 113) return true;
  if (a >= 224) return true; // multicast / reserved
  return false;
}

/** Is this address inside a private, local, or reserved network? Fails closed. */
function isPrivateIp(address) {
  if (!net.isIP(address)) return true;
  if (ipaddr) {
    const ip = ipaddr.process(address);
    if (ip.range() !== 'unicast') return true;
    return ip.kind() === 'ipv6' && !ip.match(ipaddr.IPv6.parse('2000::'), 3);
  }
  const lower = String(address).toLowerCase();
  if (net.isIPv4(lower)) return isPrivateIpv4(lower);
  const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPrivateIpv4(mapped[1]);
  // Globally routable IPv6 lives in 2000::/3 (first hextet 0x2000..0x3fff), excluding 2001:db8::/32.
  const first = lower.split(':')[0];
  const val = parseInt(first, 16);
  if (!Number.isFinite(val) || val < 0x2000 || val > 0x3fff) return true;
  if (/^2001:0?db8:/i.test(lower)) return true;
  return false;
}

async function safeAddress(hostname) {
  const records = net.isIP(hostname)
    ? [{ address: hostname, family: net.isIP(hostname) }]
    : await dns.lookup(hostname, { all: true });
  if (!records.length) throw new GameError('ما لقينا موقع الملف الصوتي');
  if (process.env.IMAGE_ALLOW_PRIVATE !== '1' && records.some((r) => isPrivateIp(r.address))) {
    throw new GameError('رابط الصوت مو مسموح');
  }
  return records[0];
}

function getOnce(url, record, { accept = '*/*', ua = USER_AGENT, extraHeaders = {} } = {}) {
  return new Promise((resolve, reject) => {
    const lib = url.protocol === 'https:' ? https : http;
    const req = lib.get(url, {
      headers: { 'user-agent': ua, accept, ...extraHeaders },
      lookup: (host, opts, cb) => (opts?.all ? cb(null, [record]) : cb(null, record.address, record.family)),
      timeout: TIMEOUT_MS,
    }, (res) => resolve(res));
    req.on('timeout', () => req.destroy(new GameError('التحميل تأخر')));
    req.on('error', reject);
  });
}

async function fetchBuffer(link, { maxBytes = MAX_AUDIO_BYTES, accept = '*/*', ua = USER_AGENT, extraHeaders = {}, errorLabel = 'الملف' } = {}) {
  let url;
  try {
    url = new URL(String(link));
  } catch {
    throw new GameError(`رابط ${errorLabel} غلط`);
  }
  const deadline = Date.now() + 2 * TIMEOUT_MS;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!['http:', 'https:'].includes(url.protocol)) throw new GameError(`رابط ${errorLabel} لازم يبدأ بـ http أو https`);
    const hostname = url.hostname.replace(/^\[|\]$/g, '');
    const record = await safeAddress(hostname);
    const res = await getOnce(url, record, { accept, ua, extraHeaders });
    if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
      res.resume();
      url = new URL(res.headers.location, url);
      continue;
    }
    if (res.statusCode !== 200) {
      res.resume();
      const err = new GameError(`الموقع رفض يعطينا ${errorLabel} (${res.statusCode})`);
      err.statusCode = res.statusCode;
      throw err;
    }
    if (Number(res.headers['content-length']) > maxBytes) {
      res.resume();
      throw new GameError(`${errorLabel} كبير، بالكثير ${Math.round(maxBytes / (1024 * 1024))} ميجا`);
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of res) {
      size += chunk.length;
      if (size > maxBytes) {
        res.destroy();
        throw new GameError(`${errorLabel} كبير، بالكثير ${Math.round(maxBytes / (1024 * 1024))} ميجا`);
      }
      if (Date.now() > deadline) {
        res.destroy();
        throw new GameError(`تحميل ${errorLabel} تأخر`);
      }
      chunks.push(chunk);
    }
    return {
      buffer: Buffer.concat(chunks),
      contentType: String(res.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase(),
    };
  }
  throw new GameError('الرابط يحوّل كثير');
}

/* ---------- YouTube parsing & verification ---------- */

const YT_ID = /^[A-Za-z0-9_-]{11}$/;

/** Parses YouTube timestamp query params like "45", "90s", "1m30s", "1h2m3s". */
function parseTimestamp(raw) {
  if (raw === undefined || raw === null || raw === '') return null;
  const s = String(raw).trim().toLowerCase();
  if (/^\d+$/.test(s)) return Number(s);
  const m = s.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
  if (!m || (!m[1] && !m[2] && !m[3])) return null;
  return (Number(m[1] || 0) * 3600) + (Number(m[2] || 0) * 60) + Number(m[3] || 0);
}

/** Extracts an 11-char YouTube video ID and optional start timestamp from a URL or ID. */
function parseYouTube(input) {
  const raw = String(input ?? '').trim();
  if (!raw) return null;
  if (YT_ID.test(raw)) return { id: raw, startFromUrl: null };
  let url;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  let id = null;
  if (host === 'youtu.be') {
    id = url.pathname.split('/').filter(Boolean)[0] ?? null;
  } else if (['youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtube-nocookie.com'].includes(host)) {
    if (url.pathname === '/watch') id = url.searchParams.get('v');
    else {
      const segs = url.pathname.split('/').filter(Boolean);
      if (['embed', 'shorts', 'live', 'v'].includes(segs[0])) id = segs[1] ?? null;
    }
  }
  if (!id || !YT_ID.test(id)) return null;
  const startFromUrl = parseTimestamp(url.searchParams.get('t') ?? url.searchParams.get('start'));
  return { id, startFromUrl };
}

function clampAudioTiming(start, duration) {
  const s = Number(start);
  const d = Number(duration);
  return {
    start: Number.isFinite(s) && s >= 0 ? Math.min(MAX_START, Math.floor(s)) : 0,
    duration: Number.isFinite(d) && d > 0 ? Math.max(MIN_DURATION, Math.min(MAX_DURATION, Math.floor(d))) : DEFAULT_DURATION,
  };
}

/** Verifies a YouTube video exists and allows embedding via YouTube's oEmbed endpoint. */
async function verifyYouTube(id) {
  if (!YT_ID.test(String(id ?? ''))) throw new GameError('رابط اليوتيوب غير صالح');
  if (process.env.MEDIA_SKIP_VERIFY === '1') {
    return { id, title: '', author: '', thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg` };
  }
  const oembed = `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}&format=json`;
  try {
    const { buffer } = await fetchBuffer(oembed, { maxBytes: 256 * 1024, accept: 'application/json', errorLabel: 'مقطع اليوتيوب' });
    const data = JSON.parse(buffer.toString('utf8'));
    return {
      id,
      title: String(data.title ?? ''),
      author: String(data.author_name ?? ''),
      thumbnail: String(data.thumbnail_url ?? `https://i.ytimg.com/vi/${id}/hqdefault.jpg`),
    };
  } catch (err) {
    if (err instanceof GameError && [400, 401, 403, 404].includes(err.statusCode)) {
      throw new GameError('مقطع اليوتيوب غير موجود أو ما يسمح بالتشغيل داخل الموقع — جرّب رابط ثاني');
    }
    throw new GameError('تعذّر التحقق من مقطع اليوتيوب حالياً — جرّب رابط ثاني');
  }
}

/* ---------- Direct audio files (MP3 / OGG / WAV / M4A / WebM) ---------- */

const AUDIO_MIMES = new Set(['audio/mpeg', 'audio/mp3', 'audio/ogg', 'audio/wav', 'audio/x-wav', 'audio/mp4', 'audio/x-m4a', 'audio/aac', 'audio/webm']);

/** Sniffs audio format from magic bytes so non-audio files are always rejected. */
function detectAudioMime(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  if (buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) return 'audio/mpeg'; // ID3v2 MP3
  if (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0) return 'audio/mpeg'; // MPEG frame sync
  if (buf[0] === 0x4f && buf[1] === 0x67 && buf[2] === 0x67 && buf[3] === 0x53) return 'audio/ogg'; // OggS
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WAVE') return 'audio/wav';
  if (buf.subarray(4, 8).toString('ascii') === 'ftyp') return 'audio/mp4'; // M4A / MP4 audio
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return 'audio/webm'; // EBML / WebM
  if (buf.subarray(0, 4).toString('ascii') === 'fLaC') return 'audio/flac';
  return null;
}

function audioFromBase64(text) {
  const raw = String(text ?? '').trim();
  const data = raw.replace(/^data:audio\/[\w.+-]+;base64,/, '');
  const buffer = Buffer.from(data, 'base64');
  if (!buffer.length) throw new GameError('ملف الصوت فاضي');
  if (buffer.length > MAX_AUDIO_BYTES) throw new GameError('ملف الصوت كبير، بالكثير 3 ميجا');
  return buffer;
}

async function prepareAudio({ url, base64 }) {
  let buffer;
  let contentType = '';
  if (base64) {
    buffer = audioFromBase64(base64);
  } else {
    const out = await fetchBuffer(url, {
      maxBytes: MAX_AUDIO_BYTES,
      accept: 'audio/*, application/octet-stream',
      errorLabel: 'الصوت',
    });
    buffer = out.buffer;
    contentType = out.contentType;
    if (contentType && !AUDIO_MIMES.has(contentType) && contentType !== 'application/octet-stream' && !contentType.startsWith('audio/')) {
      throw new GameError('الرابط مو ملف صوتي مباشر (لازم MP3 أو M4A أو OGG أو WAV)');
    }
  }
  const mime = detectAudioMime(buffer);
  if (!mime) throw new GameError('الملف مو صوت نقدر نشغّله (يدعم MP3 و M4A و OGG و WAV)');
  return { id: crypto.randomBytes(12).toString('hex'), data: buffer, mime };
}

const audioUrl = (id) => `/bank-audio/${id}`;

/* ---------- AI Media Search (YouTube, Archive.org audio, Wikimedia images) ---------- */

function parseClockDuration(text) {
  const parts = String(text ?? '').trim().split(':').map(Number);
  if (!parts.length || parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

function suggestClipStart(durationSeconds) {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 35) return 0;
  if (durationSeconds < 90) return 15;
  if (durationSeconds < 240) return 35;
  return 50;
}

/** Extracts videoRenderer entries from YouTube's ytInitialData JSON object. */
function extractYouTubeResults(data, limit = 6) {
  const out = [];
  const seen = new Set();
  const walk = (node) => {
    if (!node || typeof node !== 'object' || out.length >= limit * 2) return;
    if (node.videoRenderer && typeof node.videoRenderer === 'object') {
      const v = node.videoRenderer;
      const id = v.videoId;
      if (YT_ID.test(String(id ?? '')) && !seen.has(id)) {
        seen.add(id);
        const title = v.title?.runs?.map((r) => r.text).join('') ?? v.title?.simpleText ?? '';
        const channel = v.ownerText?.runs?.map((r) => r.text).join('') ?? '';
        const duration = v.lengthText?.simpleText ?? '';
        const durationSeconds = parseClockDuration(duration);
        out.push({
          youtube_id: id,
          youtube_url: `https://www.youtube.com/watch?v=${id}`,
          title: title.trim(),
          channel: channel.trim(),
          duration,
          duration_seconds: durationSeconds,
          suggested_start: suggestClipStart(durationSeconds),
          suggested_duration: DEFAULT_DURATION,
          thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
        });
      }
      return;
    }
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
    } else {
      for (const val of Object.values(node)) walk(val);
    }
  };
  walk(data);
  return out;
}

function parseYouTubeSearchHtml(html, limit = 6) {
  const patterns = [
    /var\s+ytInitialData\s*=\s*(\{[\s\S]*?\});\s*<\/script>/,
    /window\["ytInitialData"\]\s*=\s*(\{[\s\S]*?\});/,
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (!m) continue;
    try {
      return extractYouTubeResults(JSON.parse(m[1]), limit);
    } catch { /* try next */ }
  }
  return [];
}

async function searchYouTube(query, limit = 6) {
  const max = Math.max(1, Math.min(10, Number(limit) || 6));
  const apiKey = process.env.YOUTUBE_API_KEY;
  if (apiKey) {
    const apiUrl = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoEmbeddable=true&maxResults=${max}&q=${encodeURIComponent(query)}&key=${encodeURIComponent(apiKey)}`;
    const { buffer } = await fetchBuffer(apiUrl, { maxBytes: 512 * 1024, accept: 'application/json', errorLabel: 'نتائج يوتيوب' });
    const data = JSON.parse(buffer.toString('utf8'));
    return (data.items ?? []).filter((it) => YT_ID.test(it?.id?.videoId ?? '')).map((it) => ({
      youtube_id: it.id.videoId,
      youtube_url: `https://www.youtube.com/watch?v=${it.id.videoId}`,
      title: String(it.snippet?.title ?? ''),
      channel: String(it.snippet?.channelTitle ?? ''),
      duration: null,
      duration_seconds: null,
      suggested_start: 35,
      suggested_duration: DEFAULT_DURATION,
      thumbnail: `https://i.ytimg.com/vi/${it.id.videoId}/hqdefault.jpg`,
      embeddable: true,
    }));
  }

  const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&hl=ar&gl=SA`;
  const { buffer } = await fetchBuffer(searchUrl, {
    maxBytes: 3 * 1024 * 1024,
    accept: 'text/html',
    ua: BROWSER_UA,
    extraHeaders: { 'accept-language': 'ar,en;q=0.8' },
    errorLabel: 'نتائج يوتيوب',
  });
  const candidates = parseYouTubeSearchHtml(buffer.toString('utf8'), max);
  const verified = [];
  for (const item of candidates) {
    if (verified.length >= max) break;
    try {
      await verifyYouTube(item.youtube_id);
      verified.push({ ...item, embeddable: true });
    } catch {
      // Skip non-embeddable or unavailable videos so AI only gets playable results.
    }
  }
  return verified;
}

async function searchArchiveAudio(query, limit = 6) {
  const max = Math.max(1, Math.min(8, Number(limit) || 6));
  const q = `(${query}) AND mediatype:audio`;
  const url = `https://archive.org/advancedsearch.php?q=${encodeURIComponent(q)}&fl[]=identifier&fl[]=title&fl[]=creator&rows=${max}&output=json`;
  const { buffer } = await fetchBuffer(url, { maxBytes: 512 * 1024, accept: 'application/json', errorLabel: 'نتائج الصوتيات' });
  const docs = JSON.parse(buffer.toString('utf8'))?.response?.docs ?? [];
  const results = [];
  for (const doc of docs.slice(0, max)) {
    const id = doc.identifier;
    if (!id) continue;
    try {
      const meta = await fetchBuffer(`https://archive.org/metadata/${encodeURIComponent(id)}/files`, {
        maxBytes: 512 * 1024,
        accept: 'application/json',
        errorLabel: 'ملفات الصوت',
      });
      const files = JSON.parse(meta.buffer.toString('utf8'))?.result ?? [];
      const pick = files.find((f) => /\.(mp3|ogg|m4a)$/i.test(String(f.name ?? '')) && Number(f.size || 0) > 0 && Number(f.size || 0) <= MAX_AUDIO_BYTES);
      if (pick) {
        results.push({
          title: String(doc.title ?? id),
          creator: String(doc.creator ?? ''),
          audio_url: `https://archive.org/download/${encodeURIComponent(id)}/${encodeURIComponent(pick.name)}`,
          size_bytes: Number(pick.size || 0),
          suggested_start: 15,
          suggested_duration: DEFAULT_DURATION,
        });
      }
    } catch { /* ignore individual item lookup error */ }
  }
  return results;
}

async function searchImages(query, limit = 6) {
  const max = Math.max(1, Math.min(10, Number(limit) || 6));
  const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(query)}&gsrlimit=${max * 2}&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=800&format=json`;
  const { buffer } = await fetchBuffer(url, { maxBytes: 512 * 1024, accept: 'application/json', errorLabel: 'نتائج الصور' });
  const pages = Object.values(JSON.parse(buffer.toString('utf8'))?.query?.pages ?? {});
  const results = [];
  for (const page of pages) {
    if (results.length >= max) break;
    const info = page?.imageinfo?.[0];
    if (!info) continue;
    const mime = String(info.mime ?? '').toLowerCase();
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime)) continue;
    const imageUrl = info.thumburl || info.url;
    if (!imageUrl) continue;
    results.push({
      title: String(page.title ?? '').replace(/^File:/, ''),
      image_url: imageUrl,
      width: info.thumbwidth || info.width || null,
      height: info.thumbheight || info.height || null,
    });
  }
  return results;
}

async function searchMedia({ query, kind = 'youtube', limit = 6 }) {
  const q = String(query ?? '').trim();
  if (!q) throw new GameError('اكتب كلمة البحث');
  if (kind === 'image') return { kind, query: q, results: await searchImages(q, limit) };
  if (kind === 'audio') return { kind, query: q, results: await searchArchiveAudio(q, limit) };
  return { kind: 'youtube', query: q, results: await searchYouTube(q, limit) };
}

module.exports = {
  MAX_AUDIO_BYTES,
  DEFAULT_DURATION,
  MIN_DURATION,
  MAX_DURATION,
  MAX_START,
  isPrivateIp,
  parseTimestamp,
  parseYouTube,
  clampAudioTiming,
  verifyYouTube,
  detectAudioMime,
  prepareAudio,
  audioUrl,
  extractYouTubeResults,
  parseYouTubeSearchHtml,
  searchYouTube,
  searchArchiveAudio,
  searchImages,
  searchMedia,
};
