import { ensureSupabaseClient, isSupabaseConfigured, getCurrentUser } from "./supabase.js";

const sessionCache = new Map();

function normalizeWord(word) {
  return String(word || "").trim().replace(/\s+/g, " ").toLowerCase();
}

function normalizeIpa(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  return s.startsWith("/") ? s : `/${s}/`;
}

function stripSlashes(ipa) {
  return String(ipa || "").trim().replace(/^\/+|\/+$/g, "").trim();
}

async function fetchSingleDictionaryEntry(normWord) {
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 5000) : null;
  try {
    const res = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(normWord)}`, {
      signal: controller ? controller.signal : undefined
    });
    if (timer) clearTimeout(timer);
    if (!res.ok) return null;
    const entries = await res.json();
    if (!Array.isArray(entries) || !entries.length) return null;

    let ipaUs = "";
    let ipaUk = "";
    let ipaAny = "";
    let audioUs = "";
    let audioUk = "";
    let audioAny = "";
    let pos = "";

    for (const entry of entries) {
      if (!pos && entry.meanings?.[0]?.partOfSpeech) {
        pos = entry.meanings[0].partOfSpeech;
      }
      if (!ipaAny && entry.phonetic) ipaAny = entry.phonetic;
      for (const ph of (entry.phonetics || [])) {
        const txt = String(ph.text || "").trim();
        let aud = String(ph.audio || "").trim();
        if (aud.startsWith("//")) aud = `https:${aud}`;
        if (aud && !aud.startsWith("https://")) aud = "";

        const isUs = /-us\.mp3/i.test(aud) || /\(us\)/i.test(txt);
        const isUk = /-uk\.mp3/i.test(aud) || /\(uk\)/i.test(txt);

        if (txt) {
          if (!ipaAny) ipaAny = txt;
          if (isUs && !ipaUs) ipaUs = txt;
          if (isUk && !ipaUk) ipaUk = txt;
        }
        if (aud) {
          if (!audioAny) audioAny = aud;
          if (isUs && !audioUs) audioUs = aud;
          if (isUk && !audioUk) audioUk = aud;
        }
      }
    }

    return {
      ipa_us: normalizeIpa(ipaUs || ipaAny),
      ipa_uk: normalizeIpa(ipaUk || ipaAny),
      audio_url_us: audioUs || audioAny || "",
      audio_url_uk: audioUk || audioAny || "",
      part_of_speech: pos
    };
  } catch (e) {
    if (timer) clearTimeout(timer);
    return null;
  }
}

/**
 * Lookup IPA + external MP3 audio URLs for an English word:
 * 1) In-memory session cache (0ms)
 * 2) Shared Supabase `vocab_audio_cache` table (0 external API calls if any friend looked it up before!)
 * 3) Free Dictionary API (`dictionaryapi.dev`) 1-time fetch -> saved back to `vocab_audio_cache`
 * Never throws; returns null cleanly if offline or multi-word phrase not in dictionary.
 */
export async function lookupVocabAudioAndIpa(rawWord) {
  const cleanWord = String(rawWord || "").trim().replace(/\s+/g, " ");
  const norm = normalizeWord(cleanWord);
  if (!norm || norm.length > 80) return null;

  if (sessionCache.has(norm)) return sessionCache.get(norm);

  // Step 1: Check shared Supabase cache table first (0 external API hits!)
  if (isSupabaseConfigured && (typeof navigator === "undefined" || navigator.onLine !== false)) {
    try {
      const supabase = await ensureSupabaseClient();
      const { data } = supabase
        ? await supabase
            .from("vocab_audio_cache")
            .select("word, ipa_us, ipa_uk, audio_url_us, audio_url_uk, part_of_speech, source")
            .eq("word_norm", norm)
            .maybeSingle()
        : { data: null };
      if (data && (data.ipa_us || data.ipa_uk || data.audio_url_us || data.audio_url_uk)) {
        const hit = {
          word: data.word || cleanWord,
          ipa_us: normalizeIpa(data.ipa_us),
          ipa_uk: normalizeIpa(data.ipa_uk),
          audio_url_us: data.audio_url_us || "",
          audio_url_uk: data.audio_url_uk || "",
          part_of_speech: data.part_of_speech || "",
          fromCache: true
        };
        sessionCache.set(norm, hit);
        return hit;
      }
    } catch (e) {}
  }

  // Step 2: Offline guard before external API call
  if (typeof navigator !== "undefined" && navigator.onLine === false) return null;

  // Step 3: One-time lookup on Free Dictionary API (supports single words & multi-word phrases without whole-phrase 404 noise)
  try {
    let found = norm.includes(" ") ? null : await fetchSingleDictionaryEntry(norm);

    if (!found && norm.includes(" ")) {
      const tokens = norm.split(" ").filter(t => /^[a-z][a-z'-]*$/i.test(t));
      if (tokens.length >= 2 && tokens.length <= 4) {
        const parts = await Promise.all(tokens.map(t => fetchSingleDictionaryEntry(t)));
        const usParts = parts.map(p => stripSlashes(p?.ipa_us)).filter(Boolean);
        const ukParts = parts.map(p => stripSlashes(p?.ipa_uk || p?.ipa_us)).filter(Boolean);
        if (usParts.length === tokens.length) {
          found = {
            ipa_us: normalizeIpa(usParts.join(" ")),
            ipa_uk: normalizeIpa((ukParts.length === tokens.length ? ukParts : usParts).join(" ")),
            audio_url_us: "",
            audio_url_uk: "",
            part_of_speech: "phrase"
          };
        }
      }
    }

    if (!found) return null;

    const result = {
      word: cleanWord,
      ipa_us: found.ipa_us,
      ipa_uk: found.ipa_uk,
      audio_url_us: found.audio_url_us,
      audio_url_uk: found.audio_url_uk,
      part_of_speech: found.part_of_speech,
      fromCache: false
    };

    if (!result.ipa_us && !result.audio_url_us) return null;
    sessionCache.set(norm, result);

    // Step 4: Save to shared Supabase cache (1-time write via validated RPC!)
    if (isSupabaseConfigured && getCurrentUser()) {
      ensureSupabaseClient().then(sb => sb?.rpc("upsert_vocab_audio_cache", {
        p_word: result.word,
        p_ipa_us: result.ipa_us,
        p_ipa_uk: result.ipa_uk,
        p_audio_url_us: result.audio_url_us,
        p_audio_url_uk: result.audio_url_uk,
        p_part_of_speech: result.part_of_speech,
        p_source: "dictionaryapi"
      })).catch(() => {});
    }

    return result;
  } catch (e) {
    return null;
  }
}
